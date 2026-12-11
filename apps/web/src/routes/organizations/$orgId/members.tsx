import { OrganizationRole } from "@cared/proto/cared/organization/v1/organization_pb";
import { Badge, Banner, Button, Input, Surface } from "@cloudflare/kumo";
import { PlusIcon, TrashIcon } from "@phosphor-icons/react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { createFileRoute } from "@tanstack/react-router";
import { type FormEvent, useState } from "react";
import { ConsoleShell } from "~/components/ConsoleShell.tsx";
import { errorMessage, formatTimestamp, ORG_ROLE_OPTIONS, organizationClient, queryKeys } from "~/lib/clients.ts";

export const Route = createFileRoute("/organizations/$orgId/members")({
  component: OrganizationMembersPage,
});

function OrganizationMembersPage() {
  const { orgId } = Route.useParams();
  const queryClient = useQueryClient();

  const { data: orgRes } = useQuery({
    queryKey: queryKeys.organization(orgId),
    queryFn: () => organizationClient.getOrganization({ organizationId: orgId }),
  });
  const { data: membersRes, isLoading } = useQuery({
    queryKey: queryKeys.organizationMembers(orgId),
    queryFn: () => organizationClient.listOrganizationMembers({ organizationId: orgId }),
  });

  const [email, setEmail] = useState("");
  const [role, setRole] = useState<OrganizationRole>(OrganizationRole.MEMBER);
  const [err, setErr] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  const members = membersRes?.members ?? [];

  const handleInvite = async (e: FormEvent) => {
    e.preventDefault();
    if (!email.trim()) return;
    setErr(null);
    setSubmitting(true);
    try {
      await organizationClient.inviteOrganizationMember({
        organizationId: orgId,
        email: email.trim(),
        role,
      });
      setEmail("");
      await queryClient.invalidateQueries({ queryKey: queryKeys.organizationMembers(orgId) });
    } catch (e) {
      setErr(errorMessage(e));
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <ConsoleShell
      organizationId={orgId}
      title={`${orgRes?.organization?.name ?? "Organization"} · Members`}
      description="Org Owners and Admins inherit management across all child accounts. Org Members receive access only via groups or direct account grants."
    >
      <div className="space-y-6">
        {err && <Banner variant="error">{err}</Banner>}

        <Surface className="rounded-xl border border-kumo-line p-5">
          <h2 className="text-sm font-semibold">Invite organization member</h2>
          <form onSubmit={handleInvite} className="mt-4 flex flex-wrap items-end gap-3">
            <div className="min-w-60 flex-1">
              <label className="mb-1 block text-xs font-medium text-kumo-subtle" htmlFor="om-email">
                Email address
              </label>
              <Input
                id="om-email"
                type="email"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="security@acme.dev"
                required
              />
            </div>
            <div className="w-44">
              <label className="mb-1 block text-xs font-medium text-kumo-subtle" htmlFor="om-role">
                Role
              </label>
              <select
                id="om-role"
                value={role}
                onChange={(e) => setRole(Number(e.target.value) as OrganizationRole)}
                className="h-9 w-full rounded-md border border-kumo-line bg-kumo-base px-2.5 text-sm"
              >
                {ORG_ROLE_OPTIONS.map((opt) => (
                  <option key={opt.value} value={opt.value}>
                    {opt.label}
                  </option>
                ))}
              </select>
            </div>
            <Button type="submit" variant="primary" size="sm" loading={submitting}>
              <PlusIcon size={14} />
              Invite
            </Button>
          </form>
        </Surface>

        <Surface className="overflow-hidden rounded-xl border border-kumo-line">
          {isLoading ? (
            <div className="p-6 text-sm text-kumo-subtle">Loading members…</div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left text-sm">
                <thead className="border-b border-kumo-line bg-kumo-elevated/60 text-xs uppercase text-kumo-subtle">
                  <tr>
                    <th className="px-4 py-3 font-medium">Member</th>
                    <th className="px-4 py-3 font-medium">Status</th>
                    <th className="px-4 py-3 font-medium">Organization Role</th>
                    <th className="px-4 py-3 font-medium">Added</th>
                    <th className="px-4 py-3 text-right font-medium">Action</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-kumo-line">
                  {members.map((m) => (
                    <tr key={m.id} className="hover:bg-kumo-tint/40">
                      <td className="px-4 py-3">
                        <div className="font-medium">{m.name || m.email}</div>
                        {m.name && <div className="text-xs text-kumo-subtle">{m.email}</div>}
                      </td>
                      <td className="px-4 py-3">
                        <Badge variant={m.status === "active" ? "secondary" : "outline"}>{m.status}</Badge>
                      </td>
                      <td className="px-4 py-3">
                        <select
                          aria-label={`Organization role for ${m.email}`}
                          value={m.role}
                          onChange={async (e) => {
                            setErr(null);
                            try {
                              await organizationClient.updateOrganizationMember({
                                organizationId: orgId,
                                memberId: m.id,
                                role: Number(e.target.value) as OrganizationRole,
                              });
                              await queryClient.invalidateQueries({
                                queryKey: queryKeys.organizationMembers(orgId),
                              });
                            } catch (err) {
                              setErr(errorMessage(err));
                            }
                          }}
                          className="h-8 rounded-md border border-kumo-line bg-kumo-base px-2 text-xs"
                        >
                          {ORG_ROLE_OPTIONS.map((opt) => (
                            <option key={opt.value} value={opt.value}>
                              {opt.label}
                            </option>
                          ))}
                        </select>
                      </td>
                      <td className="px-4 py-3 text-xs text-kumo-subtle">{formatTimestamp(m.createTime)}</td>
                      <td className="px-4 py-3 text-right">
                        <Button
                          variant="ghost"
                          size="sm"
                          onClick={async () => {
                            setErr(null);
                            try {
                              await organizationClient.removeOrganizationMember({
                                organizationId: orgId,
                                memberId: m.id,
                              });
                              await queryClient.invalidateQueries({
                                queryKey: queryKeys.organizationMembers(orgId),
                              });
                            } catch (err) {
                              setErr(errorMessage(err));
                            }
                          }}
                        >
                          <TrashIcon size={14} />
                          Remove
                        </Button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </Surface>
      </div>
    </ConsoleShell>
  );
}
