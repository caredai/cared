import { AccountRole } from "@cared/proto/cared/account/v1/account_pb";
import { Badge, Banner, Button, Empty, Input, Surface, Table } from "@cloudflare/kumo";
import { PlusIcon, TrashIcon, UsersIcon } from "@phosphor-icons/react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { createFileRoute } from "@tanstack/react-router";
import { type FormEvent, useState } from "react";
import { ConsoleShell } from "~/components/ConsoleShell.tsx";
import { ACCOUNT_ROLE_OPTIONS, accountClient, errorMessage, formatTimestamp, queryKeys } from "~/lib/clients.ts";

export const Route = createFileRoute("/accounts/$accountId/members")({
  component: AccountMembersPage,
});

function AccountMembersPage() {
  const { accountId } = Route.useParams();
  const queryClient = useQueryClient();

  const { data: acctRes } = useQuery({
    queryKey: queryKeys.account(accountId),
    queryFn: () => accountClient.getAccount({ accountId }),
  });
  const { data: membersRes, isLoading } = useQuery({
    queryKey: queryKeys.accountMembers(accountId),
    queryFn: () => accountClient.listAccountMembers({ accountId }),
  });

  const [email, setEmail] = useState("");
  const [role, setRole] = useState<AccountRole>(AccountRole.MEMBER);
  const [err, setErr] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  const account = acctRes?.account;
  const members = membersRes?.members ?? [];

  const handleInvite = async (e: FormEvent) => {
    e.preventDefault();
    if (!email.trim()) return;
    setErr(null);
    setSubmitting(true);
    try {
      await accountClient.inviteAccountMember({ accountId, email: email.trim(), role });
      setEmail("");
      await queryClient.invalidateQueries({ queryKey: queryKeys.accountMembers(accountId) });
    } catch (e) {
      setErr(errorMessage(e));
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <ConsoleShell
      accountId={accountId}
      title={`${account?.name ?? "Account"} · Members`}
      description="Invite teammates or external collaborators directly to this account and assign predefined roles."
    >
      <div className="space-y-6">
        {err && <Banner variant="error">{err}</Banner>}

        {account?.organizationName && (
          <Banner>
            This account belongs to <strong className="font-medium">{account.organizationName}</strong>. Organization
            owners and admins automatically inherit management access here without direct memberships.
          </Banner>
        )}

        <Surface className="rounded-xl border border-kumo-hairline px-5 py-4">
          <div className="grid gap-1">
            <h2 className="text-base font-semibold">Invite member</h2>
            <p className="text-xs text-kumo-subtle">
              Members with the base <span className="font-mono text-[0.9em]">Member</span> role have no default write
              access until granted resource-level roles.
            </p>
          </div>
          <form onSubmit={handleInvite} className="mt-4 flex flex-wrap items-end gap-3">
            <div className="min-w-60 flex-1">
              <label className="mb-1 block text-xs font-medium text-kumo-subtle" htmlFor="m-email">
                Email address
              </label>
              <Input
                id="m-email"
                type="email"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="colleague@company.com"
                required
              />
            </div>
            <div className="w-44">
              <label className="mb-1 block text-xs font-medium text-kumo-subtle" htmlFor="m-role">
                Role
              </label>
              <select
                id="m-role"
                value={role}
                onChange={(e) => setRole(Number(e.target.value) as AccountRole)}
                className="h-9 w-full rounded-md border border-kumo-line bg-kumo-base px-2.5 text-base focus-visible:outline-2 focus-visible:outline-kumo-focus"
              >
                {ACCOUNT_ROLE_OPTIONS.map((opt) => (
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

        <Surface className="overflow-hidden rounded-xl border border-kumo-hairline">
          {isLoading ? (
            <div className="px-5 py-4 text-base text-kumo-subtle">Loading members…</div>
          ) : members.length === 0 ? (
            <div className="p-8">
              <Empty
                icon={<UsersIcon size={28} />}
                title="No direct members"
                description="Invite a member above, or manage access through organization roles."
              />
            </div>
          ) : (
            <div className="overflow-x-auto">
              <Table>
                <Table.Header>
                  <Table.Row>
                    <Table.Head>Member</Table.Head>
                    <Table.Head>Status</Table.Head>
                    <Table.Head>Role</Table.Head>
                    <Table.Head>Added</Table.Head>
                    <Table.Head className="text-right">Action</Table.Head>
                  </Table.Row>
                </Table.Header>
                <Table.Body>
                  {members.map((m) => (
                    <Table.Row key={m.id}>
                      <Table.Cell>
                        <div className="font-medium">{m.name || m.email}</div>
                        {m.name && <div className="text-xs text-kumo-subtle">{m.email}</div>}
                      </Table.Cell>
                      <Table.Cell>
                        <Badge variant={m.status === "active" ? "secondary" : "outline"}>{m.status}</Badge>
                      </Table.Cell>
                      <Table.Cell>
                        <select
                          aria-label={`Role for ${m.email}`}
                          value={m.role}
                          onChange={async (e) => {
                            setErr(null);
                            try {
                              await accountClient.updateAccountMember({
                                accountId,
                                memberId: m.id,
                                role: Number(e.target.value) as AccountRole,
                              });
                              await queryClient.invalidateQueries({
                                queryKey: queryKeys.accountMembers(accountId),
                              });
                            } catch (err) {
                              setErr(errorMessage(err));
                            }
                          }}
                          className="h-8 rounded-md border border-kumo-line bg-kumo-base px-2 text-xs focus-visible:outline-2 focus-visible:outline-kumo-focus"
                        >
                          {ACCOUNT_ROLE_OPTIONS.map((opt) => (
                            <option key={opt.value} value={opt.value}>
                              {opt.label}
                            </option>
                          ))}
                        </select>
                      </Table.Cell>
                      <Table.Cell className="text-xs text-kumo-subtle">{formatTimestamp(m.createTime)}</Table.Cell>
                      <Table.Cell className="text-right">
                        <Button
                          variant="ghost"
                          size="sm"
                          onClick={async () => {
                            setErr(null);
                            try {
                              await accountClient.removeAccountMember({
                                accountId,
                                memberId: m.id,
                              });
                              await queryClient.invalidateQueries({
                                queryKey: queryKeys.accountMembers(accountId),
                              });
                            } catch (err) {
                              setErr(errorMessage(err));
                            }
                          }}
                        >
                          <TrashIcon size={14} />
                          Remove
                        </Button>
                      </Table.Cell>
                    </Table.Row>
                  ))}
                </Table.Body>
              </Table>
            </div>
          )}
        </Surface>
      </div>
    </ConsoleShell>
  );
}
