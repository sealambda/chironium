import type {
  Answer,
  EnableWhen,
  QuestionnaireItem,
  ResponseItem,
} from "@/features/questionnaires/model/questionnaire-schemas";
import { isAnswerable } from "@/features/questionnaires/model/questionnaire-schemas";

/**
 * Flat map of linkId → the answers captured for that question. FHIR models
 * `QuestionnaireResponse.answer` as a list; most questions hold one entry, questions
 * with `repeats` may hold several.
 */
export type AnswerMap = Record<string, Answer[] | undefined>;

function hasValue(answer: Answer | undefined): boolean {
  if (!answer) {
    return false;
  }
  return Object.values(answer).some(
    (value) => value !== null && value !== undefined && value !== "",
  );
}

/** Whether the question has at least one non-empty answer. */
function isAnswered(answers: Answer[] | undefined): boolean {
  return (answers ?? []).some(hasValue);
}

/** A condition's expected answer value, normalized for comparison. */
function conditionValue(condition: EnableWhen): unknown {
  return (
    condition.answerBoolean ??
    condition.answerString ??
    condition.answerInteger ??
    condition.answerDecimal ??
    condition.answerDate ??
    condition.answerCoding?.code ??
    null
  );
}

/** The captured answer's value, normalized for comparison. */
function answerValue(answer: Answer | undefined): unknown {
  if (!answer) {
    return null;
  }
  return (
    answer.valueBoolean ??
    answer.valueString ??
    answer.valueInteger ??
    answer.valueDecimal ??
    answer.valueDate ??
    answer.valueDateTime ??
    answer.valueQuantity?.value ??
    answer.valueCoding?.code ??
    null
  );
}

const ISO_DATE_RE = /^(\d{4})-(\d{2})-(\d{2})$/;
const ISO_DATETIME_RE =
  /^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2})(?::(\d{2})(?:\.\d+)?)?(?:Z|([+-])(\d{2}):(\d{2}))$/i;

function isValidCalendarDate(year: number, month: number, day: number): boolean {
  if (month < 1 || month > 12 || day < 1 || day > 31) {
    return false;
  }
  const date = new Date(Date.UTC(year, month - 1, day));
  return (
    date.getUTCFullYear() === year &&
    date.getUTCMonth() === month - 1 &&
    date.getUTCDate() === day
  );
}

interface ParsedDate {
  dateOnly: boolean;
  dateTimestamp: number;
  timestamp: number;
}

/** Parse a strictly valid ISO date or dateTime string. */
function parseIsoDate(value: unknown): ParsedDate | null {
  if (typeof value !== "string") {
    return null;
  }
  const trimmed = value.trim();
  const dateMatch = ISO_DATE_RE.exec(trimmed);
  if (dateMatch) {
    const year = Number(dateMatch[1]);
    const month = Number(dateMatch[2]);
    const day = Number(dateMatch[3]);
    if (!isValidCalendarDate(year, month, day)) {
      return null;
    }
    const ts = Date.UTC(year, month - 1, day);
    return { dateOnly: true, dateTimestamp: ts, timestamp: ts };
  }

  const dtMatch = ISO_DATETIME_RE.exec(trimmed);
  if (!dtMatch) {
    return null;
  }
  const year = Number(dtMatch[1]);
  const month = Number(dtMatch[2]);
  const day = Number(dtMatch[3]);
  const hour = Number(dtMatch[4]);
  const minute = Number(dtMatch[5]);
  const second = dtMatch[6] !== undefined ? Number(dtMatch[6]) : 0;
  if (
    !isValidCalendarDate(year, month, day) ||
    hour > 23 ||
    minute > 59 ||
    second > 59
  ) {
    return null;
  }
  if (dtMatch[8] !== undefined && dtMatch[9] !== undefined) {
    const offsetHour = Number(dtMatch[8]);
    const offsetMinute = Number(dtMatch[9]);
    if (offsetHour > 23 || offsetMinute > 59) {
      return null;
    }
  }
  const ts = Date.parse(trimmed);
  if (Number.isNaN(ts)) {
    return null;
  }
  return {
    dateOnly: false,
    dateTimestamp: Date.UTC(year, month - 1, day),
    timestamp: ts,
  };
}

