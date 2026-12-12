import { useI18n, useT } from "@cared/ui/i18n";
import { Badge, Banner, Empty, Surface, Table } from "@cloudflare/kumo";
import { ClipboardTextIcon } from "@phosphor-icons/react";
import { useQuery } from "@tanstack/react-query";
import { createFileRoute } from "@tanstack/react-router";
import { ConsoleShell } from "~/components/ConsoleShell.tsx";
import { errorMessage, formatTimestamp, organizationClient, queryKeys } from "~/lib/clients.ts";

export const Route = createFileRoute("/organizations/$orgId/audit-log")({
  component: OrganizationAuditLogPage,
});

function OrganizationAuditLogPage() {
  const t = useT();
  const { locale } = useI18n();
  const { orgId } = Route.useParams();

  const { data: orgRes } = useQuery({
    queryKey: queryKeys.organization(orgId),
    queryFn: () => organizationClient.getOrganization({ organizationId: orgId }),
  });
  const { data, isLoading, error } = useQuery({
    queryKey: queryKeys.organizationAuditLogs(orgId),
    queryFn: () => organizationClient.listOrganizationAuditLogs({ organizationId: orgId }),
  });

  const entries = data?.entries ?? [];

  return (
    <ConsoleShell
      organizationId={orgId}
      title={t("console.orgAuditTitle", { name: orgRes?.organization?.name ?? t("nav.orgBadge") })}
      description={t("console.orgAuditDescription")}
    >
      {error && <Banner variant="error">{errorMessage(error)}</Banner>}

      {isLoading ? (
        <Surface className="rounded-xl px-5 py-4 text-base text-kumo-subtle">{t("console.loadingAudit")}</Surface>
      ) : entries.length === 0 ? (
        <Empty
          icon={<ClipboardTextIcon size={28} />}
          title={t("console.noAuditTitle")}
          description={t("console.noAuditOrgDesc")}
        />
      ) : (
        <Surface className="overflow-hidden rounded-xl">
          <div className="overflow-x-auto">
            <Table>
              <Table.Header>
                <Table.Row>
                  <Table.Head>{t("console.colTime")}</Table.Head>
                  <Table.Head>{t("console.colActor")}</Table.Head>
                  <Table.Head>{t("console.colAction")}</Table.Head>
                  <Table.Head>{t("console.colTarget")}</Table.Head>
                </Table.Row>
              </Table.Header>
              <Table.Body>
                {entries.map((entry) => (
                  <Table.Row key={entry.id}>
                    <Table.Cell className="whitespace-nowrap text-xs text-kumo-subtle">
                      {formatTimestamp(entry.createTime, locale)}
                    </Table.Cell>
                    <Table.Cell className="font-mono text-[0.9em]">{entry.actor}</Table.Cell>
                    <Table.Cell>
                      <Badge variant="outline">{entry.action}</Badge>
                    </Table.Cell>
                    <Table.Cell>{entry.target}</Table.Cell>
                  </Table.Row>
                ))}
              </Table.Body>
            </Table>
          </div>
        </Surface>
      )}
    </ConsoleShell>
  );
}
