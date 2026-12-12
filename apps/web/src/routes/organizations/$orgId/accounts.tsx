import { useT } from "@cared/ui/i18n";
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
  const t = useT();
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
      title={t("console.orgAccountsTitle", { name: org?.name ?? t("nav.orgBadge") })}
      description={t("console.orgAccountsDescription")}
    >
      <div className="space-y-6">
        {err && <Banner variant="error">{err}</Banner>}

        <div className="grid gap-4 lg:grid-cols-2">
          <Surface className="rounded-xl px-5 py-4">
            <h2 className="text-base font-semibold">{t("console.createChildAcctTitle")}</h2>
            <form onSubmit={handleCreateChild} className="mt-3 space-y-3">
              <Input
                aria-label={t("console.childAcctNameAria")}
                value={newName}
                onChange={(e) => setNewName(e.target.value)}
                placeholder={t("console.childAcctNamePlaceholder")}
                className="w-full"
                required
              />
              <Input
                aria-label={t("console.childAcctTagsAria")}
                value={newTags}
                onChange={(e) => setNewTags(e.target.value)}
                placeholder={t("console.childAcctTagsPlaceholder")}
                className="w-full"
              />
              <Button type="submit" variant="primary" size="sm" loading={creating}>
                <PlusIcon size={14} />
                {t("console.createChildAcctButton")}
              </Button>
            </form>
          </Surface>

          <Surface className="rounded-xl px-5 py-4">
            <div className="grid gap-1">
              <h2 className="text-base font-semibold">{t("console.linkStandaloneTitle")}</h2>
              <p className="text-xs text-kumo-subtle">{t("console.linkStandaloneDesc")}</p>
            </div>
            <div className="mt-3 flex items-center gap-2">
              <div className="min-w-0 flex-1">
                <Select
                  aria-label={t("console.selectStandaloneAria")}
                  placeholder={t("console.selectStandalonePlaceholder")}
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
                {t("common.link")}
              </Button>
            </div>
          </Surface>
        </div>

        {isLoading ? (
          <Surface className="rounded-xl px-5 py-4 text-base text-kumo-subtle">
            {t("console.loadingChildAccounts")}
          </Surface>
        ) : childAccounts.length === 0 ? (
          <Empty
            icon={<BuildingsIcon size={28} />}
            title={t("console.noChildAccountsTitle")}
            description={t("console.noChildAccountsDesc")}
          />
        ) : (
          <Surface className="overflow-hidden rounded-xl">
            <div className="overflow-x-auto">
              <Table>
                <Table.Header>
                  <Table.Row>
                    <Table.Head>{t("console.colAccount")}</Table.Head>
                    <Table.Head>{t("console.colTags")}</Table.Head>
                    <Table.Head>{t("console.colPlan")}</Table.Head>
                    <Table.Head className="text-right">{t("console.colActions")}</Table.Head>
                  </Table.Row>
                </Table.Header>
                <Table.Body>
                  {childAccounts.map((a) => (
                    <Table.Row key={a.id}>
                      <Table.Cell>
                        <Link
                          to="/accounts/$accountId/settings"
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
                            <span className="text-xs text-kumo-subtle">{t("common.none")}</span>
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
                          <LinkButton href={`/accounts/${a.id}/settings`} variant="secondary" size="sm">
                            {t("common.open")}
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
                            {t("common.unlink")}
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
