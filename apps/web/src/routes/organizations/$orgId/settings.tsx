import { Badge, Banner, Button, Input, Surface, Switch } from "@cloudflare/kumo";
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
      setSavedMsg("Organization settings updated.");
    } catch (e) {
      setErr(errorMessage(e));
    } finally {
      setSaving(false);
    }
  };

  return (
    <ConsoleShell
      organizationId={orgId}
      title={`${org?.name ?? "Organization"} · Settings & Billing`}
      description="Organization-wide identity, security guardrails, and consolidated billing."
    >
      <div className="space-y-6">
        {err && <Banner variant="error">{err}</Banner>}
        {savedMsg && <Banner>{savedMsg}</Banner>}

        <Surface className="rounded-xl border border-kumo-line p-5">
          <h2 className="text-sm font-semibold">General & Security Guardrails</h2>
          <form onSubmit={handleSave} className="mt-4 space-y-4">
            <div className="grid gap-4 sm:grid-cols-2">
              <div>
                <label className="mb-1 block text-xs font-medium text-kumo-subtle" htmlFor="os-n">
                  Organization name
                </label>
                <Input id="os-n" value={name} onChange={(e) => setName(e.target.value)} required />
              </div>
              <div>
                <label className="mb-1 block text-xs font-medium text-kumo-subtle" htmlFor="os-d">
                  Verified domain (for SSO / SCIM)
                </label>
                <Input
                  id="os-d"
                  value={verifiedDomain}
                  onChange={(e) => setVerifiedDomain(e.target.value)}
                  placeholder="acme.dev"
                />
              </div>
            </div>

            <div className="flex items-center justify-between rounded-lg border border-kumo-line p-3.5">
              <div>
                <div className="text-sm font-medium">Enforce 2FA across all child accounts</div>
                <div className="text-xs text-kumo-subtle">
                  Sets a security floor that child accounts cannot disable.
                </div>
              </div>
              <Switch checked={enforce2FA} onCheckedChange={setEnforce2FA} />
            </div>

            <Button type="submit" variant="primary" size="sm" loading={saving}>
              Save changes
            </Button>
          </form>
        </Surface>

        <Surface className="rounded-xl border border-kumo-line p-5">
          <div className="flex items-center justify-between">
            <div>
              <h2 className="text-sm font-semibold">Consolidated Billing</h2>
              <p className="mt-1 text-xs text-kumo-subtle">
                This organization directly holds the billing profile and consolidated invoice for all{" "}
                {org?.accountCount ?? 0} linked child account(s) — with per-account usage breakdowns.
              </p>
            </div>
            {org && <Badge variant="secondary">{org.plan}</Badge>}
          </div>
        </Surface>

        <Surface className="rounded-xl border border-red-500/30 p-5">
          <div className="flex items-center justify-between gap-4">
            <div>
              <h2 className="text-sm font-semibold text-red-600 dark:text-red-400">Delete organization</h2>
              <p className="mt-1 text-xs text-kumo-subtle">
                All child accounts must be unlinked or deleted before removing this organization.
              </p>
            </div>
            <Button
              variant="destructive"
              size="sm"
              onClick={async () => {
                setErr(null);
                try {
                  await organizationClient.deleteOrganization({ organizationId: orgId });
                  await queryClient.invalidateQueries({ queryKey: queryKeys.organizations });
                  void navigate({ to: "/organizations" });
                } catch (e) {
                  setErr(errorMessage(e));
                }
              }}
            >
              <TrashIcon size={14} />
              Delete organization
            </Button>
          </div>
        </Surface>
      </div>
    </ConsoleShell>
  );
}
