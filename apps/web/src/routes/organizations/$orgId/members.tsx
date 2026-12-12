import { OrganizationRole } from "@cared/proto/cared/organization/v1/organization_pb";
import { useI18n, useT } from "@cared/ui/i18n";
import { Badge, Banner, Button, Input, Select, Surface, Table } from "@cloudflare/kumo";
import { PlusIcon, TrashIcon } from "@phosphor-icons/react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { createFileRoute } from "@tanstack/react-router";
import { type FormEvent, useState } from "react";
import { ConsoleShell } from "~/components/ConsoleShell.tsx";
import {
  errorMessage,
  formatTimestamp,
  ORG_ROLE_OPTIONS,
  organizationClient,
  orgRoleLabel,
  queryKeys,
} from "~/lib/clients.ts";

export const Route = createFileRoute("/organizations/$orgId/members")({
  component: OrganizationMembersPage,
});

function OrganizationMembersPage() {
  const t = useT();
  const { locale } = useI18n();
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
      title={t("console.orgMembersTitle", { name: orgRes?.organization?.name ?? t("nav.orgBadge") })}
      description={t("console.orgMembersDescription")}
    >
      <div className="space-y-6">
        {err && <Banner variant="error">{err}</Banner>}

        <Surface className="rounded-xl px-5 py-4">
          <h2 className="text-base font-semibold">{t("console.inviteOrgMemberTitle")}</h2>
          <form onSubmit={handleInvite} className="mt-4 flex flex-wrap items-end gap-3">
            <div className="min-w-60 flex-1">
              <label className="mb-1 block text-xs font-medium text-kumo-subtle" htmlFor="om-email">
                {t("console.emailAddressLabel")}
              </label>
              <Input
                id="om-email"
                type="email"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder={t("console.orgMemberEmailPlaceholder")}
                className="w-full"
                required
              />
            </div>
            <div className="w-44">
              <label className="mb-1 block text-xs font-medium text-kumo-subtle" htmlFor="om-role">
                {t("console.roleLabel")}
              </label>
              <Select
                id="om-role"
                value={String(role)}
                onValueChange={(v) => {
                  if (v) setRole(Number(v) as OrganizationRole);
                }}
                items={ORG_ROLE_OPTIONS.map((opt) => ({
                  label: orgRoleLabel(opt.value, t),
                  value: String(opt.value),
                }))}
                className="w-full"
              >
                {ORG_ROLE_OPTIONS.map((opt) => (
                  <Select.Option key={opt.value} value={String(opt.value)}>
                    {orgRoleLabel(opt.value, t)}
                  </Select.Option>
                ))}
              </Select>
            </div>
            <Button type="submit" variant="primary" loading={submitting}>
              <PlusIcon size={14} />
              {t("common.invite")}
            </Button>
          </form>
        </Surface>

        <Surface className="overflow-hidden rounded-xl">
          {isLoading ? (
            <div className="px-5 py-4 text-base text-kumo-subtle">{t("console.loadingMembers")}</div>
          ) : (
            <div className="overflow-x-auto">
              <Table>
                <Table.Header>
                  <Table.Row>
                    <Table.Head>{t("console.colMember")}</Table.Head>
                    <Table.Head>{t("console.colStatus")}</Table.Head>
                    <Table.Head>{t("console.colOrgRole")}</Table.Head>
                    <Table.Head>{t("console.colAdded")}</Table.Head>
                    <Table.Head className="text-right">{t("console.colAction")}</Table.Head>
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
                        <div className="w-44">
                          <Select
                            aria-label={`${t("console.colOrgRole")}: ${m.email}`}
                            value={String(m.role)}
                            onValueChange={async (v) => {
                              if (!v) return;
                              setErr(null);
                              try {
                                await organizationClient.updateOrganizationMember({
                                  organizationId: orgId,
                                  memberId: m.id,
                                  role: Number(v) as OrganizationRole,
                                });
                                await queryClient.invalidateQueries({
                                  queryKey: queryKeys.organizationMembers(orgId),
                                });
                              } catch (err) {
                                setErr(errorMessage(err));
                              }
                            }}
                            items={ORG_ROLE_OPTIONS.map((opt) => ({
                              label: orgRoleLabel(opt.value, t),
                              value: String(opt.value),
                            }))}
                            className="w-full"
                          >
                            {ORG_ROLE_OPTIONS.map((opt) => (
                              <Select.Option key={opt.value} value={String(opt.value)}>
                                {orgRoleLabel(opt.value, t)}
                              </Select.Option>
                            ))}
                          </Select>
                        </div>
                      </Table.Cell>
                      <Table.Cell className="text-xs text-kumo-subtle">
                        {formatTimestamp(m.createTime, locale)}
                      </Table.Cell>
                      <Table.Cell className="text-right">
                        <div className="flex justify-end">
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
                            {t("common.remove")}
                          </Button>
                        </div>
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
