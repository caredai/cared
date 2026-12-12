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
      title={`${acctRes?.account?.name ?? "Account"} · Audit log`}
      description="Control-plane actions recorded for this account (members, groups, tokens, and settings)."
    >
      {error && <Banner variant="error">{errorMessage(error)}</Banner>}

      <Surface className="overflow-hidden rounded-xl border border-kumo-hairline">
        {isLoading ? (
          <div className="px-5 py-4 text-base text-kumo-subtle">Loading audit log…</div>
        ) : entries.length === 0 ? (
          <div className="p-8">
            <Empty
              icon={<ClipboardTextIcon size={28} />}
              title="No audit events yet"
              description="Mutations performed on this account will appear here."
            />
          </div>
        ) : (
          <div className="overflow-x-auto">
            <Table>
              <Table.Header>
                <Table.Row>
                  <Table.Head>Time</Table.Head>
                  <Table.Head>Actor</Table.Head>
                  <Table.Head>Action</Table.Head>
                  <Table.Head>Target</Table.Head>
                </Table.Row>
              </Table.Header>
              <Table.Body>
                {entries.map((entry) => (
                  <Table.Row key={entry.id}>
                    <Table.Cell className="whitespace-nowrap text-xs text-kumo-subtle">
                      {formatTimestamp(entry.createTime)}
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
        )}
      </Surface>
    </ConsoleShell>
  );
}
