import { describe, expect, it } from "vitest";

import {
  type AnswerMap,
  buildResponseTree,
  isEnabled,
  missingRequired,
} from "@/features/questionnaires/model/fill-helpers";
import type { QuestionnaireItem } from "@/features/questionnaires/model/questionnaire-schemas";

const weightItem: QuestionnaireItem = {
  linkId: "weight",
  type: "quantity",
  text: "Body weight",
};

describe("isEnabled", () => {
  it("shows items with no conditions", () => {
    expect(isEnabled(weightItem, {})).toBe(true);
  });

  it("honors an `exists` condition", () => {
    const item: QuestionnaireItem = {
      linkId: "details",
      type: "text",
      enableWhen: [{ question: "pregnant", operator: "exists", answerBoolean: true }],
    };
    expect(isEnabled(item, {})).toBe(false);
    expect(isEnabled(item, { pregnant: [{ valueBoolean: true }] })).toBe(true);
  });

  it("honors a negated `exists` condition", () => {
    const item: QuestionnaireItem = {
      linkId: "details",
      type: "text",
      enableWhen: [{ question: "pregnant", operator: "exists", answerBoolean: false }],
    };
    expect(isEnabled(item, {})).toBe(true);
    expect(isEnabled(item, { pregnant: [{ valueBoolean: false }] })).toBe(false);
  });

  it("honors an equality condition", () => {
    const item: QuestionnaireItem = {
      linkId: "weeks",
      type: "integer",
      enableWhen: [{ question: "pregnant", operator: "=", answerBoolean: true }],
    };
    expect(isEnabled(item, { pregnant: [{ valueBoolean: false }] })).toBe(false);
    expect(isEnabled(item, { pregnant: [{ valueBoolean: true }] })).toBe(true);
  });

  it("honors a numeric comparison", () => {
    const item: QuestionnaireItem = {
      linkId: "advice",
      type: "text",
      enableWhen: [{ question: "pain", operator: ">=", answerInteger: 7 }],
    };
    expect(isEnabled(item, { pain: [{ valueInteger: 5 }] })).toBe(false);
    expect(isEnabled(item, { pain: [{ valueInteger: 8 }] })).toBe(true);
  });

  it("supports valid ISO date and dateTime ordering comparisons", () => {
    const afterItem: QuestionnaireItem = {
      linkId: "followup",
      type: "text",
      enableWhen: [{ question: "onset", operator: ">", answerDate: "2026-05-10" }],
    };
    expect(isEnabled(afterItem, { onset: [{ valueDate: "2026-05-11" }] })).toBe(true);
    expect(isEnabled(afterItem, { onset: [{ valueDate: "2026-05-10" }] })).toBe(false);
    expect(isEnabled(afterItem, { onset: [{ valueDate: "2026-05-09" }] })).toBe(false);

    const leapDayItem: QuestionnaireItem = {
      linkId: "leap",
      type: "text",
      enableWhen: [{ question: "onset", operator: "<=", answerDate: "2024-02-29" }],
    };
    expect(isEnabled(leapDayItem, { onset: [{ valueDate: "2024-02-29" }] })).toBe(true);
    expect(isEnabled(leapDayItem, { onset: [{ valueDate: "2024-03-01" }] })).toBe(false);

    const dateTimeItem: QuestionnaireItem = {
      linkId: "dt",
      type: "text",
      enableWhen: [{ question: "onset", operator: ">", answerDate: "2026-05-10" }],
    };
    expect(isEnabled(dateTimeItem, { onset: [{ valueDateTime: "2026-05-10T23:59:59Z" }] })).toBe(
      false,
    );
    expect(isEnabled(dateTimeItem, { onset: [{ valueDateTime: "2026-05-11T00:00:00Z" }] })).toBe(
      true,
    );
    const sameDayLte: QuestionnaireItem = {
      linkId: "dtLte",
      type: "text",
      enableWhen: [{ question: "onset", operator: "<=", answerDate: "2026-05-10" }],
    };
    expect(isEnabled(sameDayLte, { onset: [{ valueDateTime: "2026-05-10T23:59:59Z" }] })).toBe(true);
  });

  it("does not compare dates against numeric values", () => {
    const item: QuestionnaireItem = {
      linkId: "followup",
      type: "text",
      enableWhen: [{ question: "onset", operator: ">", answerInteger: 7 }],
    };
    expect(isEnabled(item, { onset: [{ valueDate: "2026-05-10" }] })).toBe(false);
    expect(isEnabled(item, { onset: [{ valueDateTime: "2026-05-10T12:00:00Z" }] })).toBe(false);

    const reverseItem: QuestionnaireItem = {
      linkId: "reverse",
      type: "text",
      enableWhen: [{ question: "pain", operator: "<", answerDate: "2026-05-10" }],
    };
    expect(isEnabled(reverseItem, { pain: [{ valueInteger: 7 }] })).toBe(false);
  });

  it("rejects invalid calendar dates and malformed date strings", () => {
    const item: QuestionnaireItem = {
      linkId: "followup",
      type: "text",
      enableWhen: [{ question: "onset", operator: ">", answerDate: "2026-02-01" }],
    };
    expect(isEnabled(item, { onset: [{ valueDate: "2026-02-31" }] })).toBe(false);
    expect(isEnabled(item, { onset: [{ valueDate: "2025-02-29" }] })).toBe(false);
    expect(isEnabled(item, { onset: [{ valueDate: "2026-05-01junk" }] })).toBe(false);
    expect(isEnabled(item, { onset: [{ valueDateTime: "2026-05-01T25:00:00Z" }] })).toBe(false);
  });

  it("matches when any of several answers satisfies the condition", () => {
    const item: QuestionnaireItem = {
      linkId: "followup",
      type: "text",
      enableWhen: [{ question: "symptoms", operator: "=", answerString: "Bloating" }],
    };
    const answers: AnswerMap = {
      symptoms: [{ valueString: "Cramps" }, { valueString: "Bloating" }],
    };
    expect(isEnabled(item, answers)).toBe(true);
  });

  it("combines conditions with enableBehavior", () => {
    const base: Omit<QuestionnaireItem, "enableBehavior"> = {
      linkId: "x",
      type: "text",
      enableWhen: [
        { question: "a", operator: "exists", answerBoolean: true },
        { question: "b", operator: "exists", answerBoolean: true },
      ],
    };
    const answers: AnswerMap = { a: [{ valueString: "yes" }] };
    expect(isEnabled({ ...base, enableBehavior: "any" }, answers)).toBe(true);
    expect(isEnabled({ ...base, enableBehavior: "all" }, answers)).toBe(false);
  });
});

