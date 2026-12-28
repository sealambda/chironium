import type { ServiceInput } from "@/features/scheduling/api/services-api";
import type { Schedule, Service } from "@/features/scheduling/api/setup-api";
import { byName, scheduleName } from "@/features/scheduling/model/schedules";
import * as m from "@/paraglide/messages";

type NumberKey =
  | "durationMinutes"
  | "places"
  | "setupMinutes"
  | "cleanupMinutes"
  | "intervalMinutes"
  | "horizonDays"
  | "minimumNoticeHours"
  | "cancellationNoticeHours";

/** A service while it is edited. Numbers are text, and notice periods are in hours. */
export type ServiceForm = Record<NumberKey, string> & {
  name: string;
  staffOnly: boolean;
  scheduleIds: string[];
  online: boolean;
  /** By schedule. Kept for practitioners who are not chosen now, whose appointments may need them. */
  videoLinks: Record<string, string>;
};

interface NumberField {
  key: NumberKey;
  label: () => string;
  min: number;
  max: number;
  /** Whether decimals make sense, such as half an hour. */
  decimal?: boolean;
}

// The server has the same limits, in `lib/scheduling/service.ex`.
export const SERVICE_NUMBERS: NumberField[] = [
  { key: "durationMinutes", label: m.scheduling_field_duration, min: 5, max: 720 },
  { key: "places", label: m.scheduling_field_places, min: 1, max: 500 },
  { key: "setupMinutes", label: m.scheduling_field_setup, min: 0, max: 240 },
  { key: "cleanupMinutes", label: m.scheduling_field_cleanup, min: 0, max: 240 },
  { key: "intervalMinutes", label: m.scheduling_field_interval, min: 5, max: 240 },
  { key: "horizonDays", label: m.scheduling_field_horizon, min: 1, max: 365 },
  { key: "minimumNoticeHours", label: m.scheduling_field_notice, min: 0, max: 720, decimal: true },
  {
    key: "cancellationNoticeHours",
    label: m.scheduling_field_cancellation,
    min: 0,
    max: 720,
    decimal: true,
  },
];

export function toServiceForm(service: Service | null): ServiceForm {
  return {
    name: service?.name ?? "",
    durationMinutes: String(service?.durationMinutes ?? 60),
    places: String(service?.places ?? 1),
    setupMinutes: String(service?.setupMinutes ?? 0),
    cleanupMinutes: String(service?.cleanupMinutes ?? 0),
    intervalMinutes: String(service?.intervalMinutes ?? 15),
    horizonDays: String(service?.horizonDays ?? 60),
    minimumNoticeHours: String((service?.minimumNoticeMinutes ?? 120) / 60),
    cancellationNoticeHours: String((service?.cancellationNoticeMinutes ?? 1440) / 60),
    staffOnly: service?.staffOnly ?? false,
    scheduleIds: service?.schedules.map((schedule) => schedule.id) ?? [],
    online: service?.online ?? false,
    videoLinks: Object.fromEntries(
      service?.videoLinks.map(({ scheduleId, url }) => [scheduleId, url]) ?? [],
    ),
  };
}

// The server has the same rule, in `lib/chironium/scheduling/video_link.ex`.
const VIDEO_LINK = /^https:\/\/[^\s/?#@]+\.[^\s/?#@]+([/?#]\S*)?$/i;

export const isVideoLink = (link = "") => VIDEO_LINK.test(link.trim());

/** Whether clients of an online service can join, whoever of `staffIds` they get. */
export function hasVideoLinks(
  { online, scheduleIds, videoLinks }: ServiceForm,
  staffIds: string[],
) {
  return (
    !online || staffIds.every((id) => !scheduleIds.includes(id) || isVideoLink(videoLinks[id]))
  );
}

/**
 * Practitioners of an online service without a video link, whom clients can't book. It
 * happens when the service was saved while they were away from the organization.
 */
export function missingVideoLinks(
  service: Pick<Service, "online" | "schedules" | "videoLinks">,
  schedules: Pick<Schedule, "id" | "kind" | "bookable" | "name" | "practitioner">[],
): string[] {
  if (!service.online) {
    return [];
  }
  const chosen = new Set(service.schedules.map(({ id }) => id));
  const linked = new Set(service.videoLinks.map(({ scheduleId }) => scheduleId));
  return schedules
    .filter(
      ({ id, kind, bookable }) => kind === "STAFF" && bookable && chosen.has(id) && !linked.has(id),
    )
    .sort(byName)
    .map(scheduleName);
}

export function isValidService(form: ServiceForm): boolean {
  return (
    form.name.trim() !== "" &&
    SERVICE_NUMBERS.every(({ key, min, max, decimal }) => {
      const value = Number(form[key]);
      return (
        form[key].trim() !== "" &&
        value >= min &&
        value <= max &&
        (decimal || Number.isInteger(value))
      );
    })
  );
}

export function toServiceInput(form: ServiceForm): ServiceInput {
  return {
    name: form.name.trim(),
    durationMinutes: Number(form.durationMinutes),
    places: Number(form.places),
    setupMinutes: Number(form.setupMinutes),
    cleanupMinutes: Number(form.cleanupMinutes),
    intervalMinutes: Number(form.intervalMinutes),
    horizonDays: Number(form.horizonDays),
    minimumNoticeMinutes: Math.round(Number(form.minimumNoticeHours) * 60),
    cancellationNoticeMinutes: Math.round(Number(form.cancellationNoticeHours) * 60),
    staffOnly: form.staffOnly,
    scheduleIds: form.scheduleIds,
    online: form.online,
    videoLinks: Object.entries(form.videoLinks)
      .filter(([, url]) => isVideoLink(url))
      .map(([scheduleId, url]) => ({ scheduleId, url: url.trim() })),
  };
}
