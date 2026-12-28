import { graphql } from "@/graphql";
import { unwrapMutationResult } from "@/shared/api/error-utils";
import { requestGraphql } from "@/shared/api/graphql";
import type { OrganizationRecord } from "@/shared/session/organizations-api";
import type {
  DurationUnit,
  OrganizationUserRole,
  PrincipalType,
} from "@/shared/types/schema-enums";

// ─── Queries ─────────────────────────────────────────────────────────

const GetOrganizationSettingsQuery = graphql(`
  query GetOrganizationSettings($id: ID!) {
    getOrganization(id: $id) {
      id
      name
      slug
      preferredLocale
      timezone
      owner {
        id
        email
        name
        givenName
        familyName
        principalGrants {
          principalType
          principalId
          active
        }
      }
      organizationUsers {
        id
        role
        principalGrants {
          principalType
          principalId
          active
        }
        user {
          id
          email
          name
          givenName
          familyName
        }
      }
      invitations {
        id
        email
        state
        role
        expiresAt
        principalGrants {
          principalType
          principalId
          active
        }
      }
    }
  }
`);

// ─── Mutations ───────────────────────────────────────────────────────

const CreateOrganizationMutation = graphql(`
  mutation CreateOrganization($input: CreateOrganizationInput!) {
    createOrganization(input: $input) {
      result {
        id
        name
        slug
        timezone
        ownerId
      }
      errors {
        message
      }
    }
  }
`);

const CreateSubscriptionPlanMutation = graphql(`
  mutation CreateSubscriptionPlan($input: CreateSubscriptionPlanInput) {
    createSubscriptionPlan(input: $input) {
      result {
        id
        name
        duration {
          value
          code
        }
        priceAmount {
          amount
          currency
        }
      }
      errors {
        message
      }
    }
  }
`);

const UpdateOrganizationMutation = graphql(`
  mutation UpdateOrganization($id: ID!, $input: UpdateOrganizationInput) {
    updateOrganization(id: $id, input: $input) {
      result {
        id
        preferredLocale
        timezone
      }
      errors {
        message
      }
    }
  }
`);

// Run only by admins: other members read null for the code and link.
const OrganizationInvitationLinksQuery = graphql(`
  query OrganizationInvitationLinks($id: ID!, $invitationId: ID!) {
    getOrganization(id: $id) {
      id
      invitations(filter: { id: { eq: $invitationId } }) {
        id
        inviteCode
        acceptUrl
        expiresAt
      }
    }
  }
`);

const InviteUsersToOrganizationMutation = graphql(`
  mutation InviteUsersToOrganization(
    $id: ID!
    $input: InviteUsersToOrganizationInput
    $email: String!
  ) {
    inviteUsersToOrganization(id: $id, input: $input) {
      result {
        id
        invitations(filter: { email: { eq: $email }, state: { eq: "pending" } }) {
          id
          inviteCode
          acceptUrl
          expiresAt
        }
      }
      errors {
        message
      }
    }
  }
`);

const CreatePrincipalGrantMutation = graphql(`
  mutation CreatePrincipalGrant($input: CreatePrincipalGrantInput!) {
    createPrincipalGrant(input: $input) {
      result {
        id
      }
      errors {
        message
      }
    }
  }
`);

const UpdateOrganizationUserMutation = graphql(`
  mutation UpdateOrganizationUser($id: ID!, $input: UpdateOrganizationUserInput) {
    updateOrganizationUser(id: $id, input: $input) {
      result {
        id
        role
      }
      errors {
        message
      }
    }
  }
`);

const AcceptInvitationMutation = graphql(`
  mutation AcceptInvitation($inviteCode: String!) {
    acceptInvitation(inviteCode: $inviteCode) {
      result {
        id
        organizationId
      }
      errors {
        message
        fields
      }
    }
  }
`);

const RejectInvitationMutation = graphql(`
  mutation RejectInvitation($inviteCode: String!) {
    rejectInvitation(inviteCode: $inviteCode) {
      result {
        id
      }
      errors {
        message
      }
    }
  }
`);

const RevokeInvitationMutation = graphql(`
  mutation RevokeInvitation($id: ID!) {
    revokeInvitation(id: $id) {
      result {
        id
      }
      errors {
        message
      }
    }
  }
`);

const RemoveOrganizationMemberMutation = graphql(`
  mutation RemoveOrganizationMember($id: ID!, $input: RemoveOrganizationMemberInput) {
    removeOrganizationMember(id: $id, input: $input) {
      result {
        id
      }
      errors {
        message
      }
    }
  }
`);

