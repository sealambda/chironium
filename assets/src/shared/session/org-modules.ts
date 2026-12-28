import type { OrganizationRecord } from "./organizations-api";

const moduleFlags = { scheduling: "schedulingEnabled" } as const satisfies Record<
  string,
  keyof OrganizationRecord
>;
export type OrgModule = keyof typeof moduleFlags;

export function hasModule(
  org: Pick<OrganizationRecord, (typeof moduleFlags)[OrgModule]> | null | undefined,
  module: OrgModule,
): boolean {
  return org?.[moduleFlags[module]] === true;
}
