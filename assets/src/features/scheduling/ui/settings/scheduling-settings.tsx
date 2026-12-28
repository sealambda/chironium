import { Link } from "@tanstack/react-router";
import { ExternalLink } from "lucide-react";
import { useState } from "react";

import {
  useSchedulingAction,
  useSchedulingSetup,
} from "@/features/scheduling/hooks/use-scheduling";
import { LoadError } from "@/features/scheduling/ui/load-error";
import * as m from "@/paraglide/messages";
import { LOCALE_OPTIONS, toLocaleOrDefault } from "@/shared/i18n/locales";
import type { OrganizationRecord } from "@/shared/session/organizations-api";
import { useOrg } from "@/shared/session/use-org";
import { Button } from "@/shared/ui/button";
import { Field, FieldLabel } from "@/shared/ui/field";
import { Input } from "@/shared/ui/input";
import { SettingsCard } from "@/shared/ui/settings-card";
import { Skeleton } from "@/shared/ui/skeleton";
import { emailRequiredSchema } from "@/shared/utils/email-validation";

import { ClosuresSection } from "./closures-section";
import { SchedulesSection } from "./schedules-section";
import { ServicesSection } from "./services-section";

interface SchedulingSettingsProps {
  organization: OrganizationRecord;
  locale: string | undefined;
  saveContact: (params: {
    organizationId: string;
    bookingAddress: string | null;
    bookingEmail: string | null;
  }) => Promise<void>;
}

export function SchedulingSettings({
  organization,
  locale,
  saveContact,
}: Readonly<SchedulingSettingsProps>) {
  const { data: setup, isError, refetch } = useSchedulingSetup();
  return (
    <SettingsCard title={m.scheduling_settings_title()} testId="scheduling-settings">
      <p className="text-sm text-muted-foreground">{m.scheduling_settings_desc()}</p>
      <BookingPageLink slug={organization.slug} locale={locale} />
      {!setup && isError ? (
        <LoadError message={m.scheduling_setup_error()} onRetry={() => void refetch()} />
      ) : null}
      {!setup && !isError ? <Skeleton className="h-40 w-full" /> : null}
      {setup ? (
        <>
          <BookingContact
            saveContact={saveContact}
            key={organization.id}
            organization={organization}
          />
          <ServicesSection setup={setup} />
          <SchedulesSection
            title={m.scheduling_hours_title()}
            description={m.scheduling_hours_desc()}
            schedules={setup.schedules.filter(
              (schedule) => schedule.kind === "STAFF" && schedule.bookable,
            )}
          />
          <SchedulesSection
            title={m.scheduling_resources()}
            description={m.scheduling_resources_desc()}
            schedules={setup.schedules.filter((schedule) => schedule.kind !== "STAFF")}
            editable={true}
          />
          <ClosuresSection schedules={setup.schedules} />
        </>
      ) : null}
    </SettingsCard>
  );
}

function BookingPageLink({ slug, locale }: Readonly<{ slug: string; locale: string | undefined }>) {
  const url = `${globalThis.location.origin}/book/${slug}`;
  return (
    <div className="flex flex-col gap-1 text-sm">
      <h3 className="font-semibold">{m.scheduling_booking_page()}</h3>
      <a
        href={url}
        target="_blank"
        rel="noreferrer"
        className="flex w-fit max-w-full items-center gap-1 text-primary underline underline-offset-4"
      >
        <span className="wrap-anywhere">{url}</span>
        <ExternalLink className="size-3.5 shrink-0" aria-hidden />
      </a>
      <div className="mt-2 flex flex-col items-start gap-1">
        <p className="text-muted-foreground">
          {m.scheduling_public_language({
            language: LOCALE_OPTIONS[toLocaleOrDefault(locale)].label(),
          })}
        </p>
        <Link to="/settings" search={{}} className="text-primary underline underline-offset-4">
          {m.scheduling_change_language()}
        </Link>
      </div>
    </div>
  );
}

function BookingContact({
  organization,
  saveContact,
}: Readonly<Pick<SchedulingSettingsProps, "organization" | "saveContact">>) {
  const { refreshOrgs } = useOrg();
  const { run, busy, error } = useSchedulingAction();
  const [address, setAddress] = useState(organization.bookingAddress ?? "");
  const [email, setEmail] = useState(organization.bookingEmail ?? "");
  const valid = !email.trim() || emailRequiredSchema.safeParse(email.trim()).success;
  const changed =
    address.trim() !== (organization.bookingAddress ?? "") ||
    email.trim() !== (organization.bookingEmail ?? "");
  async function save() {
    if (
      await run(
        (organizationId) =>
          saveContact({
            organizationId,
            bookingAddress: address.trim() || null,
            bookingEmail: email.trim() || null,
          }),
        m.scheduling_saved(),
      )
    ) {
      await refreshOrgs();
    }
  }
  return (
    <section className="flex flex-col gap-3 border-t pt-5">
      <div>
        <h3 className="text-sm font-semibold">{m.scheduling_contact()}</h3>
        <p className="text-sm text-muted-foreground">{m.scheduling_contact_hint()}</p>
      </div>
      <div className="grid gap-4 sm:grid-cols-2">
        <Field>
          <FieldLabel htmlFor="booking-address">{m.scheduling_address()}</FieldLabel>
          <Input
            id="booking-address"
            maxLength={300}
            value={address}
            onChange={(e) => setAddress(e.target.value)}
          />
        </Field>
        <Field>
          <FieldLabel htmlFor="booking-contact">{m.scheduling_email()}</FieldLabel>
          <Input
            id="booking-contact"
            type="email"
            maxLength={254}
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            aria-invalid={!valid}
          />
          {valid ? null : <p className="text-sm text-destructive">{m.validation_email_format()}</p>}
        </Field>
      </div>
      {error ? <p role="alert">{error}</p> : null}
      {changed ? (
        <Button className="self-end" disabled={!valid} loading={busy} onClick={() => void save()}>
          {m.common_save()}
        </Button>
      ) : null}
    </section>
  );
}
