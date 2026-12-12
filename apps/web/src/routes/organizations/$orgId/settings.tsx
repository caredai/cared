import { useT } from "@cared/ui/i18n";
import { Badge, Banner, Button, DeleteResource, Input, Surface, Switch } from "@cloudflare/kumo";
import { TrashIcon } from "@phosphor-icons/react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { createFileRoute, useNavigate } from "@tanstack/react-router";
import { type FormEvent, useEffect, useState } from "react";
import { ConsoleShell } from "~/components/ConsoleShell.tsx";
import { errorMessage, organizationClient, queryKeys } from "~/lib/clients.ts";

export const Route = createFileRoute("/organizations/$orgId/settings")({
  component: OrganizationSettingsPage,
});

function OrganizationSettingsPage() {
  const t = useT();
  const { orgId } = Route.useParams();
  const navigate = useNavigate();
  const queryClient = useQueryClient();

  const { data: orgRes } = useQuery({
    queryKey: queryKeys.organization(orgId),
    queryFn: () => organizationClient.getOrganization({ organizationId: orgId }),
  });

  const org = orgRes?.organization;
  const [name, setName] = useState("");
  const [verifiedDomain, setVerifiedDomain] = useState("");
  const [enforce2FA, setEnforce2FA] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const [savedMsg, setSavedMsg] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [deleteOpen, setDeleteOpen] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const [deleteErr, setDeleteErr] = useState<string | undefined>(undefined);

  useEffect(() => {
    if (org) {
      setName(org.name);
      setVerifiedDomain(org.verifiedDomain);
      setEnforce2FA(org.enforceTwoFactor);
    }
  }, [org]);

  const handleSave = async (e: FormEvent) => {
    e.preventDefault();
    setErr(null);
    setSavedMsg(null);
    setSaving(true);
    try {
      await organizationClient.updateOrganization({
        organizationId: orgId,
        name: name.trim(),
        verifiedDomain: verifiedDomain.trim(),
        enforceTwoFactor: enforce2FA,
      });
      await queryClient.invalidateQueries({ queryKey: queryKeys.organization(orgId) });
      await queryClient.invalidateQueries({ queryKey: queryKeys.organizations });
      setSavedMsg(t("common.saved"));
    } catch (e) {
      setErr(errorMessage(e));
    } finally {
      setSaving(false);
    }
  };

  return (
    <ConsoleShell
      organizationId={orgId}
      title={t("console.orgSettingsTitle", { name: org?.name ?? t("nav.orgBadge") })}
      description={t("console.orgSettingsDescription")}
    >
      <div className="space-y-6">
        {err && <Banner variant="error">{err}</Banner>}
        {savedMsg && <Banner>{savedMsg}</Banner>}

        <Surface className="rounded-xl px-5 py-4">
          <h2 className="text-base font-semibold">{t("console.generalGuardrailsTitle")}</h2>
          <form onSubmit={handleSave} className="mt-4 space-y-4">
            <div className="grid gap-4 sm:grid-cols-2">
              <div>
                <label className="mb-1 block text-xs font-medium text-kumo-subtle" htmlFor="os-n">
                  {t("console.orgNameLabel")}
                </label>
                <Input id="os-n" value={name} onChange={(e) => setName(e.target.value)} className="w-full" required />
              </div>
              <div>
                <label className="mb-1 block text-xs font-medium text-kumo-subtle" htmlFor="os-d">
                  {t("console.verifiedDomainSsoLabel")}
                </label>
                <Input
                  id="os-d"
                  value={verifiedDomain}
                  onChange={(e) => setVerifiedDomain(e.target.value)}
                  placeholder={t("console.verifiedDomainPlaceholder")}
                  className="w-full"
                />
              </div>
            </div>

            <div className="flex items-center justify-between rounded-lg border border-kumo-hairline px-4 py-3">
              <div className="grid gap-0.5">
                <div className="text-base font-medium">{t("console.enforce2FAOrgAllTitle")}</div>
                <div className="text-xs text-kumo-subtle">{t("console.enforce2FAOrgAllDesc")}</div>
              </div>
              <Switch checked={enforce2FA} onCheckedChange={setEnforce2FA} />
            </div>

            <Button type="submit" variant="primary" size="sm" loading={saving}>
              {t("common.save")}
            </Button>
          </form>
        </Surface>

        <Surface className="rounded-xl px-5 py-4">
          <div className="flex items-center justify-between">
            <div className="grid gap-1">
              <h2 className="text-base font-semibold">{t("console.consolidatedBillingTitle")}</h2>
              <p className="text-xs text-kumo-subtle">{t("console.consolidatedBillingDesc")}</p>
            </div>
            {org && <Badge variant="secondary">{org.plan}</Badge>}
          </div>
        </Surface>

        <Surface className="rounded-xl border border-kumo-danger px-5 py-4">
          <div className="flex items-center justify-between gap-4">
            <div className="grid gap-1">
              <h2 className="text-base font-semibold text-kumo-danger">{t("console.deleteOrgButton")}</h2>
              <p className="text-xs text-kumo-subtle">{t("console.deleteOrgDesc")}</p>
            </div>
            <Button variant="destructive" size="sm" onClick={() => setDeleteOpen(true)}>
              <TrashIcon size={14} />
              {t("console.deleteOrgButton")}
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
        resourceType="organization"
        resourceName={org?.name ?? orgId}
        isDeleting={deleting}
        errorMessage={deleteErr}
        onDelete={async () => {
          setDeleting(true);
          setDeleteErr(undefined);
          try {
            await organizationClient.deleteOrganization({ organizationId: orgId });
            await queryClient.invalidateQueries({ queryKey: queryKeys.organizations });
            setDeleteOpen(false);
            void navigate({ to: "/organizations" });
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
