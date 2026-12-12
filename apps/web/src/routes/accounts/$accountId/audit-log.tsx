import { useI18n, useT } from "@cared/ui/i18n";
import { Badge, Banner, Empty, Surface, Table } from "@cloudflare/kumo";
import { ClipboardTextIcon } from "@phosphor-icons/react";
import { useQuery } from "@tanstack/react-query";
import { createFileRoute } from "@tanstack/react-router";
import { ConsoleShell } from "~/components/ConsoleShell.tsx";
import { accountClient, errorMessage, formatTimestamp, queryKeys } from "~/lib/clients.ts";

export const Route = createFileRoute("/accounts/$accountId/audit-log")({
  component: AccountAuditLogPage,
});

function AccountAuditLogPage() {
  const t = useT();
  const { locale } = useI18n();
  const { accountId } = Route.useParams();

  const { data: acctRes } = useQuery({
    queryKey: queryKeys.account(accountId),
    queryFn: () => accountClient.getAccount({ accountId }),
  });
  const { data, isLoading, error } = useQuery({
    queryKey: queryKeys.accountAuditLogs(accountId),
    queryFn: () => accountClient.listAccountAuditLogs({ accountId }),
  });

  const entries = data?.entries ?? [];

  return (
    <ConsoleShell
      accountId={accountId}
      title={t("console.acctAuditTitle", { name: acctRes?.account?.name ?? t("console.colAccount") })}
      description={t("console.acctAuditDescription")}
    >
      {error && <Banner variant="error">{errorMessage(error)}</Banner>}

      {isLoading ? (
        <Surface className="rounded-xl px-5 py-4 text-base text-kumo-subtle">{t("console.loadingAudit")}</Surface>
      ) : entries.length === 0 ? (
        <Empty
          icon={<ClipboardTextIcon size={28} />}
          title={t("console.noAuditTitle")}
          description={t("console.noAuditAcctDesc")}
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
