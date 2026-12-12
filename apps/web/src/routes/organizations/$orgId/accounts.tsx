import { Badge, Banner, Button, Empty, Input, LinkButton, Select, Surface, Table } from "@cloudflare/kumo";
import { BuildingsIcon, LinkBreakIcon, LinkIcon, PlusIcon } from "@phosphor-icons/react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { createFileRoute, Link } from "@tanstack/react-router";
import { type FormEvent, useState } from "react";
import { ConsoleShell } from "~/components/ConsoleShell.tsx";
import { accountClient, errorMessage, organizationClient, queryKeys, useAccounts } from "~/lib/clients.ts";

export const Route = createFileRoute("/organizations/$orgId/accounts")({
  component: OrganizationAccountsPage,
});

function OrganizationAccountsPage() {
  const { orgId } = Route.useParams();
  const queryClient = useQueryClient();

  const { data: orgRes } = useQuery({
    queryKey: queryKeys.organization(orgId),
    queryFn: () => organizationClient.getOrganization({ organizationId: orgId }),
  });
  const { data: childRes, isLoading } = useQuery({
    queryKey: queryKeys.organizationAccounts(orgId),
    queryFn: () => organizationClient.listOrganizationAccounts({ organizationId: orgId }),
  });
  const { data: allAcctsRes } = useAccounts(true);

  const org = orgRes?.organization;
  const childAccounts = childRes?.accounts ?? [];
  const standaloneAccounts = (allAcctsRes?.accounts ?? []).filter((a) => !a.organizationId);

  const [newName, setNewName] = useState("");
  const [newTags, setNewTags] = useState("");
  const [linkId, setLinkId] = useState("");
  const [err, setErr] = useState<string | null>(null);
  const [creating, setCreating] = useState(false);

  const invalidate = async () => {
    await queryClient.invalidateQueries({ queryKey: queryKeys.organizationAccounts(orgId) });
    await queryClient.invalidateQueries({ queryKey: queryKeys.organization(orgId) });
    await queryClient.invalidateQueries({ queryKey: queryKeys.organizations });
    await queryClient.invalidateQueries({ queryKey: queryKeys.accounts });
  };

  const handleCreateChild = async (e: FormEvent) => {
    e.preventDefault();
    if (!newName.trim()) return;
    setErr(null);
    setCreating(true);
    try {
      const tags: Record<string, string> = {};
      for (const pair of newTags.split(",")) {
        const [k, v] = pair.split("=").map((s) => s.trim());
        if (k && v) tags[k] = v;
      }
      await accountClient.createAccount({
        name: newName.trim(),
        organizationId: orgId,
        tags,
      });
      setNewName("");
      setNewTags("");
      await invalidate();
    } catch (e) {
      setErr(errorMessage(e));
    } finally {
      setCreating(false);
    }
  };

  return (
    <ConsoleShell
      organizationId={orgId}
      title={`${org?.name ?? "Organization"} · Accounts`}
      description="Create child accounts or link existing standalone accounts. Billing rolls up to this organization's consolidated invoice."
    >
      <div className="space-y-6">
        {err && <Banner variant="error">{err}</Banner>}

        <div className="grid gap-4 lg:grid-cols-2">
          <Surface className="rounded-xl px-5 py-4">
            <h2 className="text-base font-semibold">Create child account</h2>
            <form onSubmit={handleCreateChild} className="mt-3 space-y-3">
              <Input
                aria-label="Child account name"
                value={newName}
                onChange={(e) => setNewName(e.target.value)}
                placeholder="e.g. Acme EU Production"
                className="w-full"
                required
              />
              <Input
                aria-label="Child account tags"
                value={newTags}
                onChange={(e) => setNewTags(e.target.value)}
                placeholder="Tags: env=prod, region=eu"
                className="w-full"
              />
              <Button type="submit" variant="primary" size="sm" loading={creating}>
                <PlusIcon size={14} />
                Create child account
              </Button>
            </form>
          </Surface>

          <Surface className="rounded-xl px-5 py-4">
            <div className="grid gap-1">
              <h2 className="text-base font-semibold">Link existing standalone account</h2>
              <p className="text-xs text-kumo-subtle">
                Linking keeps the account&apos;s ID and API paths intact while rolling billing and governance into this
                organization.
              </p>
            </div>
            <div className="mt-3 flex items-center gap-2">
              <div className="min-w-0 flex-1">
                <Select
                  aria-label="Standalone account to link"
                  placeholder="Select standalone account…"
                  value={linkId || null}
                  onValueChange={(v) => setLinkId(v ?? "")}
                  items={standaloneAccounts.map((a) => ({ label: a.name, value: a.id }))}
                  className="w-full"
                >
                  {standaloneAccounts.map((a) => (
                    <Select.Option key={a.id} value={a.id}>
                      {a.name}
                    </Select.Option>
                  ))}
                </Select>
              </div>
              <Button
                variant="secondary"
                disabled={!linkId}
                onClick={async () => {
                  setErr(null);
                  try {
                    await organizationClient.linkAccount({
                      organizationId: orgId,
                      accountId: linkId,
                    });
                    setLinkId("");
                    await invalidate();
                  } catch (e) {
                    setErr(errorMessage(e));
                  }
                }}
              >
                <LinkIcon size={14} />
                Link
              </Button>
            </div>
          </Surface>
        </div>

        {isLoading ? (
          <Surface className="rounded-xl px-5 py-4 text-base text-kumo-subtle">Loading child accounts…</Surface>
        ) : childAccounts.length === 0 ? (
          <Empty
            icon={<BuildingsIcon size={28} />}
            title="No child accounts yet"
            description="Create a child account or link an existing standalone account above."
          />
        ) : (
          <Surface className="overflow-hidden rounded-xl">
            <div className="overflow-x-auto">
              <Table>
                <Table.Header>
                  <Table.Row>
                    <Table.Head>Account</Table.Head>
                    <Table.Head>Tags</Table.Head>
                    <Table.Head>Plan</Table.Head>
                    <Table.Head className="text-right">Actions</Table.Head>
                  </Table.Row>
                </Table.Header>
                <Table.Body>
                  {childAccounts.map((a) => (
                    <Table.Row key={a.id}>
                      <Table.Cell>
                        <Link
                          to="/accounts/$accountId/members"
                          params={{ accountId: a.id }}
                          className="font-medium hover:underline"
                        >
                          {a.name}
                        </Link>
                        <div className="font-mono text-xs text-kumo-subtle">{a.id}</div>
                      </Table.Cell>
                      <Table.Cell>
                        <div className="flex flex-wrap gap-1">
                          {Object.entries(a.tags).length === 0 ? (
                            <span className="text-xs text-kumo-subtle">—</span>
                          ) : (
                            Object.entries(a.tags).map(([k, v]) => (
                              <Badge key={k} variant="outline">
                                {k}={v}
                              </Badge>
                            ))
                          )}
                        </div>
                      </Table.Cell>
                      <Table.Cell>
                        <Badge variant="secondary">{a.plan}</Badge>
                      </Table.Cell>
                      <Table.Cell className="text-right">
                        <div className="flex justify-end gap-2">
                          <LinkButton href={`/accounts/${a.id}/members`} variant="secondary" size="sm">
                            Open
                          </LinkButton>
                          <Button
                            variant="ghost"
                            size="sm"
                            onClick={async () => {
                              setErr(null);
                              try {
                                await organizationClient.unlinkAccount({
                                  organizationId: orgId,
                                  accountId: a.id,
                                });
                                await invalidate();
                              } catch (e) {
                                setErr(errorMessage(e));
                              }
                            }}
                          >
                            <LinkBreakIcon size={14} />
                            Unlink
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