const RenewInvitationMutation = graphql(`
  mutation RenewInvitation($id: ID!) {
    renewInvitation(id: $id) {
      result {
        id
        inviteCode
        acceptUrl
        expiresAt
      }
      errors {
        message
      }
    }
  }
`);

// ─── Types ───────────────────────────────────────────────────────────

/** A link that lets the invitee join, and the code they can type instead. */
export interface InvitationLink {
  url: string;
  code: string;
  expiresAt: string;
}

/** Form data for creating a new subscription plan. */
export interface PlanFormData {
  name: string;
  durationValue: number;
  durationUnit: DurationUnit;
  priceAmount: number;
  currency: string;
}

/** The plan record returned after a successful creation, with nullable API fields flattened. */
export interface CreatedPlan {
  id: string;
  name: string | null;
  durationValue: string | null;
  durationUnit: string | null;
  priceAmount: string | null;
  currency: string | null;
}

/** Collected form state for org creation, submitted in a single batch. */
export interface OrgCreationDraft {
  orgDetails: { name: string; slug: string } | null;
  plans: PlanFormData[];
}

/** Principal grant fields needed for settings role display (matches GraphQL selection). */
interface PrincipalGrantRow {
  principalType: PrincipalType;
  principalId: string;
  active: boolean;
}

/** A user row returned with organization settings (owner or member). */
interface OrganizationMemberUser {
  id: string;
  email: string;
  name: string | null;
  givenName: string | null;
  familyName: string | null;
  principalGrants: PrincipalGrantRow[];
}

/** Join row for org membership; `role` is `OrganizationUserRole`. */
interface OrganizationMembershipRow {
  id: string;
  role: OrganizationUserRole;
  principalGrants: PrincipalGrantRow[];
  user: Omit<OrganizationMemberUser, "principalGrants">;
}

/** Organization settings data including members and invitations. */
export interface OrganizationSettingsData {
  id: string;
  name: string;
  slug: string;
  preferredLocale: string;
  timezone: string;
  owner: OrganizationMemberUser;
  organizationUsers: OrganizationMembershipRow[];
  invitations: Array<{
    id: string;
    email: string | null;
    state: string;
    role: OrganizationUserRole;
    expiresAt: string | null;
    principalGrants: PrincipalGrantRow[];
  }>;
}

// ─── Functions ───────────────────────────────────────────────────────

function toInvitationLink(
  invitation:
    | { inviteCode?: string | null; acceptUrl?: string | null; expiresAt?: string | null }
    | null
    | undefined,
): InvitationLink {
  if (!invitation?.inviteCode || !invitation.acceptUrl || !invitation.expiresAt) {
    throw new Error("The invitation has no link. Only organization managers can see it.");
  }
  return {
    url: invitation.acceptUrl,
    code: invitation.inviteCode,
    expiresAt: invitation.expiresAt,
  };
}

/** Fetch selected organization metadata and invitations. */
export async function fetchOrganizationSettings(
  organizationId: string,
): Promise<OrganizationSettingsData | null> {
  const data = await requestGraphql({
    document: GetOrganizationSettingsQuery,
    variables: { id: organizationId },
    organizationId,
  });

  if (!data.getOrganization) {
    return null;
  }

  return {
    id: data.getOrganization.id,
    name: data.getOrganization.name,
    slug: data.getOrganization.slug,
    preferredLocale: data.getOrganization.preferredLocale,
    timezone: data.getOrganization.timezone,
    owner: {
      id: data.getOrganization.owner.id,
      email: data.getOrganization.owner.email,
      name: data.getOrganization.owner.name ?? null,
      givenName: data.getOrganization.owner.givenName ?? null,
      familyName: data.getOrganization.owner.familyName ?? null,
      principalGrants: data.getOrganization.owner.principalGrants,
    },
    organizationUsers: data.getOrganization.organizationUsers.map((row) => ({
      id: row.id,
      role: row.role,
      principalGrants: row.principalGrants,
      user: {
        id: row.user.id,
        email: row.user.email,
        name: row.user.name ?? null,
        givenName: row.user.givenName ?? null,
        familyName: row.user.familyName ?? null,
      },
    })),
    invitations: data.getOrganization.invitations.map((invitation) => ({
      id: invitation.id,
      email: invitation.email ?? null,
      state: invitation.state,
      role: invitation.role,
      expiresAt: invitation.expiresAt ?? null,
      principalGrants: invitation.principalGrants,
    })),
  };
}

