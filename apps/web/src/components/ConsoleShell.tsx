import type { Account } from "@cared/proto/cared/account/v1/account_pb";
import type { Organization } from "@cared/proto/cared/organization/v1/organization_pb";
import { Badge, Button, Loader } from "@cloudflare/kumo";
import {
  ArrowLeftIcon,
  BuildingsIcon,
  CaretDownIcon,
  ClipboardTextIcon,
  CloudIcon,
  GearSixIcon,
  GlobeIcon,
  HouseIcon,
  KeyIcon,
  PlusIcon,
  SignOutIcon,
  UserCircleIcon,
  UsersIcon,
  UsersThreeIcon,
} from "@phosphor-icons/react";
import { useQueryClient } from "@tanstack/react-query";
import { Link, useNavigate, useRouterState } from "@tanstack/react-router";
import { type ReactNode, useEffect, useRef, useState } from "react";
import { authClient, queryKeys, useAccounts, useOrganizations, useSession } from "~/lib/clients.ts";

interface ConsoleShellProps {
  title: string;
  description?: string;
  accountId?: string;
  organizationId?: string;
  actions?: ReactNode;
  children: ReactNode;
}

export function ConsoleShell({ title, description, accountId, organizationId, actions, children }: ConsoleShellProps) {
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const pathname = useRouterState({ select: (s) => s.location.pathname });
  const { data: session, isLoading: sessionLoading } = useSession();
  const isAuthed = Boolean(session?.authenticated);

  const { data: accountsRes } = useAccounts(isAuthed);
  const { data: orgsRes } = useOrganizations(isAuthed);

  const accounts = accountsRes?.accounts ?? [];
  const organizations = orgsRes?.organizations ?? [];

  const activeAccount: Account | undefined = accounts.find((a) => a.id === accountId) ?? accounts[0];
  const activeOrg: Organization | undefined = organizations.find((o) => o.id === organizationId);

  const [switcherOpen, setSwitcherOpen] = useState(false);
  const switcherRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!sessionLoading && !isAuthed) {
      void navigate({ to: "/auth/login" });
    }
  }, [sessionLoading, isAuthed, navigate]);

  useEffect(() => {
    const onDocClick = (e: MouseEvent) => {
      if (switcherRef.current && !switcherRef.current.contains(e.target as Node)) {
        setSwitcherOpen(false);
      }
    };
    document.addEventListener("mousedown", onDocClick);
    return () => document.removeEventListener("mousedown", onDocClick);
  }, []);

  if (sessionLoading || !isAuthed) {
    return (
      <div className="flex min-h-dvh items-center justify-center bg-kumo-base">
        <Loader />
      </div>
    );
  }

  const standaloneAccounts = accounts.filter((a) => !a.organizationId);
  const orgAccountsByOrg = new Map<string, Account[]>();
  for (const a of accounts) {
    if (a.organizationId) {
      const list = orgAccountsByOrg.get(a.organizationId) ?? [];
      list.push(a);
      orgAccountsByOrg.set(a.organizationId, list);
    }
  }

  const handleSignOut = async () => {
    await authClient.signOut({});
    await queryClient.invalidateQueries({ queryKey: queryKeys.session });
    queryClient.clear();
    void navigate({ to: "/" });
  };

  const navItemClass = (active: boolean) =>
    `flex items-center gap-2.5 rounded-md px-2.5 py-1.5 text-sm transition-colors ${
      active
        ? "bg-orange-500/12 font-medium text-orange-600 dark:text-orange-400"
        : "text-kumo-subtle hover:bg-kumo-tint hover:text-kumo-default"
    }`;

  return (
    <div className="flex min-h-dvh flex-col bg-kumo-base text-kumo-default">
      {/* Top Bar — Cloudflare Dashboard style */}
      <header className="sticky top-0 z-30 flex h-13 items-center justify-between border-b border-kumo-line bg-kumo-base px-4">
        <div className="flex items-center gap-3">
          <Link to="/" className="flex items-center gap-2 font-semibold tracking-tight">
            <span className="flex size-7 items-center justify-center rounded-md bg-orange-500 text-white">
              <CloudIcon size={16} weight="fill" />
            </span>
            <span className="text-sm font-semibold">Cared</span>
          </Link>

          <span className="text-kumo-line">/</span>

          {/* Account / Organization Switcher */}
          <div className="relative" ref={switcherRef}>
            <button
              type="button"
              onClick={() => setSwitcherOpen((v) => !v)}
              className="flex items-center gap-2 rounded-md border border-kumo-line bg-kumo-elevated px-2.5 py-1 text-sm font-medium hover:bg-kumo-tint"
            >
              {activeOrg ? (
                <>
                  <BuildingsIcon size={15} className="text-orange-500" />
                  <span className="max-w-44 truncate">{activeOrg.name}</span>
                  <Badge variant="outline">Org</Badge>
                </>
              ) : (
                <>
                  <UsersThreeIcon size={15} className="text-kumo-subtle" />
                  <span className="max-w-44 truncate">{activeAccount?.name ?? "Select Account"}</span>
                  {activeAccount?.organizationName && <Badge variant="outline">{activeAccount.organizationName}</Badge>}
                </>
              )}
              <CaretDownIcon size={13} className="text-kumo-subtle" />
            </button>

            {switcherOpen && (
              <div className="absolute left-0 top-full z-40 mt-1.5 w-80 rounded-lg border border-kumo-line bg-kumo-base p-2 shadow-lg">
                <div className="px-2 py-1 text-[11px] font-semibold uppercase tracking-wider text-kumo-subtle">
                  Standalone Accounts
                </div>
                {standaloneAccounts.length === 0 ? (
                  <div className="px-2 py-1.5 text-xs text-kumo-subtle">No standalone accounts</div>
                ) : (
                  standaloneAccounts.map((a) => (
                    <Link
                      key={a.id}
                      to="/accounts/$accountId/members"
                      params={{ accountId: a.id }}
                      onClick={() => setSwitcherOpen(false)}
                      className="flex items-center justify-between rounded-md px-2 py-1.5 text-sm hover:bg-kumo-tint"
                    >
                      <span className="truncate font-medium">{a.name}</span>
                      <Badge variant="outline">{a.plan}</Badge>
                    </Link>
                  ))
                )}

                <div className="mt-2 border-t border-kumo-line pt-2">
                  <div className="flex items-center justify-between px-2 py-1">
                    <span className="text-[11px] font-semibold uppercase tracking-wider text-kumo-subtle">
                      Organizations
                    </span>
                    <Link
                      to="/organizations"
                      onClick={() => setSwitcherOpen(false)}
                      className="text-xs text-orange-600 hover:underline dark:text-orange-400"
                    >
                      Manage all
                    </Link>
                  </div>
                  {organizations.length === 0 ? (
                    <div className="px-2 py-1.5 text-xs text-kumo-subtle">No organizations yet (optional)</div>
                  ) : (
                    organizations.map((org) => {
                      const childrenAccts = orgAccountsByOrg.get(org.id) ?? [];
                      return (
                        <div key={org.id} className="mt-1">
                          <Link
                            to="/organizations/$orgId/accounts"
                            params={{ orgId: org.id }}
                            onClick={() => setSwitcherOpen(false)}
                            className="flex items-center justify-between rounded-md px-2 py-1.5 text-sm font-medium hover:bg-kumo-tint"
                          >
                            <span className="flex items-center gap-1.5 truncate">
                              <BuildingsIcon size={14} className="text-orange-500" />
                              {org.name}
                            </span>
                            <Badge variant="outline">{org.accountCount} accts</Badge>
                          </Link>
                          {childrenAccts.map((child) => (
                            <Link
                              key={child.id}
                              to="/accounts/$accountId/members"
                              params={{ accountId: child.id }}
                              onClick={() => setSwitcherOpen(false)}
                              className="flex items-center justify-between rounded-md py-1 pl-7 pr-2 text-xs text-kumo-subtle hover:bg-kumo-tint hover:text-kumo-default"
                            >
                              <span className="truncate">{child.name}</span>
                              <span>{child.plan}</span>
                            </Link>
                          ))}
                        </div>
                      );
                    })
                  )}
                </div>

                <div className="mt-2 flex gap-1.5 border-t border-kumo-line pt-2">
                  <Link
                    to="/"
                    onClick={() => setSwitcherOpen(false)}
                    className="flex flex-1 items-center justify-center gap-1 rounded-md border border-kumo-line px-2 py-1.5 text-xs font-medium hover:bg-kumo-tint"
                  >
                    <PlusIcon size={12} />
                    All Accounts
                  </Link>
                  <Link
                    to="/organizations"
                    onClick={() => setSwitcherOpen(false)}
                    className="flex flex-1 items-center justify-center gap-1 rounded-md border border-kumo-line px-2 py-1.5 text-xs font-medium hover:bg-kumo-tint"
                  >
                    <BuildingsIcon size={12} />
                    Organizations
                  </Link>
                </div>
              </div>
            )}
          </div>
        </div>

        {/* Right utility bar */}
        <div className="flex items-center gap-2">
          <Link
            to="/home"
            className="hidden items-center gap-1.5 rounded-md px-2.5 py-1.5 text-xs text-kumo-subtle hover:bg-kumo-tint hover:text-kumo-default sm:flex"
          >
            <GlobeIcon size={14} />
            Website
          </Link>
          <Link
            to="/profile"
            className="flex items-center gap-1.5 rounded-md px-2.5 py-1.5 text-xs text-kumo-subtle hover:bg-kumo-tint hover:text-kumo-default"
          >
            <UserCircleIcon size={15} />
            <span className="hidden sm:inline">{session?.user?.email}</span>
          </Link>
          <Button variant="ghost" size="sm" onClick={handleSignOut} title="Sign out">
            <SignOutIcon size={15} />
          </Button>
        </div>
      </header>

      <div className="flex flex-1">
        {/* Left Sidebar — Cloudflare Dashboard style */}
        <aside className="hidden w-60 shrink-0 border-r border-kumo-line bg-kumo-elevated/40 p-3 md:flex md:flex-col md:justify-between">
          <nav className="space-y-5">
            {activeOrg ? (
              <>
                <div>
                  <Link to="/" className={navItemClass(false)}>
                    <ArrowLeftIcon size={15} />
                    All Accounts
                  </Link>
                </div>
                <div>
                  <div className="mb-1.5 px-2.5 text-[11px] font-semibold uppercase tracking-wider text-kumo-subtle">
                    Organization
                  </div>
                  <div className="space-y-0.5">
                    <Link
                      to="/organizations/$orgId/accounts"
                      params={{ orgId: activeOrg.id }}
                      className={navItemClass(pathname === `/organizations/${activeOrg.id}/accounts`)}
                    >
                      <BuildingsIcon size={15} />
                      Accounts
                    </Link>
                    <Link
                      to="/organizations/$orgId/members"
                      params={{ orgId: activeOrg.id }}
                      className={navItemClass(pathname === `/organizations/${activeOrg.id}/members`)}
                    >
                      <UsersIcon size={15} />
                      Members
                    </Link>
                    <Link
                      to="/organizations/$orgId/groups"
                      params={{ orgId: activeOrg.id }}
                      className={navItemClass(pathname === `/organizations/${activeOrg.id}/groups`)}
                    >
                      <UsersThreeIcon size={15} />
                      User Groups
                    </Link>
                    <Link
                      to="/organizations/$orgId/tokens"
                      params={{ orgId: activeOrg.id }}
                      className={navItemClass(pathname === `/organizations/${activeOrg.id}/tokens`)}
                    >
                      <KeyIcon size={15} />
                      Org API Tokens
                    </Link>
                    <Link
                      to="/organizations/$orgId/audit-log"
                      params={{ orgId: activeOrg.id }}
                      className={navItemClass(pathname === `/organizations/${activeOrg.id}/audit-log`)}
                    >
                      <ClipboardTextIcon size={15} />
                      Audit Log
                    </Link>
                    <Link
                      to="/organizations/$orgId/settings"
                      params={{ orgId: activeOrg.id }}
                      className={navItemClass(pathname === `/organizations/${activeOrg.id}/settings`)}
                    >
                      <GearSixIcon size={15} />
                      Settings & Billing
                    </Link>
                  </div>
                </div>
              </>
            ) : (
              <>
                <div className="space-y-0.5">
                  <Link to="/" className={navItemClass(pathname === "/")}>
                    <HouseIcon size={15} />
                    Account Home
                  </Link>
                </div>

                {activeAccount && (
                  <div>
                    <div className="mb-1.5 px-2.5 text-[11px] font-semibold uppercase tracking-wider text-kumo-subtle">
                      Manage Account
                    </div>
                    <div className="space-y-0.5">
                      <Link
                        to="/accounts/$accountId/members"
                        params={{ accountId: activeAccount.id }}
                        className={navItemClass(pathname === `/accounts/${activeAccount.id}/members`)}
                      >
                        <UsersIcon size={15} />
                        Members
                      </Link>
                      <Link
                        to="/accounts/$accountId/groups"
                        params={{ accountId: activeAccount.id }}
                        className={navItemClass(pathname === `/accounts/${activeAccount.id}/groups`)}
                      >
                        <UsersThreeIcon size={15} />
                        User Groups
                      </Link>
                      <Link
                        to="/accounts/$accountId/tokens"
                        params={{ accountId: activeAccount.id }}
                        className={navItemClass(pathname === `/accounts/${activeAccount.id}/tokens`)}
                      >
                        <KeyIcon size={15} />
                        Account API Tokens
                      </Link>
                      <Link
                        to="/accounts/$accountId/audit-log"
                        params={{ accountId: activeAccount.id }}
                        className={navItemClass(pathname === `/accounts/${activeAccount.id}/audit-log`)}
                      >
                        <ClipboardTextIcon size={15} />
                        Audit Log
                      </Link>
                      <Link
                        to="/accounts/$accountId/settings"
                        params={{ accountId: activeAccount.id }}
                        className={navItemClass(pathname === `/accounts/${activeAccount.id}/settings`)}
                      >
                        <GearSixIcon size={15} />
                        Settings & Billing
                      </Link>
                    </div>
                  </div>
                )}

                <div>
                  <div className="mb-1.5 px-2.5 text-[11px] font-semibold uppercase tracking-wider text-kumo-subtle">
                    Multi-Account
                  </div>
                  <Link to="/organizations" className={navItemClass(pathname === "/organizations")}>
                    <BuildingsIcon size={15} />
                    Organizations
                  </Link>
                </div>

                <div>
                  <div className="mb-1.5 px-2.5 text-[11px] font-semibold uppercase tracking-wider text-kumo-subtle">
                    Personal
                  </div>
                  <Link to="/profile" className={navItemClass(pathname === "/profile")}>
                    <UserCircleIcon size={15} />
                    My Profile & Tokens
                  </Link>
                </div>
              </>
            )}
          </nav>

          <div className="border-t border-kumo-line pt-3 text-xs text-kumo-subtle">
            <div className="truncate font-medium text-kumo-default">{session?.user?.name}</div>
            <div className="truncate">{session?.user?.email}</div>
          </div>
        </aside>

        {/* Main Workspace Content */}
        <main className="flex-1 overflow-x-auto p-6 lg:p-8">
          <div className="mx-auto max-w-5xl">
            <div className="mb-6 flex flex-col justify-between gap-4 border-b border-kumo-line pb-5 sm:flex-row sm:items-center">
              <div>
                <h1 className="text-xl font-semibold tracking-tight">{title}</h1>
                {description && <p className="mt-1 text-sm text-kumo-subtle">{description}</p>}
              </div>
              {actions && <div className="flex items-center gap-2">{actions}</div>}
            </div>
            {children}
          </div>
        </main>
      </div>
    </div>
  );
}
