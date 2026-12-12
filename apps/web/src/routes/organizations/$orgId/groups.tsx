import { AccountRole } from "@cared/proto/cared/account/v1/account_pb";
import { Badge, Banner, Button, Empty, Input, Select, Surface } from "@cloudflare/kumo";
import { PlusIcon, TrashIcon, UsersThreeIcon } from "@phosphor-icons/react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { createFileRoute } from "@tanstack/react-router";
import { type FormEvent, useState } from "react";
import { ConsoleShell } from "~/components/ConsoleShell.tsx";
import { ACCOUNT_ROLE_OPTIONS, accountRoleLabel, errorMessage, organizationClient, queryKeys } from "~/lib/clients.ts";

export const Route = createFileRoute("/organizations/$orgId/groups")({
  component: OrganizationGroupsPage,
});

function OrganizationGroupsPage() {
  const { orgId } = Route.useParams();
  const queryClient = useQueryClient();

  const { data: orgRes } = useQuery({
    queryKey: queryKeys.organization(orgId),
    queryFn: () => organizationClient.getOrganization({ organizationId: orgId }),
  });
  const { data: groupsRes, isLoading } = useQuery({
    queryKey: queryKeys.organizationGroups(orgId),
    queryFn: () => organizationClient.listOrganizationGroups({ organizationId: orgId }),
  });
  const { data: acctsRes } = useQuery({
    queryKey: queryKeys.organizationAccounts(orgId),
    queryFn: () => organizationClient.listOrganizationAccounts({ organizationId: orgId }),
  });

  const childAccounts = acctsRes?.accounts ?? [];
  const groups = groupsRes?.groups ?? [];

  const [name, setName] = useState("");
  const [description, setDescription] = useState("");
  const [emailsText, setEmailsText] = useState("");
  const [selectedAccounts, setSelectedAccounts] = useState<string[]>([]);
  const [role, setRole] = useState<AccountRole>(AccountRole.ADMIN);
  const [err, setErr] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  const toggleAcct = (id: string) => {
    setSelectedAccounts((prev) => (prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]));
  };

  const handleCreate = async (e: FormEvent) => {
    e.preventDefault();
    if (!name.trim()) return;
    setErr(null);
    setSubmitting(true);
    try {
      const memberEmails = emailsText
        .split(/[,\n]/)
        .map((s) => s.trim())
        .filter(Boolean);
      await organizationClient.createOrganizationGroup({
        organizationId: orgId,
        name: name.trim(),
        description: description.trim(),
        memberEmails,
        grantedAccountIds: selectedAccounts,
        grantedAccountRole: role,
      });
      setName("");
      setDescription("");
      setEmailsText("");
      setSelectedAccounts([]);
      await queryClient.invalidateQueries({ queryKey: queryKeys.organizationGroups(orgId) });
    } catch (e) {
      setErr(errorMessage(e));
    } finally {
      setSubmitting(false);
    }
  };

  const acctNameById = new Map(childAccounts.map((a) => [a.id, a.name]));

  return (
    <ConsoleShell
      organizationId={orgId}
      title={`${orgRes?.organization?.name ?? "Organization"} · User groups`}
      description="Define reusable organization-level groups once and grant them roles across multiple child accounts."
    >
      <div className="space-y-6">
        {err && <Banner variant="error">{err}</Banner>}

        <Surface className="rounded-xl px-5 py-4">
          <h2 className="text-base font-semibold">Create organization group</h2>
          <form onSubmit={handleCreate} className="mt-4 space-y-4">
            <div className="grid gap-4 sm:grid-cols-3">
              <div>
                <label className="mb-1 block text-xs font-medium text-kumo-subtle" htmlFor="og-n">
                  Group name
                </label>
                <Input
                  id="og-n"
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  placeholder="Platform Engineers"
                  className="w-full"
                  required
                />
              </div>
              <div>
                <label className="mb-1 block text-xs font-medium text-kumo-subtle" htmlFor="og-r">
                  Role on selected accounts
                </label>
                <Select
                  id="og-r"
                  value={String(role)}
                  onValueChange={(v) => {
                    if (v) setRole(Number(v) as AccountRole);
                  }}
                  items={ACCOUNT_ROLE_OPTIONS.map((opt) => ({ label: opt.label, value: String(opt.value) }))}
                  className="w-full"
                >
                  {ACCOUNT_ROLE_OPTIONS.map((opt) => (
                    <Select.Option key={opt.value} value={String(opt.value)}>
                      {opt.label}
                    </Select.Option>
                  ))}
                </Select>
              </div>
              <div>
                <label className="mb-1 block text-xs font-medium text-kumo-subtle" htmlFor="og-d">
                  Description
                </label>
                <Input
                  id="og-d"
                  value={description}
                  onChange={(e) => setDescription(e.target.value)}
                  placeholder="Optional description"
                  className="w-full"
                />
              </div>
            </div>

            <div>
              <label className="mb-1 block text-xs font-medium text-kumo-subtle" htmlFor="og-e">
                Member emails (comma-separated)
              </label>
              <Input
                id="og-e"
                value={emailsText}
                onChange={(e) => setEmailsText(e.target.value)}
                placeholder="sre@acme.dev, oncall@acme.dev"
                className="w-full"
              />
            </div>

            {childAccounts.length > 0 && (
              <div>
                <div className="mb-2 text-xs font-medium text-kumo-subtle">Grant access to child accounts</div>
                <div className="flex flex-wrap gap-2">
                  {childAccounts.map((a) => {
                    const active = selectedAccounts.includes(a.id);
                    return (
                      <button
                        key={a.id}
                        type="button"
                        aria-pressed={active}
                        onClick={() => toggleAcct(a.id)}
                        className={`rounded-md border px-2.5 py-1 text-xs focus-visible:outline-2 focus-visible:outline-kumo-focus ${
                          active
                            ? "border-kumo-brand bg-kumo-tint font-medium text-kumo-default"
                            : "border-kumo-line bg-kumo-base text-kumo-subtle hover:bg-kumo-tint"
                        }`}
                      >
                        {a.name}
                      </button>
                    );
                  })}
                </div>
              </div>
            )}

            <Button type="submit" variant="primary" size="sm" loading={submitting}>
              <PlusIcon size={14} />
              Create group
            </Button>
          </form>
        </Surface>

        {isLoading ? (
          <Surface className="rounded-xl px-5 py-4 text-base text-kumo-subtle">Loading groups…</Surface>
        ) : groups.length === 0 ? (
          <Empty
            icon={<UsersThreeIcon size={28} />}
            title="No organization groups"
            description="Create an organization group to grant consistent roles across child accounts."
          />
        ) : (
          <Surface className="overflow-hidden rounded-xl">
            <div className="divide-y divide-kumo-hairline">
              {groups.map((g) => (
                <div key={g.id} className="flex flex-col justify-between gap-3 px-5 py-4 sm:flex-row sm:items-center">
                  <div>
                    <div className="flex items-center gap-2">
                      <span className="font-medium">{g.name}</span>
                      <Badge variant="secondary">{accountRoleLabel(g.grantedAccountRole)}</Badge>
                    </div>
                    {g.description && <p className="mt-0.5 text-xs text-kumo-subtle">{g.description}</p>}
                    <div className="mt-2 flex flex-wrap gap-1.5 text-xs">
                      {g.grantedAccountIds.map((aid) => (
                        <Badge key={aid} variant="outline">
                          Account: {acctNameById.get(aid) ?? aid}
                        </Badge>
                      ))}
                      {g.memberEmails.map((em) => (
                        <Badge key={em} variant="outline">
                          {em}
                        </Badge>
                      ))}
                    </div>
                  </div>
                  <Button
                    variant="ghost"
                    size="sm"
                    onClick={async () => {
                      setErr(null);
                      try {
                        await organizationClient.deleteOrganizationGroup({
                          organizationId: orgId,
                          groupId: g.id,
                        });
                        await queryClient.invalidateQueries({
                          queryKey: queryKeys.organizationGroups(orgId),
                        });
                      } catch (e) {
                        setErr(errorMessage(e));
                      }
                    }}
                  >
                    <TrashIcon size={14} />
                    Delete
                  </Button>
                </div>
              ))}
            </div>
          </Surface>
        )}
      </div>
    </ConsoleShell>
  );
}