/** Normalize a finite numeric operand for ordering comparisons. */
function toNumber(value: unknown): number | null {
  if (typeof value === "number") {
    return Number.isFinite(value) ? value : null;
  }
  if (typeof value === "string") {
    const trimmed = value.trim();
    if (trimmed === "") {
      return null;
    }
    const num = Number(trimmed);
    return Number.isFinite(num) ? num : null;
  }
  return null;
}

/** Whether one captured answer satisfies a comparison condition. */
function matches(answer: Answer, condition: EnableWhen): boolean {
  const left = answerValue(answer);
  const right = conditionValue(condition);
  switch (condition.operator) {
    case "=":
      return left === right;
    case "!=":
      return left !== right;
    case ">":
    case "<":
    case ">=":
    case "<=": {
      const leftDate = parseIsoDate(left);
      const rightDate = parseIsoDate(right);
      let leftNum: number | null;
      let rightNum: number | null;

      if (leftDate !== null && rightDate !== null) {
        const useDatePrecision = leftDate.dateOnly || rightDate.dateOnly;
        leftNum = useDatePrecision ? leftDate.dateTimestamp : leftDate.timestamp;
        rightNum = useDatePrecision ? rightDate.dateTimestamp : rightDate.timestamp;
      } else if (leftDate !== null || rightDate !== null) {
        // Never compare a date/dateTime against a non-date operand.
        return false;
      } else {
        leftNum = toNumber(left);
        rightNum = toNumber(right);
      }

      if (leftNum === null || rightNum === null) {
        return false;
      }
      if (condition.operator === ">") {
        return leftNum > rightNum;
      }
      if (condition.operator === "<") {
        return leftNum < rightNum;
      }
      if (condition.operator === ">=") {
        return leftNum >= rightNum;
      }
      return leftNum <= rightNum;
    }
    default:
      return true;
  }
}

/** Whether an item is shown, given the current answers and its `enableWhen` rules. */
export function isEnabled(item: QuestionnaireItem, answers: AnswerMap): boolean {
  const conditions = item.enableWhen ?? [];
  if (conditions.length === 0) {
    return true;
  }

  const results = conditions.map((condition) => {
    const captured = (answers[condition.question] ?? []).filter(hasValue);
    if (condition.operator === "exists") {
      return captured.length > 0 === (condition.answerBoolean ?? true);
    }
    // FHIR: a comparison condition is met when *any* captured answer satisfies it.
    return captured.some((answer) => matches(answer, condition));
  });

  // FHIR `enableBehavior`: all conditions, or any. Default to `all`.
  return item.enableBehavior === "any" ? results.some(Boolean) : results.every(Boolean);
}

/**
 * Build the self-describing response tree from the captured answers, including only
 * enabled items (so an answer to a since-hidden question is dropped). The server re-stamps
 * `text` from the definition, so it is omitted here.
 */
export function buildResponseTree(items: QuestionnaireItem[], answers: AnswerMap): ResponseItem[] {
  const result: ResponseItem[] = [];

  for (const item of items) {
    if (!isEnabled(item, answers)) {
      continue;
    }

    if (item.type === "group") {
      const children = buildResponseTree(item.item ?? [], answers);
      if (children.length > 0) {
        result.push({ linkId: item.linkId, item: children });
      }
      continue;
    }

    if (isAnswerable(item.type)) {
      const captured = (answers[item.linkId] ?? []).filter(hasValue);
      if (captured.length > 0) {
        result.push({ linkId: item.linkId, answer: captured });
      }
    }
  }

  return result;
}

/** linkIds of enabled, required questions that have no answer (must block submit). */
export function missingRequired(items: QuestionnaireItem[], answers: AnswerMap): string[] {
  const missing: string[] = [];

  const visit = (nodes: QuestionnaireItem[]) => {
    for (const node of nodes) {
      if (!isEnabled(node, answers)) {
        continue;
      }
      if (node.type === "group") {
        visit(node.item ?? []);
        continue;
      }
      if (isAnswerable(node.type) && node.required && !isAnswered(answers[node.linkId])) {
        missing.push(node.linkId);
      }
    }
  };

  visit(items);
  return missing;
}
