import { type FormEvent, useState } from "react";

import * as m from "@/paraglide/messages";
import { Button } from "@/shared/ui/button";
import { Field, FieldError, FieldGroup, FieldLabel } from "@/shared/ui/field";
import { Input } from "@/shared/ui/input";
import { emailRequiredSchema } from "@/shared/utils/email-validation";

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
    errors.email = m.validation_email_format();
  }
  return errors;
}

/** Who the appointment is for. The parent keeps the values, so they survive a taken time. */
export function DetailsStep({ details, onChange, onSubmit, busy }: Readonly<DetailsStepProps>) {
  const [errors, setErrors] = useState<Errors>({});

  const submit = (event: FormEvent) => {
    event.preventDefault();
    const found = validate(details);
    setErrors(found);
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
      <FieldLabel htmlFor={`booking-${key}`}>{label}</FieldLabel>
      <Input
        id={`booking-${key}`}
        value={details[key]}
        aria-invalid={Boolean(errors[key])}
        onChange={(event) => {
          onChange({ ...details, [key]: event.target.value });
          setErrors((prev) => ({ ...prev, [key]: undefined }));
        }}
        {...input}
      />
      {errors[key] ? <FieldError>{errors[key]}</FieldError> : null}
    </Field>
  );

  return (
    <form onSubmit={submit} noValidate>
      <FieldGroup>
        <div className="grid gap-4 sm:grid-cols-2">
          {field("givenName", m.booking_given_name(), {
            autoComplete: "given-name",
            maxLength: 100,
          })}
          {field("familyName", m.booking_family_name(), {
            autoComplete: "family-name",
            maxLength: 100,
          })}
        </div>
        {field("email", m.booking_email(), {
          type: "email",
          autoComplete: "email",
          maxLength: 254,
        })}
        {field("phone", m.booking_phone(), { type: "tel", autoComplete: "tel", maxLength: 32 })}
        <Button type="submit" size="lg" loading={busy} disabled={busy}>
          {m.booking_submit()}
        </Button>
      </FieldGroup>
    </form>
  );
}