/** Create a new organization with the given name and slug, in the creator's timezone. */
async function createOrganization(data: {
  name: string;
  slug: string;
}): Promise<OrganizationRecord> {
  const result = await requestGraphql({
    document: CreateOrganizationMutation,
    variables: {
      input: {
        name: data.name,
        slug: data.slug,
        timezone: Intl.DateTimeFormat().resolvedOptions().timeZone,
      },
    },
  });

  const organization = unwrapMutationResult(
    result.createOrganization,
    "Failed to create organization.",
  );

  return {
    ...organization,
    organizationUsers: [],
    // Only the server's operator switches it on.
    schedulingEnabled: false,
    bookingAddress: null,
    bookingEmail: null,
  };
}

/** Create a subscription plan for an organization with duration and pricing. */
export async function createSubscriptionPlan(
  data: PlanFormData,
  organizationId: string,
): Promise<CreatedPlan> {
  const result = await requestGraphql({
    document: CreateSubscriptionPlanMutation,
    variables: {
      input: {
        name: data.name,
        duration: {
          value: String(data.durationValue),
          code: data.durationUnit,
        },
        priceAmount: {
          amount: String(data.priceAmount),
          currency: data.currency,
        },
      },
    },
    organizationId,
  });

  const plan = unwrapMutationResult(
    result.createSubscriptionPlan,
    "Failed to create subscription plan.",
  );

  return {
    id: plan.id,
    name: plan.name ?? null,
    durationValue: plan.duration?.value ?? null,
    durationUnit: plan.duration?.code ?? null,
    priceAmount: plan.priceAmount?.amount ?? null,
    currency: plan.priceAmount?.currency ?? null,
  };
}

/** Invite a user by email to the given organization. Returns the link to share. */
export async function inviteUserToOrganization(params: {
  organizationId: string;
  email: string;
  role: OrganizationUserRole;
}): Promise<InvitationLink> {
  const result = await requestGraphql({
    document: InviteUsersToOrganizationMutation,
    variables: {
      id: params.organizationId,
      input: {
        invitations: [{ email: params.email, role: params.role }],
      },
      email: params.email,
    },
    organizationId: params.organizationId,
  });

  const organization = unwrapMutationResult(
    result.inviteUsersToOrganization,
    "Failed to invite member.",
  );
  return toInvitationLink(organization.invitations[0]);
}

/**
 * Invite a user and attach principal grants (e.g. link accepted account to a practitioner).
 * Returns the link to share.
 */
export async function inviteUserWithPrincipalGrants(params: {
  organizationId: string;
  email: string;
  principalGrants: Array<{ principalType: PrincipalType; principalId: string }>;
  role?: OrganizationUserRole;
}): Promise<InvitationLink> {
  const invitation =
    params.role === undefined
      ? { email: params.email, principalGrants: params.principalGrants }
      : {
          email: params.email,
          principalGrants: params.principalGrants,
          role: params.role,
        };

  const result = await requestGraphql({
    document: InviteUsersToOrganizationMutation,
    variables: {
      id: params.organizationId,
      input: {
        invitations: [invitation],
      },
      email: params.email,
    },
    organizationId: params.organizationId,
  });

  const organization = unwrapMutationResult(
    result.inviteUsersToOrganization,
    "Failed to send invitation.",
  );
  return toInvitationLink(organization.invitations[0]);
}

/** Link an existing org member or pending invitation to a principal (tenant-scoped; power users only). */
export async function createPrincipalGrant(params: {
  organizationId: string;
  userId?: string;
  invitationId?: string;
  principalType: PrincipalType;
  principalId: string;
}): Promise<void> {
  const hasUserId = params.userId != null && params.userId !== "";
  const hasInvitationId = params.invitationId != null && params.invitationId !== "";
  if (hasUserId === hasInvitationId) {
    throw new Error(
      "Provide exactly one of userId or invitationId when linking a principal grant.",
    );
  }

  const result = await requestGraphql({
    document: CreatePrincipalGrantMutation,
    variables: {
      input: {
        ...(hasUserId ? { userId: params.userId } : { invitationId: params.invitationId }),
        principalType: params.principalType,
        principalId: params.principalId,
        active: true,
      },
    },
    organizationId: params.organizationId,
  });

  unwrapMutationResult(result.createPrincipalGrant, "Failed to link principal grant.");
}

