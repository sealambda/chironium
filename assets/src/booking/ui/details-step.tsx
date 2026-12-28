import { type FormEvent, useState } from "react";

import * as m from "@/paraglide/messages";
import { Button } from "@/shared/ui/button";
import { Field, FieldError, FieldGroup, FieldLabel } from "@/shared/ui/field";
import { Input } from "@/shared/ui/input";
import { PhoneInput } from "@/shared/ui/phone-input";
import { emailRequiredSchema } from "@/shared/utils/email-validation";
import { analyzePhoneNumber } from "@/shared/utils/phone-utils";

export interface ContactDetails {
  givenName: string;
  familyName: string;
  email: string;
  phone: string;
}

interface DetailsStepProps {
  details: ContactDetails;
  onChange: (details: ContactDetails) => void;
  onSubmit: () => void;
  busy: boolean;
  needsNewTime: boolean;
}

type Errors = Partial<Record<keyof ContactDetails, string>>;

function validate(details: ContactDetails): Errors {
  const errors: Errors = {};
  if (!details.givenName.trim()) {
    errors.givenName = m.validation_required();
  }
  if (!details.familyName.trim()) {
    errors.familyName = m.validation_required();
  }
  if (!emailRequiredSchema.safeParse(details.email.trim()).success) {
    errors.email = details.email.trim() ? m.validation_email_format() : m.validation_required();
  }
  if (details.phone && analyzePhoneNumber(details.phone).status !== "valid") {
    errors.phone = m.validation_phone_format();
  }
  return errors;
}

/** Who the appointment is for. The parent keeps the values, so they survive a taken time. */
export function DetailsStep({
  details,
  onChange,
  onSubmit,
  busy,
  needsNewTime,
}: Readonly<DetailsStepProps>) {
  const [errors, setErrors] = useState<Errors>({});

  const submit = (event: FormEvent) => {
    event.preventDefault();
    const found = validate(details);
    setErrors(found);
    const first = Object.keys(found)[0];
    if (first) {
      document.getElementById(`booking-${first}`)?.focus();
    }
    if (Object.keys(found).length === 0) {
      onSubmit();
    }
  };

  const field = (
    key: keyof ContactDetails,
    label: string,
    input: { type?: string; autoComplete: string; maxLength: number },
  ) => (
    <Field data-invalid={Boolean(errors[key])}>
      <FieldLabel htmlFor={`booking-${key}`}>
        {label}
        <span aria-hidden className="text-destructive">
          *
        </span>
      </FieldLabel>
      <Input
        id={`booking-${key}`}
        value={details[key]}
        required
        aria-describedby={errors[key] ? `error-${key}` : undefined}
        aria-invalid={Boolean(errors[key])}
        onChange={(event) => {
          onChange({ ...details, [key]: event.target.value });
          setErrors((prev) => ({ ...prev, [key]: undefined }));
        }}
        {...input}
      />
      {errors[key] ? <FieldError id={`error-${key}`}>{errors[key]}</FieldError> : null}
    </Field>
  );

  return (
    <form onSubmit={submit} noValidate>
      <FieldGroup className="gap-4">
        <div className="grid gap-4 sm:grid-cols-2">
          {field("givenName", m.field_given_name(), {
            autoComplete: "given-name",
            maxLength: 100,
          })}
          {field("familyName", m.field_family_name(), {
            autoComplete: "family-name",
            maxLength: 100,
          })}
        </div>
        {field("email", m.booking_email(), {
          type: "email",
          autoComplete: "email",
          maxLength: 254,
        })}
        <Field>
          <FieldLabel htmlFor="booking-phone">{m.booking_phone()}</FieldLabel>
          <PhoneInput
            id="booking-phone"
            autoComplete="tel"
            value={details.phone}
            onChange={(phone) => {
              onChange({ ...details, phone });
              setErrors((prev) => ({ ...prev, phone: undefined }));
            }}
            aria-invalid={Boolean(errors.phone)}
          />
          {errors.phone ? <FieldError>{errors.phone}</FieldError> : null}
        </Field>
        <Button type="submit" size="lg" loading={busy} disabled={busy || needsNewTime}>
          {m.booking_submit()}
        </Button>
      </FieldGroup>
    </form>
  );
}
