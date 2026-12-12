import { useT } from "@cared/ui/i18n";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { createFileRoute } from "@tanstack/react-router";
import { ConsoleShell } from "~/components/ConsoleShell.tsx";
import { TokenManager } from "~/components/TokenManager.tsx";
import { organizationClient, queryKeys } from "~/lib/clients.ts";

export const Route = createFileRoute("/organizations/$orgId/tokens")({
  component: OrganizationTokensPage,
});

function OrganizationTokensPage() {
  const t = useT();
  const { orgId } = Route.useParams();
  const queryClient = useQueryClient();

  const { data: orgRes } = useQuery({
    queryKey: queryKeys.organization(orgId),
    queryFn: () => organizationClient.getOrganization({ organizationId: orgId }),
  });
  const { data: tokensRes, isLoading } = useQuery({
    queryKey: queryKeys.organizationTokens(orgId),
    queryFn: () => organizationClient.listOrganizationTokens({ organizationId: orgId }),
  });

  return (
    <ConsoleShell
      organizationId={orgId}
      title={t("console.orgTokensTitle", { name: orgRes?.organization?.name ?? t("nav.orgBadge") })}
      description={t("console.orgTokensDescription")}
    >
      <TokenManager
        heading={t("console.createOrgTokenHeading")}
        subtitle={t("console.createOrgTokenSubtitle")}
        defaultResourceScope={`organization:${orgId}`}
        tokens={tokensRes?.tokens ?? []}
        isLoading={isLoading}
        onCreate={async (input) => {
          const res = await organizationClient.createOrganizationToken({
            organizationId: orgId,
            ...input,
          });
          await queryClient.invalidateQueries({ queryKey: queryKeys.organizationTokens(orgId) });
          return { secret: res.secret };
        }}
        onRevoke={async (tokenId) => {
          await organizationClient.revokeOrganizationToken({ organizationId: orgId, tokenId });
          await queryClient.invalidateQueries({ queryKey: queryKeys.organizationTokens(orgId) });
        }}
      />
    </ConsoleShell>
  );
}
