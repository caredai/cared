import { AccountRole } from "@cared/proto/cared/account/v1/account_pb";
import { Badge, Banner, Button, Empty, Input, Select, Surface } from "@cloudflare/kumo";
import { PlusIcon, TrashIcon, UsersThreeIcon } from "@phosphor-icons/react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { createFileRoute } from "@tanstack/react-router";
import { type FormEvent, useState } from "react";
import { ConsoleShell } from "~/components/ConsoleShell.tsx";
import { ACCOUNT_ROLE_OPTIONS, accountClient, accountRoleLabel, errorMessage, queryKeys } from "~/lib/clients.ts";

export const Route = createFileRoute("/accounts/$accountId/groups")({
  component: AccountGroupsPage,
});

function AccountGroupsPage() {
  const { accountId } = Route.useParams();
  const queryClient = useQueryClient();

  const { data: acctRes } = useQuery({
    queryKey: queryKeys.account(accountId),
    queryFn: () => accountClient.getAccount({ accountId }),
  });
  const { data: groupsRes, isLoading } = useQuery({
    queryKey: queryKeys.accountGroups(accountId),
    queryFn: () => accountClient.listAccountGroups({ accountId }),
  });

  const [name, setName] = useState("");
  const [description, setDescription] = useState("");
  const [role, setRole] = useState<AccountRole>(AccountRole.AUDITOR);
  const [emailsText, setEmailsText] = useState("");
  const [err, setErr] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  const groups = groupsRes?.groups ?? [];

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
      await accountClient.createAccountGroup({
        accountId,
        name: name.trim(),
        description: description.trim(),
        role,
        memberEmails,
      });
      setName("");
      setDescription("");
      setEmailsText("");
      await queryClient.invalidateQueries({ queryKey: queryKeys.accountGroups(accountId) });
    } catch (e) {
      setErr(errorMessage(e));
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <ConsoleShell
      accountId={accountId}
      title={`${acctRes?.account?.name ?? "Account"} · User groups`}
      description="Account-level user groups assign roles to sets of users within this account."
    >
      <div className="space-y-6">
        {err && <Banner variant="error">{err}</Banner>}

        <Surface className="rounded-xl px-5 py-4">
          <h2 className="text-base font-semibold">Create account group</h2>
          <form onSubmit={handleCreate} className="mt-4 space-y-4">
            <div className="grid gap-4 sm:grid-cols-3">
              <div>
                <label className="mb-1 block text-xs font-medium text-kumo-subtle" htmlFor="g-name">
                  Group name
                </label>
                <Input
                  id="g-name"
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  placeholder="Billing Reviewers"
                  className="w-full"
                  required
                />
              </div>
              <div>
                <label className="mb-1 block text-xs font-medium text-kumo-subtle" htmlFor="g-role">
                  Granted role
                </label>
                <Select
                  id="g-role"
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
                <label className="mb-1 block text-xs font-medium text-kumo-subtle" htmlFor="g-desc">
                  Description
                </label>
                <Input
                  id="g-desc"
                  value={description}
                  onChange={(e) => setDescription(e.target.value)}
                  placeholder="Optional description"
                  className="w-full"
                />
              </div>
            </div>

            <div>
              <label className="mb-1 block text-xs font-medium text-kumo-subtle" htmlFor="g-emails">
                Member emails (comma-separated)
              </label>
              <Input
                id="g-emails"
                value={emailsText}
                onChange={(e) => setEmailsText(e.target.value)}
                placeholder="alice@company.com, bob@company.com"
                className="w-full"
              />
            </div>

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
            title="No account user groups"
            description="Group users together to assign roles consistently inside this account."
          />
        ) : (
          <Surface className="overflow-hidden rounded-xl">
            <div className="divide-y divide-kumo-hairline">
              {groups.map((g) => (
                <div key={g.id} className="flex flex-col justify-between gap-3 px-5 py-4 sm:flex-row sm:items-center">
                  <div>
                    <div className="flex items-center gap-2">
                      <span className="font-medium">{g.name}</span>
                      <Badge variant="secondary">{accountRoleLabel(g.role)}</Badge>
                    </div>
                    {g.description && <p className="mt-0.5 text-xs text-kumo-subtle">{g.description}</p>}
                    <div className="mt-2 flex flex-wrap gap-1">
                      {g.memberEmails.length === 0 ? (
                        <span className="text-xs text-kumo-subtle">No members</span>
                      ) : (
                        g.memberEmails.map((em) => (
                          <Badge key={em} variant="outline">
                            {em}
                          </Badge>
                        ))
                      )}
                    </div>
                  </div>
                  <Button
                    variant="ghost"
                    size="sm"
                    onClick={async () => {
                      setErr(null);
                      try {
                        await accountClient.deleteAccountGroup({ accountId, groupId: g.id });
                        await queryClient.invalidateQueries({
                          queryKey: queryKeys.accountGroups(accountId),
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
