import { Badge, Banner, Button, Empty, Input, Surface } from "@cloudflare/kumo";
import { ArrowRightIcon, BuildingsIcon, PlusIcon } from "@phosphor-icons/react";
import { useQueryClient } from "@tanstack/react-query";
import { createFileRoute, Link } from "@tanstack/react-router";
import { type FormEvent, useState } from "react";
import { ConsoleShell } from "~/components/ConsoleShell.tsx";
import { errorMessage, organizationClient, orgRoleLabel, queryKeys, useOrganizations } from "~/lib/clients.ts";

export const Route = createFileRoute("/organizations/")({
  component: OrganizationsIndexPage,
});

function OrganizationsIndexPage() {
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
    <ConsoleShell
      title="Organizations"
      description="Optional flat governance and consolidated-billing layer above accounts."
    >
      <div className="space-y-6">
        {err && <Banner variant="error">{err}</Banner>}

        <Surface className="rounded-xl px-5 py-4">
          <div className="grid gap-1">
            <h2 className="text-base font-semibold">Create an organization</h2>
            <p className="text-xs text-kumo-subtle">
              Group multiple accounts under one enterprise invoice, shared user groups, centralized security guardrails,
              and aggregated audit logs.
            </p>
          </div>
          <form onSubmit={handleCreate} className="mt-4 flex flex-wrap items-end gap-3">
            <div className="min-w-56 flex-1">
              <label className="mb-1 block text-xs font-medium text-kumo-subtle" htmlFor="org-name">
                Organization name
              </label>
              <Input
                id="org-name"
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder="e.g. Acme Corp"
                className="w-full"
                required
              />
            </div>
            <div className="min-w-52 flex-1">
              <label className="mb-1 block text-xs font-medium text-kumo-subtle" htmlFor="org-dom">
                Verified domain (optional)
              </label>
              <Input
                id="org-dom"
                value={verifiedDomain}
                onChange={(e) => setVerifiedDomain(e.target.value)}
                placeholder="acme.dev"
                className="w-full"
              />
            </div>
            <Button type="submit" variant="primary" size="sm" loading={creating}>
              <PlusIcon size={14} />
              Create organization
            </Button>
          </form>
        </Surface>

        {isLoading ? (
          <div className="text-base text-kumo-subtle">Loading organizations…</div>
        ) : organizations.length === 0 ? (
          <Surface className="rounded-xl p-8">
            <Empty
              icon={<BuildingsIcon size={28} />}
              title="No organizations"
              description="Organizations are optional. Create one when you want to govern multiple accounts together."
            />
          </Surface>
        ) : (
          <div className="grid gap-4 md:grid-cols-2">
            {organizations.map((org) => (
              <Surface
                key={org.id}
                className="flex flex-col justify-between rounded-xl border border-kumo-hairline px-5 py-4"
              >
                <div>
                  <div className="flex items-start justify-between gap-2">
                    <div className="flex items-center gap-2">
                      <BuildingsIcon size={18} className="text-kumo-brand" />
                      <h3 className="text-lg font-semibold">{org.name}</h3>
                    </div>
                    <div className="flex gap-1.5">
                      <Badge variant="outline">{org.plan}</Badge>
                      <Badge variant="secondary">{orgRoleLabel(org.callerRole)}</Badge>
                    </div>
                  </div>
                  <div className="mt-2 flex flex-wrap gap-3 text-xs text-kumo-subtle">
                    <span>
                      {org.accountCount} child account{org.accountCount === 1 ? "" : "s"}
                    </span>
                    {org.verifiedDomain && <span>Domain: {org.verifiedDomain}</span>}
                    {org.enforceTwoFactor && <span>2FA floor enforced</span>}
                  </div>
                </div>
                <div className="mt-4 border-t border-kumo-hairline pt-3">
                  <Link to="/organizations/$orgId/accounts" params={{ orgId: org.id }}>
                    <Button variant="secondary" size="sm">
                      Manage organization
                      <ArrowRightIcon size={13} />
                    </Button>
                  </Link>
                </div>
              </Surface>
            ))}
          </div>
        )}
      </div>
    </ConsoleShell>
  );
}
