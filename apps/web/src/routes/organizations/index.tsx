import { useT } from "@cared/ui/i18n";
import { Badge, Banner, Button, Empty, Input, LinkButton, Surface } from "@cloudflare/kumo";
import { ArrowRightIcon, BuildingsIcon, PlusIcon } from "@phosphor-icons/react";
import { useQueryClient } from "@tanstack/react-query";
import { createFileRoute } from "@tanstack/react-router";
import { type FormEvent, useState } from "react";
import { ConsoleShell } from "~/components/ConsoleShell.tsx";
import { errorMessage, organizationClient, orgRoleLabel, queryKeys, useOrganizations } from "~/lib/clients.ts";

export const Route = createFileRoute("/organizations/")({
  component: OrganizationsIndexPage,
});

function OrganizationsIndexPage() {
  const t = useT();
  const queryClient = useQueryClient();
  const { data: orgsRes, isLoading } = useOrganizations(true);
  const organizations = orgsRes?.organizations ?? [];

  const [name, setName] = useState("");
  const [verifiedDomain, setVerifiedDomain] = useState("");
  const [creating, setCreating] = useState(false);
  const [err, setErr] = useState<string | null>(null);

  const handleCreate = async (e: FormEvent) => {
    e.preventDefault();
    if (!name.trim()) return;
    setErr(null);
    setCreating(true);
    try {
      await organizationClient.createOrganization({
        name: name.trim(),
        verifiedDomain: verifiedDomain.trim(),
      });
      setName("");
      setVerifiedDomain("");
      await queryClient.invalidateQueries({ queryKey: queryKeys.organizations });
    } catch (e) {
      setErr(errorMessage(e));
    } finally {
      setCreating(false);
    }
  };

  return (
    <ConsoleShell title={t("console.orgsTitle")} description={t("console.orgsDescription")}>
      <div className="space-y-6">
        {err && <Banner variant="error">{err}</Banner>}

        <Surface className="rounded-xl px-5 py-4">
          <div className="grid gap-1">
            <h2 className="text-base font-semibold">{t("console.createOrgTitle")}</h2>
            <p className="text-xs text-kumo-subtle">{t("console.createOrgDescription")}</p>
          </div>
          <form onSubmit={handleCreate} className="mt-4 flex flex-wrap items-end gap-3">
            <div className="min-w-56 flex-1">
              <label className="mb-1 block text-xs font-medium text-kumo-subtle" htmlFor="org-name">
                {t("console.orgNameLabel")}
              </label>
              <Input
                id="org-name"
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder={t("console.orgNamePlaceholder")}
                className="w-full"
                required
              />
            </div>
            <div className="min-w-52 flex-1">
              <label className="mb-1 block text-xs font-medium text-kumo-subtle" htmlFor="org-dom">
                {t("console.verifiedDomainOptional")}
              </label>
              <Input
                id="org-dom"
                value={verifiedDomain}
                onChange={(e) => setVerifiedDomain(e.target.value)}
                placeholder={t("console.verifiedDomainPlaceholder")}
                className="w-full"
              />
            </div>
            <Button type="submit" variant="primary" loading={creating}>
              <PlusIcon size={14} />
              {t("console.createOrgButton")}
            </Button>
          </form>
        </Surface>

        {isLoading ? (
          <div className="text-base text-kumo-subtle">{t("console.loadingOrgs")}</div>
        ) : organizations.length === 0 ? (
          <Empty
            icon={<BuildingsIcon size={28} />}
            title={t("console.noOrgsTitle")}
            description={t("console.noOrgsDescription")}
          />
        ) : (
          <div className="grid gap-4 md:grid-cols-2">
            {organizations.map((org) => (
              <Surface key={org.id} className="flex flex-col justify-between rounded-xl px-5 py-4">
                <div>
                  <div className="flex items-start justify-between gap-2">
                    <div className="flex items-center gap-2">
                      <BuildingsIcon size={18} className="text-kumo-brand" />
                      <h3 className="text-lg font-semibold">{org.name}</h3>
                    </div>
                    <div className="flex gap-1.5">
                      <Badge variant="outline">{org.plan}</Badge>
                      <Badge variant="secondary">{orgRoleLabel(org.callerRole, t)}</Badge>
                    </div>
                  </div>
                  <div className="mt-2 flex flex-wrap gap-3 text-xs text-kumo-subtle">
                    <span>{t("console.childAccountsCount", { count: org.accountCount })}</span>
                    {org.verifiedDomain && <span>{t("console.domainLabel", { domain: org.verifiedDomain })}</span>}
                    {org.enforceTwoFactor && <span>{t("console.twoFaFloorEnforced")}</span>}
                  </div>
                </div>
                <div className="mt-4 border-t border-kumo-hairline pt-3">
                  <LinkButton href={`/organizations/${org.id}/accounts`} variant="secondary" size="sm">
                    {t("console.manageOrgButton")}
                    <ArrowRightIcon size={13} />
                  </LinkButton>
                </div>
              </Surface>
            ))}
          </div>
        )}
      </div>
    </ConsoleShell>
  );
}
