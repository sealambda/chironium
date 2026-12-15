import { useMemo } from "react";
import { toast } from "sonner";

import {
  type OrganizationSettingsData,
  updateOrganizationSettings,
} from "@/features/org/api/org-api";
import * as m from "@/paraglide/messages";
import type { Locale } from "@/paraglide/runtime";
import { toLocaleOrDefault } from "@/shared/i18n/locales";
import { Card, CardContent, CardHeader, CardTitle } from "@/shared/ui/card";
import {
  Combobox,
  ComboboxContent,
  ComboboxEmpty,
  ComboboxInput,
  ComboboxItem,
  ComboboxList,
} from "@/shared/ui/combobox";
import { LocaleFlagLabel, LocaleSelect } from "@/shared/ui/locale-select";

interface OrgLanguageFieldProps {
  value: Locale;
  editable: boolean;
  onChange: (locale: Locale | null) => void;
}

function OrgLanguageField({ value, editable, onChange }: Readonly<OrgLanguageFieldProps>) {
  if (!editable) {
    return <LocaleFlagLabel locale={value} />;
  }

  return (
    <LocaleSelect
      value={value}
      onChange={onChange}
      triggerClassName="w-40"
      data-testid="settings-org-language-select"
    />
  );
}

interface OrgTimezoneFieldProps {
  value: string;
  editable: boolean;
  onChange: (timezone: string | null) => void;
}

function OrgTimezoneField({ value, editable, onChange }: Readonly<OrgTimezoneFieldProps>) {
  // The stored zone may be a legacy link, such as `Etc/UTC`, missing from the canonical list.
  const timezones = useMemo(() => {
    const supported = Intl.supportedValuesOf("timeZone");
    return supported.includes(value) ? supported : [value, ...supported];
  }, [value]);

  if (!editable) {
    return <span>{value}</span>;
  }

  return (
    <Combobox
      items={timezones}
      value={value}
      onValueChange={(timezone: string | null) => onChange(timezone)}
    >
      <ComboboxInput
        className="w-64"
        placeholder={m.settings_org_timezone_placeholder()}
        aria-label={m.settings_org_timezone_label()}
        // The field holds the current zone; selecting it lets typing start a fresh search.
        onFocus={(event) => event.currentTarget.select()}
        data-testid="settings-org-timezone-select"
      />
      <ComboboxContent>
        <ComboboxEmpty>{m.settings_org_timezone_no_results()}</ComboboxEmpty>
        <ComboboxList>
          {(timezone: string) => (
            <ComboboxItem key={timezone} value={timezone}>
              {timezone}
            </ComboboxItem>
          )}
        </ComboboxList>
      </ComboboxContent>
    </Combobox>
  );
}

interface OrganizationCardProps {
  organization: OrganizationSettingsData | null | undefined;
  selectedOrg: { id: string; name: string; slug: string; timezone: string };
  canEdit: boolean;
  onSettingsChanged: () => Promise<void> | void;
}

export function OrganizationCard({
  organization,
  selectedOrg,
  canEdit,
  onSettingsChanged,
}: Readonly<OrganizationCardProps>) {
  const orgLocaleValue: Locale = toLocaleOrDefault(organization?.preferredLocale);

  const handleLocaleChange = async (value: Locale | null) => {
    if (!organization || value === organization.preferredLocale || value === null) {
      return;
    }

    try {
      await updateOrganizationSettings({
        organizationId: organization.id,
        preferredLocale: value,
      });
      toast.success(m.settings_org_language_update_success());
      await onSettingsChanged();
    } catch (error) {
      const message =
        error instanceof Error ? error.message : m.settings_org_language_update_error();
      toast.error(message);
    }
  };

  const handleTimezoneChange = async (value: string | null) => {
    if (!organization || value === organization.timezone || value === null) {
      return;
    }

    try {
      await updateOrganizationSettings({ organizationId: organization.id, timezone: value });
      toast.success(m.settings_org_timezone_update_success());
      await onSettingsChanged();
    } catch (error) {
      const message =
        error instanceof Error ? error.message : m.settings_org_timezone_update_error();
      toast.error(message);
    }
  };

  return (
    <Card>
      <CardHeader>
        <CardTitle>{m.settings_org_section_title()}</CardTitle>
      </CardHeader>
      <CardContent>
        <dl className="grid gap-3 text-sm sm:grid-cols-[180px_1fr]">
          <dt className="text-muted-foreground">{m.settings_org_name_label()}</dt>
          <dd>{organization?.name ?? selectedOrg.name}</dd>

          <dt className="text-muted-foreground">{m.settings_org_id_label()}</dt>
          <dd className="break-all">{organization?.id ?? selectedOrg.id}</dd>

          <dt className="text-muted-foreground">{m.settings_org_slug_label()}</dt>
          <dd>{organization?.slug ?? selectedOrg.slug}</dd>

          <dt className="text-muted-foreground">{m.settings_org_language_label()}</dt>
          <dd>
            <OrgLanguageField
              value={orgLocaleValue}
              editable={canEdit}
              onChange={(locale) => {
                void handleLocaleChange(locale);
              }}
            />
          </dd>

          <dt className="text-muted-foreground">{m.settings_org_timezone_label()}</dt>
          <dd>
            <OrgTimezoneField
              value={organization?.timezone ?? selectedOrg.timezone}
              editable={canEdit}
              onChange={(timezone) => {
                void handleTimezoneChange(timezone);
              }}
            />
          </dd>
        </dl>
      </CardContent>
    </Card>
  );
}