describe("buildResponseTree", () => {
  const items: QuestionnaireItem[] = [
    {
      linkId: "anthro",
      type: "group",
      text: "Anthropometry",
      item: [
        weightItem,
        {
          linkId: "followup",
          type: "text",
          enableWhen: [{ question: "weight", operator: "exists", answerBoolean: true }],
        },
      ],
    },
  ];

  it("nests answered items under their group and drops hidden ones", () => {
    const answers: AnswerMap = { weight: [{ valueQuantity: { value: 72 } }] };
    const tree = buildResponseTree(items, answers);

    expect(tree).toEqual([
      {
        linkId: "anthro",
        item: [{ linkId: "weight", answer: [{ valueQuantity: { value: 72 } }] }],
      },
    ]);
  });

  it("includes a follow-up answer once its condition is met", () => {
    const answers: AnswerMap = {
      weight: [{ valueQuantity: { value: 72 } }],
      followup: [{ valueString: "stable" }],
    };
    const tree = buildResponseTree(items, answers);
    const group = tree[0]?.item ?? [];
    expect(group.map((node) => node.linkId)).toEqual(["weight", "followup"]);
  });

  it("keeps every answer of a repeating question", () => {
    const multi: QuestionnaireItem[] = [{ linkId: "symptoms", type: "coding", repeats: true }];
    const answers: AnswerMap = {
      symptoms: [{ valueString: "Cramps" }, { valueString: "Bloating" }],
    };
    expect(buildResponseTree(multi, answers)).toEqual([
      { linkId: "symptoms", answer: [{ valueString: "Cramps" }, { valueString: "Bloating" }] },
    ]);
  });
});

describe("missingRequired", () => {
  const items: QuestionnaireItem[] = [
    { linkId: "weight", type: "quantity", required: true },
    {
      linkId: "hidden",
      type: "text",
      required: true,
      enableWhen: [{ question: "weight", operator: "=", answerInteger: 999 }],
    },
  ];

  it("flags an unanswered required question", () => {
    expect(missingRequired(items, {})).toContain("weight");
  });

  it("ignores a required question hidden by enableWhen", () => {
    const answers: AnswerMap = { weight: [{ valueQuantity: { value: 72 } }] };
    expect(missingRequired(items, answers)).toEqual([]);
  });
});
