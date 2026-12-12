import { BillingMode } from "@cared/proto/cared/account/v1/account_pb";
import { Badge, Banner, Button, Input, Loader, Surface } from "@cloudflare/kumo";
import {
  ArrowRightIcon,
  BuildingsIcon,
  ClipboardTextIcon,
  GearSixIcon,
  KeyIcon,
  PlusIcon,
  UsersIcon,
  UsersThreeIcon,
} from "@phosphor-icons/react";
import { useQueryClient } from "@tanstack/react-query";
import { createFileRoute, Link } from "@tanstack/react-router";
import { type FormEvent, useState } from "react";
import { ConsoleShell } from "~/components/ConsoleShell.tsx";
import { HomePage } from "~/components/HomePage.tsx";
import {
  accountClient,
  accountRoleLabel,
  billingModeLabel,
  errorMessage,
  queryKeys,
  useAccounts,
  useOrganizations,
  useSession,
} from "~/lib/clients.ts";

export const Route = createFileRoute("/")({ component: RootIndex });

function RootIndex() {
  const { data: session, isLoading } = useSession();

  if (isLoading) {
    return (
      <div className="flex min-h-dvh items-center justify-center bg-kumo-canvas">
        <Loader />
      </div>
    );
  }

  // Unauthenticated default: marketing website homepage.
  if (!session?.authenticated) {
    return <HomePage authenticated={false} />;
  }

  // Authenticated: Cloudflare-style console at /.
  return <ConsoleHome />;
}

