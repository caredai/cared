import { BillingMode } from "@cared/proto/cared/account/v1/account_pb";
import { useT } from "@cared/ui/i18n";
import { Badge, Banner, Button, Input, LinkButton, Loader, Surface } from "@cloudflare/kumo";
import { ArrowRightIcon, BuildingsIcon, GearSixIcon, PlusIcon } from "@phosphor-icons/react";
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

  if (!session?.authenticated) {
    return <HomePage authenticated={false} />;
  }

  return <ConsoleOverview />;
}

function ConsoleOverview() {
  const t = useT();
  const queryClient = useQueryClient();
  const { data: accountsRes, isLoading } = useAccounts(true);
  const { data: orgsRes } = useOrganizations(true);

  const [newName, setNewName] = useState("");
  const [creating, setCreating] = useState(false);
  const [err, setErr] = useState<string | null>(null);

  const accounts = accountsRes?.accounts ?? [];
  const organizations = orgsRes?.organizations ?? [];

  const handleCreateAccount = async (e: FormEvent) => {
    e.preventDefault();
    if (!newName.trim()) return;
    setErr(null);
    setCreating(true);
    try {
      await accountClient.createAccount({ name: newName.trim(), organizationId: "" });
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
      title={t("console.homeTitle")}
      description={t("console.homeDescription")}
      actions={
        <LinkButton href="/organizations" variant="secondary" size="sm">
          <BuildingsIcon size={14} />
          {t("console.orgsButton", { count: organizations.length })}
        </LinkButton>
      }
    >
      <div className="space-y-6">
        {err && <Banner variant="error">{err}</Banner>}

        <Surface className="rounded-xl px-5 py-4">
          <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-end">
            <div className="grid gap-1">
              <h2 className="text-base font-semibold">{t("console.createStandaloneTitle")}</h2>
              <p className="text-xs text-kumo-subtle">{t("console.createStandaloneDescription")}</p>
            </div>
            <form
              onSubmit={handleCreateAccount}
              className="flex w-full flex-col gap-2 sm:w-auto sm:shrink-0 sm:flex-row sm:items-center"
            >
              <Input
                aria-label={t("console.newAccountAria")}
                value={newName}
                onChange={(e) => setNewName(e.target.value)}
                placeholder={t("console.newAccountPlaceholder")}
                className="w-full sm:w-52"
                required
              />
              <Button type="submit" variant="primary" loading={creating} className="w-full justify-center sm:w-auto">
                <PlusIcon size={14} />
                {t("console.createAccountButton")}
              </Button>
            </form>
          </div>
        </Surface>

        {isLoading ? (
          <div className="text-base text-kumo-subtle">{t("console.loadingAccounts")}</div>
        ) : (
          <div className="grid gap-4 md:grid-cols-2">
            {accounts.map((acct) => (
              <Surface key={acct.id} className="flex flex-col justify-between rounded-xl px-5 py-4">
                <div>
                  <div className="flex items-start justify-between gap-2">
                    <div className="grid gap-1">
                      <h3 className="text-lg font-semibold">{acct.name}</h3>
                      <div className="font-mono text-xs text-kumo-subtle">{acct.id}</div>
                    </div>
                    <div className="flex shrink-0 items-center gap-1.5">
                      <Badge variant="outline">{acct.plan}</Badge>
                      <Badge variant="secondary">
                        {acct.inheritedFromOrganization
                          ? t("console.inheritedRole", { role: accountRoleLabel(acct.callerRole, t) })
                          : accountRoleLabel(acct.callerRole, t)}
                      </Badge>
                    </div>
                  </div>

                  <div className="mt-3 flex flex-wrap items-center gap-2 text-xs text-kumo-subtle">
                    <span>
                      {t("console.billingLabel")}{" "}
                      <strong className="font-medium text-kumo-default">{billingModeLabel(acct.billingMode, t)}</strong>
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

                <div className="mt-5 flex items-center justify-end border-t border-kumo-hairline pt-3.5">
                  <LinkButton href={`/accounts/${acct.id}/settings`} variant="secondary" size="sm">
                    <GearSixIcon size={13} />
                    {t("console.accountSettingsButton")}
                    <ArrowRightIcon size={13} />
                  </LinkButton>
                </div>
              </Surface>
            ))}
          </div>
        )}

        {organizations.length > 0 && (
          <Surface className="rounded-xl px-5 py-4">
            <div className="mb-3 flex items-center justify-between">
              <h2 className="text-base font-semibold">{t("console.yourOrgsTitle")}</h2>
              <Link
                to="/organizations"
                className="inline-flex items-center gap-1 text-xs font-medium text-kumo-link hover:underline"
              >
                {t("console.manageOrgsLink")}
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
                        {t("console.childAccountsCount", { count: org.accountCount })} · {org.plan}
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
