import { useI18n, useT } from "@cared/ui/i18n";
import { Surface } from "@cloudflare/kumo";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { createFileRoute } from "@tanstack/react-router";
import { ConsoleShell } from "~/components/ConsoleShell.tsx";
import { TokenManager } from "~/components/TokenManager.tsx";
import { accountClient, formatTimestamp, queryKeys, useSession } from "~/lib/clients.ts";

export const Route = createFileRoute("/profile")({ component: ProfilePage });

function ProfilePage() {
  const t = useT();
  const { locale } = useI18n();
  const queryClient = useQueryClient();
  const { data: session } = useSession();
  const { data: tokensRes, isLoading } = useQuery({
    queryKey: queryKeys.userTokens,
    queryFn: () => accountClient.listUserTokens({}),
    enabled: Boolean(session?.authenticated),
  });

  return (
    <ConsoleShell title={t("console.profileTitle")} description={t("console.profileDescription")}>
      <div className="space-y-6">
        <Surface className="rounded-xl px-5 py-4">
          <h2 className="text-base font-semibold">{t("console.identityTitle")}</h2>
          <dl className="mt-3 grid gap-3 text-base sm:grid-cols-3">
            <div>
              <dt className="text-xs text-kumo-subtle">{t("console.colName")}</dt>
              <dd className="mt-0.5 font-medium">{session?.user?.name ?? t("common.none")}</dd>
            </div>
            <div>
              <dt className="text-xs text-kumo-subtle">{t("auth.emailLabel")}</dt>
              <dd className="mt-0.5 font-medium">{session?.user?.email ?? t("common.none")}</dd>
            </div>
            <div>
              <dt className="text-xs text-kumo-subtle">{t("console.colCreated")}</dt>
              <dd className="mt-0.5 text-kumo-subtle">{formatTimestamp(session?.user?.createTime, locale)}</dd>
            </div>
          </dl>
        </Surface>

        <TokenManager
          heading={t("console.createUserTokenHeading")}
          subtitle={t("console.createUserTokenSubtitle")}
          defaultResourceScope="all"
          tokens={tokensRes?.tokens ?? []}
          isLoading={isLoading}
          onCreate={async (input) => {
            const res = await accountClient.createUserToken(input);
            await queryClient.invalidateQueries({ queryKey: queryKeys.userTokens });
            return { secret: res.secret };
          }}
          onRevoke={async (tokenId) => {
            await accountClient.revokeUserToken({ tokenId });
            await queryClient.invalidateQueries({ queryKey: queryKeys.userTokens });
          }}
        />
      </div>
    </ConsoleShell>
  );
}