function ConsoleHome() {
  const queryClient = useQueryClient();
  const { data: accountsRes, isLoading } = useAccounts(true);
  const { data: orgsRes } = useOrganizations(true);

  const accounts = accountsRes?.accounts ?? [];
  const organizations = orgsRes?.organizations ?? [];

  const [newName, setNewName] = useState("");
  const [creating, setCreating] = useState(false);
  const [err, setErr] = useState<string | null>(null);

  const handleCreateAccount = async (e: FormEvent) => {
    e.preventDefault();
    if (!newName.trim()) return;
    setErr(null);
    setCreating(true);
    try {
      await accountClient.createAccount({ name: newName.trim() });
      setNewName("");
      await queryClient.invalidateQueries({ queryKey: queryKeys.accounts });
    } catch (e) {
      setErr(errorMessage(e));
    } finally {
      setCreating(false);
    }
  };

  return (
    <ConsoleShell
      title="Account home"
      description="Select an account to manage members, user groups, API tokens, audit logs, and billing."
      actions={
        <Link to="/organizations">
          <Button variant="secondary" size="sm">
            <BuildingsIcon size={14} />
            Organizations ({organizations.length})
          </Button>
        </Link>
      }
    >
      <div className="space-y-6">
        {err && <Banner variant="error">{err}</Banner>}

        {/* Quick create standalone account */}
        <Surface className="rounded-xl border border-kumo-hairline px-5 py-4">
          <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-end">
            <div className="grid gap-1">
              <h2 className="text-base font-semibold">Create a standalone account</h2>
              <p className="text-xs text-kumo-subtle">
                Every standalone account has its own plan, members, groups, and API tokens. You can link it into an
                organization later without changing its ID or API paths.
              </p>
            </div>
            <form onSubmit={handleCreateAccount} className="flex shrink-0 items-center gap-2">
              <Input
                aria-label="New account name"
                value={newName}
                onChange={(e) => setNewName(e.target.value)}
                placeholder="e.g. Side Project"
                className="w-52"
                required
              />
              <Button type="submit" variant="primary" size="sm" loading={creating}>
                <PlusIcon size={14} />
                Create account
              </Button>
            </form>
          </div>
        </Surface>

        {/* Accounts Grid */}
        {isLoading ? (
          <div className="text-base text-kumo-subtle">Loading accounts…</div>
        ) : (
          <div className="grid gap-4 md:grid-cols-2">
            {accounts.map((acct) => (
              <Surface
                key={acct.id}
                className="flex flex-col justify-between rounded-xl border border-kumo-hairline px-5 py-4"
              >
                <div>
                  <div className="flex items-start justify-between gap-2">
                    <div className="grid gap-1">
                      <h3 className="text-lg font-semibold">{acct.name}</h3>
                      <div className="font-mono text-xs text-kumo-subtle">{acct.id}</div>
                    </div>
                    <div className="flex flex-wrap justify-end gap-1.5">
                      <Badge variant="outline">{acct.plan}</Badge>
                      <Badge variant="secondary">
                        {accountRoleLabel(acct.callerRole)}
                        {acct.inheritedFromOrganization ? " (Org)" : ""}
                      </Badge>
                    </div>
                  </div>

                  <div className="mt-3 flex flex-wrap items-center gap-2 text-xs text-kumo-subtle">
                    <span>
                      Billing:{" "}
                      <strong className="font-medium text-kumo-default">{billingModeLabel(acct.billingMode)}</strong>
                    </span>
                    {acct.billingMode === BillingMode.ORGANIZATION && acct.organizationName && (
                      <Link
                        to="/organizations/$orgId/accounts"
                        params={{ orgId: acct.organizationId }}
                        className="inline-flex items-center gap-1 text-kumo-link hover:underline"
                      >
                        <BuildingsIcon size={12} />
                        {acct.organizationName}
                      </Link>
                    )}
                  </div>

                  {Object.keys(acct.tags).length > 0 && (
                    <div className="mt-3 flex flex-wrap gap-1.5">
                      {Object.entries(acct.tags).map(([k, v]) => (
                        <Badge key={k} variant="outline">
                          {k}={v}
                        </Badge>
                      ))}
                    </div>
                  )}
                </div>

                <div className="mt-5 flex flex-wrap gap-2 border-t border-kumo-hairline pt-3.5">
                  <Link to="/accounts/$accountId/members" params={{ accountId: acct.id }}>
                    <Button variant="secondary" size="sm">
                      <UsersIcon size={13} />
                      Members
                    </Button>
                  </Link>
                  <Link to="/accounts/$accountId/groups" params={{ accountId: acct.id }}>
                    <Button variant="ghost" size="sm">
                      <UsersThreeIcon size={13} />
                      Groups
                    </Button>
                  </Link>
                  <Link to="/accounts/$accountId/tokens" params={{ accountId: acct.id }}>
                    <Button variant="ghost" size="sm">
                      <KeyIcon size={13} />
                      Tokens
                    </Button>
                  </Link>
                  <Link to="/accounts/$accountId/audit-log" params={{ accountId: acct.id }}>
                    <Button variant="ghost" size="sm">
                      <ClipboardTextIcon size={13} />
                      Audit
                    </Button>
                  </Link>
                  <Link to="/accounts/$accountId/settings" params={{ accountId: acct.id }}>
                    <Button variant="ghost" size="sm">
                      <GearSixIcon size={13} />
                      Settings
                    </Button>
                  </Link>
                </div>
              </Surface>
            ))}
          </div>
        )}

        {/* Organizations Summary Strip */}
        {organizations.length > 0 && (
          <Surface className="rounded-xl border border-kumo-hairline px-5 py-4">
            <div className="mb-3 flex items-center justify-between">
              <h2 className="text-base font-semibold">Your organizations</h2>
              <Link
                to="/organizations"
                className="inline-flex items-center gap-1 text-xs font-medium text-kumo-link hover:underline"
              >
                Manage organizations
                <ArrowRightIcon size={12} />
              </Link>
            </div>
            <div className="grid gap-3 sm:grid-cols-2">
              {organizations.map((org) => (
                <Link
                  key={org.id}
                  to="/organizations/$orgId/accounts"
                  params={{ orgId: org.id }}
                  className="flex items-center justify-between rounded-lg border border-kumo-hairline px-4 py-3 hover:bg-kumo-tint"
                >
                  <div className="flex items-center gap-2.5">
                    <BuildingsIcon size={18} className="text-kumo-brand" />
                    <div>
                      <div className="text-base font-medium">{org.name}</div>
                      <div className="text-xs text-kumo-subtle">
                        {org.accountCount} child account{org.accountCount === 1 ? "" : "s"} · {org.plan}
                      </div>
                    </div>
                  </div>
                  <ArrowRightIcon size={14} className="text-kumo-subtle" />
                </Link>
              ))}
            </div>
          </Surface>
        )}
      </div>
    </ConsoleShell>
  );
}
