import { useT } from "@cared/ui/i18n";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { createFileRoute } from "@tanstack/react-router";
import { ConsoleShell } from "~/components/ConsoleShell.tsx";
import { TokenManager } from "~/components/TokenManager.tsx";
import { accountClient, queryKeys } from "~/lib/clients.ts";

export const Route = createFileRoute("/accounts/$accountId/tokens")({
  component: AccountTokensPage,
});

function AccountTokensPage() {
  const t = useT();
  const { accountId } = Route.useParams();
  const queryClient = useQueryClient();

  const { data: acctRes } = useQuery({
    queryKey: queryKeys.account(accountId),
    queryFn: () => accountClient.getAccount({ accountId }),
  });
  const { data: tokensRes, isLoading } = useQuery({
    queryKey: queryKeys.accountTokens(accountId),
    queryFn: () => accountClient.listAccountTokens({ accountId }),
  });

  return (
    <ConsoleShell
      accountId={accountId}
      title={t("console.acctTokensTitle", { name: acctRes?.account?.name ?? t("console.colAccount") })}
      description={t("console.acctTokensDescription")}
    >
      <TokenManager
        heading={t("console.createAcctTokenHeading")}
        subtitle={t("console.createAcctTokenSubtitle")}
        defaultResourceScope={`account:${accountId}`}
        tokens={tokensRes?.tokens ?? []}
        isLoading={isLoading}
        onCreate={async (input) => {
          const res = await accountClient.createAccountToken({ accountId, ...input });
          await queryClient.invalidateQueries({ queryKey: queryKeys.accountTokens(accountId) });
          return { secret: res.secret };
        }}
        onRevoke={async (tokenId) => {
          await accountClient.revokeAccountToken({ accountId, tokenId });
          await queryClient.invalidateQueries({ queryKey: queryKeys.accountTokens(accountId) });
        }}
      />
    </ConsoleShell>
  );
}
