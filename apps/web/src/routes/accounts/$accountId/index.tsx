import { useT } from "@cared/ui/i18n";
import { Badge, Empty, LinkButton } from "@cloudflare/kumo";
import { ArrowRightIcon, GearSixIcon, SquaresFourIcon } from "@phosphor-icons/react";
import { useQuery } from "@tanstack/react-query";
import { createFileRoute } from "@tanstack/react-router";
import { useEffect } from "react";
import { ConsoleShell } from "~/components/ConsoleShell.tsx";
import { accountClient, billingModeLabel, queryKeys } from "~/lib/clients.ts";
import { saveLastAccountCookie } from "~/lib/prefs.ts";

export const Route = createFileRoute("/accounts/$accountId/")({
  component: AccountHomePage,
});

function AccountHomePage() {
  const t = useT();
  const { accountId } = Route.useParams();

  useEffect(() => {
    saveLastAccountCookie(accountId);
  }, [accountId]);

  const { data: acctRes } = useQuery({
    queryKey: queryKeys.account(accountId),
    queryFn: () => accountClient.getAccount({ accountId }),
  });

  const account = acctRes?.account;

  return (
    <ConsoleShell
      mode="dashboard"
      accountId={accountId}
      title={account?.name ?? t("console.accountHomeTitle")}
      description={
        account
          ? `${billingModeLabel(account.billingMode, t)}${account.organizationName ? ` · ${account.organizationName}` : ""}`
          : t("console.accountHomeDesc")
      }
      actions={
        <div className="flex items-center gap-2">
          {account && <Badge variant="outline">{account.plan}</Badge>}
          <LinkButton href={`/accounts/${accountId}/settings`} variant="secondary" size="sm">
            <GearSixIcon size={14} />
            {t("console.accountSettingsButton")}
            <ArrowRightIcon size={13} />
          </LinkButton>
        </div>
      }
    >
      <Empty
        icon={<SquaresFourIcon size={28} />}
        title={t("console.accountHomeEmptyTitle")}
        description={t("console.accountHomeEmptyDesc")}
      />
    </ConsoleShell>
  );
}
