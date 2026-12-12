import { AccountRole } from "@cared/proto/cared/account/v1/account_pb";
import { Badge, Banner, Button, Empty, Input, Select, Surface, Table } from "@cloudflare/kumo";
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

        <Surface className="rounded-xl px-5 py-4">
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
                className="w-full"
                required
              />
            </div>
            <div className="w-44">
              <label className="mb-1 block text-xs font-medium text-kumo-subtle" htmlFor="m-role">
                Role
              </label>
              <Select
                id="m-role"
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
            <Button type="submit" variant="primary" loading={submitting}>
              <PlusIcon size={14} />
              Invite
            </Button>
          </form>
        </Surface>

        {isLoading ? (
          <Surface className="rounded-xl px-5 py-4 text-base text-kumo-subtle">Loading members…</Surface>
        ) : members.length === 0 ? (
          <Empty
            icon={<UsersIcon size={28} />}
            title="No direct members"
            description="Invite a member above, or manage access through organization roles."
          />
        ) : (
          <Surface className="overflow-hidden rounded-xl">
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
                        <div className="w-40">
                          <Select
                            aria-label={`Role for ${m.email}`}
                            value={String(m.role)}
                            onValueChange={async (v) => {
                              if (!v) return;
                              setErr(null);
                              try {
                                await accountClient.updateAccountMember({
                                  accountId,
                                  memberId: m.id,
                                  role: Number(v) as AccountRole,
                                });
                                await queryClient.invalidateQueries({
                                  queryKey: queryKeys.accountMembers(accountId),
                                });
                              } catch (err) {
                                setErr(errorMessage(err));
                              }
                            }}
                            items={ACCOUNT_ROLE_OPTIONS.map((opt) => ({
                              label: opt.label,
                              value: String(opt.value),
                            }))}
                            className="w-full"
                          >
                            {ACCOUNT_ROLE_OPTIONS.map((opt) => (
                              <Select.Option key={opt.value} value={String(opt.value)}>
                                {opt.label}
                              </Select.Option>
                            ))}
                          </Select>
                        </div>
                      </Table.Cell>
                      <Table.Cell className="text-xs text-kumo-subtle">{formatTimestamp(m.createTime)}</Table.Cell>
                      <Table.Cell className="text-right">
                        <div className="flex justify-end">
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
                        </div>
                      </Table.Cell>
                    </Table.Row>
                  ))}
                </Table.Body>
              </Table>
            </div>
          </Surface>
        )}
      </div>
    </ConsoleShell>
  );
}
