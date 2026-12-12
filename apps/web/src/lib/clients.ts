import type { Timestamp } from "@bufbuild/protobuf/wkt";
import { AccountRole, AccountService, BillingMode } from "@cared/proto/cared/account/v1/account_pb";
import { AuthService } from "@cared/proto/cared/auth/v1/auth_pb";
import { OrganizationRole, OrganizationService } from "@cared/proto/cared/organization/v1/organization_pb";
import { createClient } from "@connectrpc/connect";
import { useQuery } from "@tanstack/react-query";
import { createTransport } from "./transport.ts";

const sharedTransport = createTransport();

export const authClient = createClient(AuthService, sharedTransport);
export const accountClient = createClient(AccountService, sharedTransport);
export const organizationClient = createClient(OrganizationService, sharedTransport);

export const queryKeys = {
  session: ["auth", "session"] as const,
  accounts: ["accounts"] as const,
  account: (id: string) => ["accounts", id] as const,
  accountMembers: (id: string) => ["accounts", id, "members"] as const,
  accountGroups: (id: string) => ["accounts", id, "groups"] as const,
  accountTokens: (id: string) => ["accounts", id, "tokens"] as const,
  accountAuditLogs: (id: string) => ["accounts", id, "audit-logs"] as const,
  userTokens: ["users", "me", "tokens"] as const,
  organizations: ["organizations"] as const,
  organization: (id: string) => ["organizations", id] as const,
  organizationAccounts: (id: string) => ["organizations", id, "accounts"] as const,
  organizationMembers: (id: string) => ["organizations", id, "members"] as const,
  organizationGroups: (id: string) => ["organizations", id, "groups"] as const,
  organizationTokens: (id: string) => ["organizations", id, "tokens"] as const,
  organizationAuditLogs: (id: string) => ["organizations", id, "audit-logs"] as const,
};

export function useSession() {
  return useQuery({
    queryKey: queryKeys.session,
    queryFn: () => authClient.getSession({}),
    retry: false,
    staleTime: 15_000,
  });
}

export function useAccounts(enabled = true) {
  return useQuery({
    queryKey: queryKeys.accounts,
    queryFn: () => accountClient.listAccounts({}),
    enabled,
  });
}

export function useOrganizations(enabled = true) {
  return useQuery({
    queryKey: queryKeys.organizations,
    queryFn: () => organizationClient.listOrganizations({}),
    enabled,
  });
}

export const ACCOUNT_ROLE_OPTIONS: { value: AccountRole; label: string; description: string }[] = [
  {
    value: AccountRole.OWNER,
    label: "Owner",
    description: "Full control over the account, members, billing and deletion.",
  },
  {
    value: AccountRole.ADMIN,
    label: "Admin",
    description: "Manages account resources, members, groups and tokens.",
  },
  {
    value: AccountRole.BILLING,
    label: "Billing",
    description: "Manages plan, invoices and usage.",
  },
  {
    value: AccountRole.AUDITOR,
    label: "Auditor",
    description: "Read-only access to audit logs and account metadata.",
  },
  {
    value: AccountRole.MEMBER,
    label: "Member",
    description: "Base membership with no default write access until granted resource roles.",
  },
];

export const ORG_ROLE_OPTIONS: { value: OrganizationRole; label: string; description: string }[] = [
  {
    value: OrganizationRole.OWNER,
    label: "Org Owner",
    description: "Full organization control and implicit owner of every child account.",
  },
  {
    value: OrganizationRole.ADMIN,
    label: "Org Admin",
    description: "Manages organization settings and implicitly manages every child account.",
  },
  {
    value: OrganizationRole.BILLING,
    label: "Org Billing",
    description: "Manages consolidated billing and usage across all child accounts.",
  },
  {
    value: OrganizationRole.AUDITOR,
    label: "Org Auditor",
    description: "Read-only access to aggregated audit logs across all child accounts.",
  },
  {
    value: OrganizationRole.MEMBER,
    label: "Org Member",
    description: "In the organization directory; no child account access until granted via groups.",
  },
];

export const PERMISSION_SCOPES = [
  "accounts:read",
  "accounts:write",
  "members:read",
  "members:write",
  "groups:read",
  "groups:write",
  "tokens:read",
  "tokens:write",
  "audit:read",
  "organizations:read",
  "organizations:write",
] as const;

import type { T } from "@cared/ui/i18n";

export function accountRoleLabel(role: AccountRole, t?: T): string {
  if (t) {
    switch (role) {
      case AccountRole.OWNER:
        return t("common.role.accountOwner");
      case AccountRole.ADMIN:
        return t("common.role.accountAdmin");
      case AccountRole.BILLING:
        return t("common.role.accountBilling");
      case AccountRole.AUDITOR:
        return t("common.role.accountAuditor");
      case AccountRole.MEMBER:
        return t("common.role.accountMember");
      default:
        return t("common.role.unknown");
    }
  }
  return ACCOUNT_ROLE_OPTIONS.find((r) => r.value === role)?.label ?? "Unknown";
}

export function orgRoleLabel(role: OrganizationRole, t?: T): string {
  if (t) {
    switch (role) {
      case OrganizationRole.OWNER:
        return t("common.role.orgOwner");
      case OrganizationRole.ADMIN:
        return t("common.role.orgAdmin");
      case OrganizationRole.BILLING:
        return t("common.role.orgBilling");
      case OrganizationRole.AUDITOR:
        return t("common.role.orgAuditor");
      case OrganizationRole.MEMBER:
        return t("common.role.orgMember");
      default:
        return t("common.role.unknown");
    }
  }
  return ORG_ROLE_OPTIONS.find((r) => r.value === role)?.label ?? "Unknown";
}

export function billingModeLabel(mode: BillingMode, t?: T): string {
  if (t) {
    return mode === BillingMode.ORGANIZATION ? t("common.billing.consolidated") : t("common.billing.standalone");
  }
  return mode === BillingMode.ORGANIZATION ? "Consolidated (Organization)" : "Standalone";
}

export function formatTimestamp(ts?: Timestamp, locale?: string): string {
  if (!ts) return "—";
  const ms = Number(ts.seconds) * 1000 + Math.floor(ts.nanos / 1_000_000);
  if (!Number.isFinite(ms) || ms <= 0) return "—";
  return new Date(ms).toLocaleString(locale);
}

export function errorMessage(err: unknown): string {
  if (err instanceof Error) return err.message.replace(/^\[[^\]]+\]\s*/, "");
  return String(err);
}
