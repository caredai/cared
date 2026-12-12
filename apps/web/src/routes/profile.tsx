import { Surface } from "@cloudflare/kumo";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { createFileRoute } from "@tanstack/react-router";
import { ConsoleShell } from "~/components/ConsoleShell.tsx";
import { TokenManager } from "~/components/TokenManager.tsx";
import { accountClient, formatTimestamp, queryKeys, useSession } from "~/lib/clients.ts";

export const Route = createFileRoute("/profile")({ component: ProfilePage });

function ProfilePage() {
  const queryClient = useQueryClient();
  const { data: session } = useSession();
  const { data: tokensRes, isLoading } = useQuery({
    queryKey: queryKeys.userTokens,
    queryFn: () => accountClient.listUserTokens({}),
    enabled: Boolean(session?.authenticated),
  });

  return (
    <ConsoleShell
      title="My profile & personal API tokens"
      description="Your login identity owns no resources directly and reaches accounts through memberships."
    >
      <div className="space-y-6">
        <Surface className="rounded-xl border border-kumo-hairline px-5 py-4">
          <h2 className="text-base font-semibold">Identity</h2>
          <dl className="mt-3 grid gap-3 text-base sm:grid-cols-3">
            <div>
              <dt className="text-xs text-kumo-subtle">Name</dt>
              <dd className="mt-0.5 font-medium">{session?.user?.name ?? "—"}</dd>
            </div>
            <div>
              <dt className="text-xs text-kumo-subtle">Email</dt>
              <dd className="mt-0.5 font-medium">{session?.user?.email ?? "—"}</dd>
            </div>
            <div>
              <dt className="text-xs text-kumo-subtle">Created</dt>
              <dd className="mt-0.5 text-kumo-subtle">{formatTimestamp(session?.user?.createTime)}</dd>
            </div>
          </dl>
        </Surface>

        <TokenManager
          heading="Create personal API token"
          subtitle="User-owned tokens (crd_ut_...) are bounded by your live SpiceDB permissions intersected with the token's resource and permission scopes."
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
