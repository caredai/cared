import { Loader } from "@cloudflare/kumo";
import { createFileRoute, useNavigate } from "@tanstack/react-router";
import { useEffect } from "react";
import { HomePage } from "~/components/HomePage.tsx";
import { useAccounts, useSession } from "~/lib/clients.ts";
import { pickActiveAccount, readLastAccountId, saveLastAccountCookie } from "~/lib/prefs.ts";

export const Route = createFileRoute("/")({ component: RootIndex });

function RootIndex() {
  const { data: session, isLoading } = useSession();

  if (isLoading) {
    return (
      <div className="flex min-h-dvh items-center justify-center bg-kumo-canvas">
        <Loader />
      </div>
    );
  }

  if (!session?.authenticated) {
    return <HomePage authenticated={false} />;
  }

  return <DashboardRedirect />;
}

function DashboardRedirect() {
  const navigate = useNavigate();
  const { data: accountsRes, isLoading } = useAccounts(true);

  useEffect(() => {
    if (isLoading) return;
    const accounts = accountsRes?.accounts ?? [];
    const target = pickActiveAccount(accounts, readLastAccountId());
    if (target) {
      saveLastAccountCookie(target.id);
      void navigate({
        to: "/accounts/$accountId",
        params: { accountId: target.id },
        replace: true,
      });
    } else {
      void navigate({ to: "/profile", replace: true });
    }
  }, [isLoading, accountsRes, navigate]);

  return (
    <div className="flex min-h-dvh items-center justify-center bg-kumo-canvas">
      <Loader />
    </div>
  );
}
