import { BillingMode } from "@cared/proto/cared/account/v1/account_pb";
import { useT } from "@cared/ui/i18n";
import { Badge, Banner, Button, DeleteResource, Input, LinkButton, Select, Surface, Switch } from "@cloudflare/kumo";
import { BuildingsIcon, TrashIcon } from "@phosphor-icons/react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { createFileRoute, useNavigate } from "@tanstack/react-router";
import { type FormEvent, useEffect, useState } from "react";
import { ConsoleShell } from "~/components/ConsoleShell.tsx";
import {
  accountClient,
  billingModeLabel,
  errorMessage,
  organizationClient,
  queryKeys,
  useOrganizations,
} from "~/lib/clients.ts";

export const Route = createFileRoute("/accounts/$accountId/settings")({
  component: AccountSettingsPage,
});

function AccountSettingsPage() {
  const t = useT();
  const { accountId } = Route.useParams();
  const navigate = useNavigate();
  const queryClient = useQueryClient();

  const { data: acctRes } = useQuery({
    queryKey: queryKeys.account(accountId),
    queryFn: () => accountClient.getAccount({ accountId }),
  });
  const { data: orgsRes } = useOrganizations(true);

  const account = acctRes?.account;
  const organizations = orgsRes?.organizations ?? [];

  const [name, setName] = useState("");
  const [tagsText, setTagsText] = useState("");
  const [enforce2FA, setEnforce2FA] = useState(false);
  const [linkOrgId, setLinkOrgId] = useState("");
  const [err, setErr] = useState<string | null>(null);
  const [savedMsg, setSavedMsg] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [deleteOpen, setDeleteOpen] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const [deleteErr, setDeleteErr] = useState<string | undefined>(undefined);

  useEffect(() => {
    if (account) {
      setName(account.name);
      setEnforce2FA(account.enforceTwoFactor);
      setTagsText(
        Object.entries(account.tags)
          .map(([k, v]) => `${k}=${v}`)
          .join(", "),
      );
    }
  }, [account]);

  const handleSave = async (e: FormEvent) => {
    e.preventDefault();
    setErr(null);
    setSavedMsg(null);
    setSaving(true);
    try {
      const tags: Record<string, string> = {};
      for (const pair of tagsText.split(",")) {
        const [k, v] = pair.split("=").map((s) => s.trim());
        if (k && v) tags[k] = v;
      }
      await accountClient.updateAccount({
        accountId,
        name: name.trim(),
        tags,
        enforceTwoFactor: enforce2FA,
      });
      await queryClient.invalidateQueries({ queryKey: queryKeys.account(accountId) });
      await queryClient.invalidateQueries({ queryKey: queryKeys.accounts });
      setSavedMsg(t("common.saved"));
    } catch (e) {
      setErr(errorMessage(e));
    } finally {
      setSaving(false);
    }
  };

  return (
    <ConsoleShell
      accountId={accountId}
      title={t("console.acctSettingsTitle", { name: account?.name ?? t("console.colAccount") })}
      description={t("console.acctSettingsDescription")}
    >
      <div className="space-y-6">
        {err && <Banner variant="error">{err}</Banner>}
        {savedMsg && <Banner>{savedMsg}</Banner>}

        {/* General & security settings */}
        <Surface className="rounded-xl px-5 py-4">
          <h2 className="text-base font-semibold">{t("console.generalAndSecurity")}</h2>
          <form onSubmit={handleSave} className="mt-4 space-y-4">
            <div className="grid gap-4 sm:grid-cols-2">
              <div>
                <label className="mb-1 block text-xs font-medium text-kumo-subtle" htmlFor="a-name">
                  {t("console.accountNameLabel")}
                </label>
                <Input id="a-name" value={name} onChange={(e) => setName(e.target.value)} className="w-full" required />
              </div>
              <div>
                <label className="mb-1 block text-xs font-medium text-kumo-subtle" htmlFor="a-tags">
                  {t("console.tagsLabel")}
                </label>
                <Input
                  id="a-tags"
                  value={tagsText}
                  onChange={(e) => setTagsText(e.target.value)}
                  placeholder={t("console.tagsPlaceholder")}
                  className="w-full"
                />
              </div>
            </div>

            <div className="flex items-center justify-between rounded-lg border border-kumo-hairline px-4 py-3">
              <div className="grid gap-0.5">
                <div className="text-base font-medium">{t("console.enforce2FATitle")}</div>
                <div className="text-xs text-kumo-subtle">
                  {account?.organizationId ? t("console.enforce2FAOrgDesc") : t("console.enforce2FAStandaloneDesc")}
                </div>
              </div>
              <Switch checked={enforce2FA} onCheckedChange={setEnforce2FA} />
            </div>

            <Button type="submit" variant="primary" size="sm" loading={saving}>
              {t("common.save")}
            </Button>
          </form>
        </Surface>

        {/* Billing & organization linkage */}
        <Surface className="rounded-xl px-5 py-4">
          <div className="flex items-start justify-between gap-4">
            <div className="grid gap-1">
              <h2 className="text-base font-semibold">{t("console.planBillingTitle")}</h2>
              <p className="text-xs text-kumo-subtle">{t("console.planBillingDesc")}</p>
            </div>
            {account && <Badge variant="secondary">{account.plan}</Badge>}
          </div>

          <div className="mt-4 rounded-lg border border-kumo-hairline bg-kumo-elevated px-4 py-3 text-base">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <div className="text-xs text-kumo-subtle">{t("console.billingModeLabel")}</div>
                <div className="font-medium">
                  {account ? billingModeLabel(account.billingMode, t) : t("common.none")}
                </div>
              </div>

              {account?.billingMode === BillingMode.ORGANIZATION && account.organizationId ? (
                <div className="flex items-center gap-2">
                  <LinkButton href={`/organizations/${account.organizationId}/accounts`} variant="secondary" size="sm">
                    <BuildingsIcon size={14} />
                    {account.organizationName || t("console.viewOrg")}
                  </LinkButton>
                  <Button
                    variant="ghost"
                    size="sm"
                    onClick={async () => {
                      setErr(null);
                      try {
                        await organizationClient.unlinkAccount({
                          organizationId: account.organizationId,
                          accountId,
                        });
                        await queryClient.invalidateQueries({
                          queryKey: queryKeys.account(accountId),
                        });
                        await queryClient.invalidateQueries({ queryKey: queryKeys.accounts });
                      } catch (e) {
                        setErr(errorMessage(e));
                      }
                    }}
                  >
                    {t("console.unlinkToStandalone")}
                  </Button>
                </div>
              ) : (
                <div className="flex flex-wrap items-center gap-2">
                  <div className="min-w-52">
                    <Select
                      aria-label={t("console.selectOrgAria")}
                      placeholder={t("console.selectOrgPlaceholder")}
                      value={linkOrgId || null}
                      onValueChange={(v) => setLinkOrgId(v ?? "")}
                      items={organizations.map((o) => ({ label: o.name, value: o.id }))}
                      className="w-full"
                    >
                      {organizations.map((o) => (
                        <Select.Option key={o.id} value={o.id}>
                          {o.name}
                        </Select.Option>
                      ))}
                    </Select>
                  </div>
                  <Button
                    variant="secondary"
                    disabled={!linkOrgId}
                    onClick={async () => {
                      setErr(null);
                      try {
                        await organizationClient.linkAccount({
                          organizationId: linkOrgId,
                          accountId,
                        });
                        setLinkOrgId("");
                        await queryClient.invalidateQueries({
                          queryKey: queryKeys.account(accountId),
                        });
                        await queryClient.invalidateQueries({ queryKey: queryKeys.accounts });
                      } catch (e) {
                        setErr(errorMessage(e));
                      }
                    }}
                  >
                    {t("console.linkAccountButton")}
                  </Button>
                </div>
              )}
            </div>
          </div>
        </Surface>

        {/* Danger zone */}
        <Surface className="rounded-xl border border-kumo-danger px-5 py-4">
          <div className="flex items-center justify-between gap-4">
            <div className="grid gap-1">
              <h2 className="text-base font-semibold text-kumo-danger">{t("console.deleteAccountButton")}</h2>
              <p className="text-xs text-kumo-subtle">{t("console.deleteAccountDesc")}</p>
            </div>
            <Button variant="destructive" size="sm" onClick={() => setDeleteOpen(true)}>
              <TrashIcon size={14} />
              {t("console.deleteAccountButton")}
            </Button>
          </div>
        </Surface>
      </div>

      {/* Always mounted (never conditionally rendered) per Kumo dialog-rendering rule */}
      <DeleteResource
        open={deleteOpen}
        onOpenChange={(open) => {
          setDeleteOpen(open);
          if (!open) setDeleteErr(undefined);
        }}
        resourceType="account"
        resourceName={account?.name ?? accountId}
        isDeleting={deleting}
        errorMessage={deleteErr}
        onDelete={async () => {
          setDeleting(true);
          setDeleteErr(undefined);
          try {
            await accountClient.deleteAccount({ accountId });
            await queryClient.invalidateQueries({ queryKey: queryKeys.accounts });
            setDeleteOpen(false);
            void navigate({ to: "/" });
          } catch (e) {
            setDeleteErr(errorMessage(e));
          } finally {
            setDeleting(false);
          }
        }}
      />
    </ConsoleShell>
  );
}
