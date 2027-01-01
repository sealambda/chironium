import type { AppointmentDetails, SeriesScope } from "@/features/scheduling/api/appointments-api";
import { useSchedulingOrg, useUpcoming } from "@/features/scheduling/hooks/use-scheduling";
import { LoadError } from "@/features/scheduling/ui/load-error";
import * as m from "@/paraglide/messages";
import { formatPersonName } from "@/shared/utils/person-utils";
import { formatZoned } from "@/shared/utils/zoned-format";

export function useImpact(
  appointment: AppointmentDetails,
  scope: SeriesScope,
  action: "move" | "cancel",
) {
  const series = scope === "LATER" && appointment.seriesId;
  const query = useUpcoming(
    series
      ? { appointment: { seriesId: { eq: series } }, schedule: { kind: { eq: "STAFF" } } }
      : null,
    appointment.startsAt,
  );
  // Another occurrence may have moved to a different practitioner at the same time.
  // Only the selected appointment and strictly later starts are changed.
  const rows = (query.data ?? []).filter(
    (row) =>
      row.appointmentId === appointment.id ||
      !row.appointment ||
      Date.parse(row.appointment.startsAt) > Date.parse(appointment.startsAt),
  );
  const blocked = rows.some((row) => !row.appointment || !row.schedule.manageable);
  const noShow =
    action === "cancel" &&
    rows.some((row) => row.appointment?.attendees.some((a) => a.status === "NO_SHOW"));
  return {
    query,
    rows,
    expectedSeries: series
      ? rows.flatMap(({ appointmentId, appointment: visit }) =>
          visit ? [{ id: appointmentId, version: visit.version }] : [],
        )
      : undefined,
    blocked,
    noShow,
    disabled: Boolean(
      series && (blocked || noShow || !rows.length || query.isError || query.isFetching),
    ),
  };
}

/** Series moves preserve the wall-clock offset across daylight saving changes. */
export function SeriesImpact({
  impact,
  startsAt,
}: {
  impact: ReturnType<typeof useImpact>;
  startsAt?: string | null;
}) {
  const { timeZone } = useSchedulingOrg();
  const { rows, blocked, noShow, query } = impact;
  if (query.isError) {
    return (
      <LoadError
        message={m.scheduling_appointments_load_error()}
        onRetry={() => void query.refetch()}
      />
    );
  }
  if (query.isPending) {
    return <p role="status">{m.common_loading()}</p>;
  }
  if (blocked) {
    return (
      <p role="alert" className="text-sm text-destructive">
        {m.scheduling_error_series_with_colleague()}
      </p>
    );
  }
  if (noShow) {
    return (
      <p role="alert" className="text-sm text-destructive">
        {m.scheduling_error_no_show()}
      </p>
    );
  }
  const local = (date: string) =>
    Date.parse(`${formatZoned(date, "yyyy-MM-dd'T'HH:mm", timeZone)}Z`);
  const first = rows[0]?.appointment?.startsAt;
  const delta = startsAt && first ? local(startsAt) - local(first) : 0;
  return (
    <div className="flex flex-col gap-2 text-sm">
      <p className="font-medium">{m.scheduling_preview_title({ count: rows.length })}</p>
      <ul className="max-h-48 divide-y overflow-y-auto rounded-md border">
        {rows.map(({ appointmentId, appointment: a }) =>
          a ? (
            <li key={appointmentId} className="flex flex-wrap gap-2 p-2">
              <span>{formatZoned(a.startsAt, "d MMM yyyy, HH:mm", timeZone)}</span>
              {startsAt ? (
                <strong>
                  →{" "}
                  {formatZoned(
                    new Date(local(a.startsAt) + delta).toISOString(),
                    "d MMM yyyy, HH:mm",
                    "UTC",
                  )}
                </strong>
              ) : null}
              <span className="text-muted-foreground">
                {a.attendees
                  .filter((person) => person.status !== "CANCELLED")
                  .map((person) => formatPersonName(person.patient.person?.name))
                  .join(", ")}
              </span>
            </li>
          ) : null,
        )}
      </ul>
    </div>
  );
}
