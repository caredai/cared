import { useT } from "@cared/ui/i18n";
import { Badge, Banner, Button, Dialog, Empty, Input, LinkButton, Surface } from "@cloudflare/kumo";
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

  const [createOpen, setCreateOpen] = useState(false);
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
      setCreateOpen(false);
      await queryClient.invalidateQueries({ queryKey: queryKeys.organizations });
    } catch (e) {
      setErr(errorMessage(e));
    } finally {
      setCreating(false);
    }
  };

  return (
    <ConsoleShell
      title={t("console.orgsTitle")}
      description={t("console.orgsDescription")}
      actions={
        <Button type="button" variant="primary" size="sm" onClick={() => setCreateOpen(true)}>
          <PlusIcon size={14} />
          {t("console.newOrgButton")}
        </Button>
      }
    >
      <div className="space-y-6">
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

      {/* Always mounted (never conditionally rendered) per Kumo dialog-rendering rule */}
      <Dialog.Root
        open={createOpen}
        onOpenChange={(open) => {
          setCreateOpen(open);
          if (!open) setErr(null);
        }}
      >
        <Dialog className="p-6">
          <Dialog.Title className="text-lg font-semibold">{t("console.createOrgTitle")}</Dialog.Title>
          <Dialog.Description className="mt-1 text-sm text-kumo-subtle">
            {t("console.createOrgDescription")}
          </Dialog.Description>
          {err && (
            <div className="mt-3">
              <Banner variant="error">{err}</Banner>
            </div>
          )}
          <form onSubmit={handleCreate} className="mt-4 space-y-4">
            <div>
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
            <div>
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
            <div className="flex justify-end gap-2">
              <Button type="button" variant="secondary" size="sm" onClick={() => setCreateOpen(false)}>
                {t("common.cancel")}
              </Button>
              <Button type="submit" variant="primary" size="sm" loading={creating}>
                {t("console.createOrgButton")}
              </Button>
            </div>
          </form>
        </Dialog>
      </Dialog.Root>
    </ConsoleShell>
  );
}
