import { Badge, Banner, Empty, Surface } from "@cloudflare/kumo";
import { ClipboardTextIcon } from "@phosphor-icons/react";
import { useQuery } from "@tanstack/react-query";
import { createFileRoute } from "@tanstack/react-router";
import { ConsoleShell } from "~/components/ConsoleShell.tsx";
import { errorMessage, formatTimestamp, organizationClient, queryKeys } from "~/lib/clients.ts";

export const Route = createFileRoute("/organizations/$orgId/audit-log")({
  component: OrganizationAuditLogPage,
});

function OrganizationAuditLogPage() {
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
      title={`${orgRes?.organization?.name ?? "Organization"} · Aggregated Audit Log`}
      description="Unified audit stream across this organization and all of its child accounts."
    >
      {error && <Banner variant="error">{errorMessage(error)}</Banner>}

      <Surface className="overflow-hidden rounded-xl border border-kumo-line">
        {isLoading ? (
          <div className="p-6 text-sm text-kumo-subtle">Loading audit log…</div>
        ) : entries.length === 0 ? (
          <div className="p-8">
            <Empty
              icon={<ClipboardTextIcon size={28} />}
              title="No audit events yet"
              description="Organization and child-account mutations will appear here."
            />
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead className="border-b border-kumo-line bg-kumo-elevated/60 text-xs uppercase text-kumo-subtle">
                <tr>
                  <th className="px-4 py-3 font-medium">Time</th>
                  <th className="px-4 py-3 font-medium">Actor</th>
                  <th className="px-4 py-3 font-medium">Action</th>
                  <th className="px-4 py-3 font-medium">Target</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-kumo-line">
                {entries.map((entry) => (
                  <tr key={entry.id} className="hover:bg-kumo-tint/40">
                    <td className="whitespace-nowrap px-4 py-3 text-xs text-kumo-subtle">
                      {formatTimestamp(entry.createTime)}
                    </td>
                    <td className="px-4 py-3 font-mono text-xs">{entry.actor}</td>
                    <td className="px-4 py-3">
                      <Badge variant="outline">{entry.action}</Badge>
                    </td>
                    <td className="px-4 py-3 text-sm">{entry.target}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </Surface>
    </ConsoleShell>
  );
}
