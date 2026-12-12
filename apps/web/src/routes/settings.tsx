import { Loader } from "@cloudflare/kumo";
import { createFileRoute, useNavigate } from "@tanstack/react-router";
import { useEffect } from "react";
import { useAccounts, useSession } from "~/lib/clients.ts";
import { pickActiveAccount, readLastAccountId } from "~/lib/prefs.ts";

export const Route = createFileRoute("/settings")({
  component: SettingsRedirectPage,
});

function SettingsRedirectPage() {
  const navigate = useNavigate();
  const { data: session, isLoading: sessionLoading } = useSession();
  const isAuthed = Boolean(session?.authenticated);
  const { data: accountsRes, isLoading: accountsLoading } = useAccounts(isAuthed);

  useEffect(() => {
    if (sessionLoading) return;
    if (!isAuthed) {
      void navigate({ to: "/auth/login", replace: true });
      return;
    }
    if (accountsLoading) return;
    const target = pickActiveAccount(accountsRes?.accounts ?? [], readLastAccountId());
    if (target) {
      void navigate({
        to: "/accounts/$accountId/settings",
        params: { accountId: target.id },
        replace: true,
      });
    } else {
      void navigate({ to: "/profile", replace: true });
    }
  }, [sessionLoading, isAuthed, accountsLoading, accountsRes, navigate]);

  return (
    <div className="flex min-h-dvh items-center justify-center bg-kumo-canvas">
      <Loader />
    </div>
  );
}