/** Update organization role for an active member (not the owner row). */
export async function updateOrganizationUserRole(params: {
  organizationId: string;
  organizationUserId: string;
  role: OrganizationUserRole;
}): Promise<void> {
  const result = await requestGraphql({
    document: UpdateOrganizationUserMutation,
    variables: {
      id: params.organizationUserId,
      input: { role: params.role },
    },
    organizationId: params.organizationId,
  });

  unwrapMutationResult(result.updateOrganizationUser, "Failed to update member role.");
}

/** Accept a pending invitation using its invite code. Returns the joined organization's ID. */
export async function acceptInvitation(inviteCode: string): Promise<string> {
  const result = await requestGraphql({
    document: AcceptInvitationMutation,
    variables: { inviteCode },
  });

  const invitation = unwrapMutationResult(result.acceptInvitation, "Failed to accept invitation.");
  return invitation.organizationId;
}

/** Reject a pending invitation using its invite code. */
export async function rejectInvitation(inviteCode: string): Promise<void> {
  const result = await requestGraphql({
    document: RejectInvitationMutation,
    variables: { inviteCode },
  });

  unwrapMutationResult(result.rejectInvitation, "Failed to reject invitation.");
}

/** Update the organization's preferred locale for invitation emails, or its timezone. */
export async function updateOrganizationSettings(params: {
  organizationId: string;
  preferredLocale?: string;
  timezone?: string;
  bookingAddress?: string | null;
  bookingEmail?: string | null;
}): Promise<void> {
  const result = await requestGraphql({
    document: UpdateOrganizationMutation,
    variables: {
      id: params.organizationId,
      input: {
        preferredLocale: params.preferredLocale,
        timezone: params.timezone,
        bookingAddress: params.bookingAddress,
        bookingEmail: params.bookingEmail,
      },
    },
    organizationId: params.organizationId,
  });

  unwrapMutationResult(result.updateOrganization, "Failed to update organization settings.");
}

/** Revoke a pending invitation from organization settings. */
export async function revokeInvitation(params: {
  organizationId: string;
  invitationId: string;
}): Promise<void> {
  const result = await requestGraphql({
    document: RevokeInvitationMutation,
    variables: { id: params.invitationId },
    organizationId: params.organizationId,
  });

  unwrapMutationResult(result.revokeInvitation, "Failed to revoke invitation.");
}

/**
 * Remove a member from the organization. Their patients go to
 * `reassignToPractitionerId`, or stay unassigned when it is `null`.
 */
export async function removeOrganizationMember(params: {
  organizationId: string;
  organizationUserId: string;
  reassignToPractitionerId: string | null;
}): Promise<void> {
  const result = await requestGraphql({
    document: RemoveOrganizationMemberMutation,
    variables: {
      id: params.organizationUserId,
      input: { reassignToPractitionerId: params.reassignToPractitionerId },
    },
    organizationId: params.organizationId,
  });

  unwrapMutationResult(result.removeOrganizationMember, "Failed to remove member.");
}

/** Fetch the link of a pending invitation. Admins only. */
export async function fetchInvitationLink(params: {
  organizationId: string;
  invitationId: string;
}): Promise<InvitationLink> {
  const data = await requestGraphql({
    document: OrganizationInvitationLinksQuery,
    variables: { id: params.organizationId, invitationId: params.invitationId },
    organizationId: params.organizationId,
  });

  return toInvitationLink(data.getOrganization?.invitations[0]);
}

/** Give a pending invitation a new code and a new 7-day expiry. Returns the new link. */
export async function renewInvitation(params: {
  organizationId: string;
  invitationId: string;
}): Promise<InvitationLink> {
  const result = await requestGraphql({
    document: RenewInvitationMutation,
    variables: { id: params.invitationId },
    organizationId: params.organizationId,
  });

  return toInvitationLink(
    unwrapMutationResult(result.renewInvitation, "Failed to renew invitation."),
  );
}

/**
 * Submit the entire org creation draft in one shot.
 * Creates the organization first, then all subscription plans concurrently.
 * Returns the new organization's ID.
 */
export async function submitOrgCreation(draft: OrgCreationDraft): Promise<string> {
  if (!draft.orgDetails) {
    throw new Error("Organization details are required.");
  }

  const org = await createOrganization(draft.orgDetails);

  if (draft.plans.length > 0) {
    await Promise.all(draft.plans.map((plan) => createSubscriptionPlan(plan, org.id)));
  }

  return org.id;
}
