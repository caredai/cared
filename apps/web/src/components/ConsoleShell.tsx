import type { Account } from "@cared/proto/cared/account/v1/account_pb";
import type { Organization } from "@cared/proto/cared/organization/v1/organization_pb";
import { ColorModeToggle } from "@cared/ui/color-mode";
import { Badge, Button, Loader, Popover } from "@cloudflare/kumo";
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
  ListIcon,
  PlusIcon,
  SignOutIcon,
  UserCircleIcon,
  UsersIcon,
  UsersThreeIcon,
  XIcon,
} from "@phosphor-icons/react";
import { useQueryClient } from "@tanstack/react-query";
import { Link, useNavigate, useRouterState } from "@tanstack/react-router";
import { type ReactNode, useEffect, useState } from "react";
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
  const [mobileNavOpen, setMobileNavOpen] = useState(false);

  const isOrgsList = pathname === "/organizations";
  const isProfile = pathname.startsWith("/profile");

  useEffect(() => {
    if (pathname) setMobileNavOpen(false);
  }, [pathname]);

  useEffect(() => {
    if (!sessionLoading && !isAuthed) {
      void navigate({ to: "/auth/login" });
    }
  }, [sessionLoading, isAuthed, navigate]);

  if (sessionLoading || !isAuthed) {
    return (
      <div className="flex min-h-dvh items-center justify-center bg-kumo-canvas">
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
    `flex items-center gap-2.5 rounded-md px-2.5 py-1.5 text-base focus-visible:outline-2 focus-visible:outline-kumo-focus ${
      active
        ? "bg-kumo-tint font-medium text-kumo-default"
        : "text-kumo-subtle hover:bg-kumo-tint hover:text-kumo-default"
    }`;

  return (
    <div className="flex min-h-dvh flex-col bg-kumo-canvas text-base text-kumo-default">
      {/* Sticky top bar separated by border per Kumo sticky-borders rule */}
      <header className="sticky top-0 z-30 flex h-13 items-center justify-between border-b border-kumo-hairline bg-kumo-base px-4">
        <div className="flex min-w-0 items-center gap-2 sm:gap-3">
          <Button
            type="button"
            variant="ghost"
            size="sm"
            shape="square"
            className="md:hidden"
            onClick={() => setMobileNavOpen((prev) => !prev)}
            aria-label={mobileNavOpen ? "Close navigation menu" : "Open navigation menu"}
            aria-expanded={mobileNavOpen}
          >
            {mobileNavOpen ? <XIcon size={16} /> : <ListIcon size={16} />}
          </Button>
          <Link to="/" className="flex shrink-0 items-center gap-2 font-semibold">
            <span className="flex size-7 items-center justify-center rounded-md bg-kumo-brand text-kumo-inverse">
              <CloudIcon size={16} weight="fill" />
            </span>
            <span className="hidden sm:inline">Cared</span>
          </Link>

          <span className="text-kumo-line" aria-hidden="true">
            /
          </span>

          {/* Accessible Kumo Popover switcher (keyboard nav, Esc close, focus return) */}
          <Popover open={switcherOpen} onOpenChange={setSwitcherOpen}>
            <Popover.Trigger
              render={
                <Button variant="secondary" size="sm" aria-label="Switch account or organization">
                  {activeOrg ? (
                    <>
                      <BuildingsIcon size={15} className="text-kumo-brand" />
                      <span className="max-w-36 truncate sm:max-w-44">{activeOrg.name}</span>
                      <Badge variant="outline">Org</Badge>
                    </>
                  ) : isOrgsList ? (
                    <>
                      <BuildingsIcon size={15} className="text-kumo-subtle" />
                      <span className="max-w-36 truncate sm:max-w-44">Organizations</span>
                    </>
                  ) : isProfile ? (
                    <>
                      <UserCircleIcon size={15} className="text-kumo-subtle" />
                      <span className="max-w-36 truncate sm:max-w-44">My profile</span>
                    </>
                  ) : (
                    <>
                      <UsersThreeIcon size={15} className="text-kumo-subtle" />
                      <span className="max-w-36 truncate sm:max-w-44">{activeAccount?.name ?? "All accounts"}</span>
                      {activeAccount?.organizationName && (
                        <Badge variant="outline" className="hidden sm:inline-flex">
                          {activeAccount.organizationName}
                        </Badge>
                      )}
                    </>
                  )}
                  <CaretDownIcon size={13} className="text-kumo-subtle" />
                </Button>
              }
            />
            <Popover.Content side="bottom" align="start" sideOffset={6} className="w-80 p-2">
              <div className="px-2 py-1 text-xs font-medium text-kumo-subtle">Standalone accounts</div>
              {standaloneAccounts.length === 0 ? (
                <div className="px-2 py-1.5 text-xs text-kumo-subtle">No standalone accounts</div>
              ) : (
                standaloneAccounts.map((a) => (
                  <Link
                    key={a.id}
                    to="/accounts/$accountId/members"
                    params={{ accountId: a.id }}
                    onClick={() => setSwitcherOpen(false)}
                    className="flex items-center justify-between rounded-md px-2 py-1.5 text-base hover:bg-kumo-tint"
                  >
                    <span className="truncate font-medium">{a.name}</span>
                    <Badge variant="outline">{a.plan}</Badge>
                  </Link>
                ))
              )}

              <div className="mt-2 border-t border-kumo-hairline pt-2">
                <div className="flex items-center justify-between px-2 py-1">
                  <span className="text-xs font-medium text-kumo-subtle">Organizations</span>
                  <Link
                    to="/organizations"
                    onClick={() => setSwitcherOpen(false)}
                    className="text-xs text-kumo-link hover:underline"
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
                          className="flex items-center justify-between rounded-md px-2 py-1.5 text-base font-medium hover:bg-kumo-tint"
                        >
                          <span className="flex items-center gap-1.5 truncate">
                            <BuildingsIcon size={14} className="text-kumo-brand" />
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

              <div className="mt-2 flex gap-1.5 border-t border-kumo-hairline pt-2">
                <Link
                  to="/"
                  onClick={() => setSwitcherOpen(false)}
                  className="flex flex-1 items-center justify-center gap-1 rounded-md border border-kumo-line px-2 py-1.5 text-xs font-medium hover:bg-kumo-tint"
                >
                  <PlusIcon size={12} />
                  All accounts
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
            </Popover.Content>
          </Popover>
        </div>

        {/* Right utility bar */}
        <div className="flex shrink-0 items-center gap-1.5 sm:gap-2">
          <Link
            to="/home"
            className="hidden items-center gap-1.5 rounded-md px-2.5 py-1.5 text-xs text-kumo-subtle hover:bg-kumo-tint hover:text-kumo-default sm:flex"
          >
            <GlobeIcon size={14} />
            Website
          </Link>
          <Link
            to="/profile"
            className="flex items-center gap-1.5 rounded-md px-2 py-1.5 text-xs text-kumo-subtle hover:bg-kumo-tint hover:text-kumo-default sm:px-2.5"
          >
            <UserCircleIcon size={15} />
            <span className="hidden md:inline">{session?.user?.email}</span>
          </Link>
          <ColorModeToggle />
          <Button variant="ghost" size="sm" shape="square" onClick={handleSignOut} aria-label="Sign out">
            <SignOutIcon size={15} />
          </Button>
        </div>
      </header>

      {/* Mobile navigation drawer */}
      {mobileNavOpen && (
        <div className="fixed inset-x-0 top-13 bottom-0 z-40 flex md:hidden">
          <div className="flex w-64 max-w-[80vw] flex-col justify-between overflow-y-auto border-r border-kumo-hairline bg-kumo-elevated p-3">
            <nav aria-label="Mobile console navigation" className="space-y-5">
              {activeOrg ? (
                <>
                  <div>
                    <Link to="/" className={navItemClass(false)}>
                      <ArrowLeftIcon size={15} />
                      All accounts
                    </Link>
                  </div>
                  <div>
                    <div className="mb-1.5 px-2.5 text-xs font-medium text-kumo-subtle">Organization</div>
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
                        User groups
                      </Link>
                      <Link
                        to="/organizations/$orgId/tokens"
                        params={{ orgId: activeOrg.id }}
                        className={navItemClass(pathname === `/organizations/${activeOrg.id}/tokens`)}
                      >
                        <KeyIcon size={15} />
                        Organization API tokens
                      </Link>
                      <Link
                        to="/organizations/$orgId/audit-log"
                        params={{ orgId: activeOrg.id }}
                        className={navItemClass(pathname === `/organizations/${activeOrg.id}/audit-log`)}
                      >
                        <ClipboardTextIcon size={15} />
                        Audit log
                      </Link>
                      <Link
                        to="/organizations/$orgId/settings"
                        params={{ orgId: activeOrg.id }}
                        className={navItemClass(pathname === `/organizations/${activeOrg.id}/settings`)}
                      >
                        <GearSixIcon size={15} />
                        Settings & billing
                      </Link>
                    </div>
                  </div>
                </>
              ) : (
                <>
                  <div className="space-y-0.5">
                    <Link to="/" className={navItemClass(pathname === "/")}>
                      <HouseIcon size={15} />
                      Account home
                    </Link>
                  </div>
                  {activeAccount && (
                    <div>
                      <div className="mb-1.5 px-2.5 text-xs font-medium text-kumo-subtle">Manage account</div>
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
                          User groups
                        </Link>
                        <Link
                          to="/accounts/$accountId/tokens"
                          params={{ accountId: activeAccount.id }}
                          className={navItemClass(pathname === `/accounts/${activeAccount.id}/tokens`)}
                        >
                          <KeyIcon size={15} />
                          Account API tokens
                        </Link>
                        <Link
                          to="/accounts/$accountId/audit-log"
                          params={{ accountId: activeAccount.id }}
                          className={navItemClass(pathname === `/accounts/${activeAccount.id}/audit-log`)}
                        >
                          <ClipboardTextIcon size={15} />
                          Audit log
                        </Link>
                        <Link
                          to="/accounts/$accountId/settings"
                          params={{ accountId: activeAccount.id }}
                          className={navItemClass(pathname === `/accounts/${activeAccount.id}/settings`)}
                        >
                          <GearSixIcon size={15} />
                          Settings & billing
                        </Link>
                      </div>
                    </div>
                  )}
                  <div>
                    <div className="mb-1.5 px-2.5 text-xs font-medium text-kumo-subtle">Multi-account</div>
                    <Link to="/organizations" className={navItemClass(pathname === "/organizations")}>
                      <BuildingsIcon size={15} />
                      Organizations
                    </Link>
                  </div>
                  <div>
                    <div className="mb-1.5 px-2.5 text-xs font-medium text-kumo-subtle">Personal</div>
                    <Link to="/profile" className={navItemClass(pathname === "/profile")}>
                      <UserCircleIcon size={15} />
                      My profile & tokens
                    </Link>
                  </div>
                </>
              )}
            </nav>
            <div className="mt-4 border-t border-kumo-hairline pt-3 text-xs text-kumo-subtle">
              <div className="truncate font-medium text-kumo-default">{session?.user?.name}</div>
              <div className="truncate">{session?.user?.email}</div>
            </div>
          </div>
          <button
            type="button"
            aria-label="Close navigation menu"
            className="flex-1 bg-kumo-contrast/25"
            onClick={() => setMobileNavOpen(false)}
          />
        </div>
      )}

      <div className="flex flex-1">
        {/* Left Sidebar (sticky to viewport so footer stays visible without clipping) */}
        <aside className="sticky top-13 hidden h-[calc(100dvh-3.25rem)] w-60 shrink-0 overflow-y-auto border-r border-kumo-hairline bg-kumo-elevated p-3 md:flex md:flex-col md:justify-between">
          <nav aria-label="Console navigation" className="space-y-5">
            {activeOrg ? (
              <>
                <div>
                  <Link to="/" className={navItemClass(false)}>
                    <ArrowLeftIcon size={15} />
                    All accounts
                  </Link>
                </div>
                <div>
                  <div className="mb-1.5 px-2.5 text-xs font-medium text-kumo-subtle">Organization</div>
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
                      User groups
                    </Link>
                    <Link
                      to="/organizations/$orgId/tokens"
                      params={{ orgId: activeOrg.id }}
                      className={navItemClass(pathname === `/organizations/${activeOrg.id}/tokens`)}
                    >
                      <KeyIcon size={15} />
                      Organization API tokens
                    </Link>
                    <Link
                      to="/organizations/$orgId/audit-log"
                      params={{ orgId: activeOrg.id }}
                      className={navItemClass(pathname === `/organizations/${activeOrg.id}/audit-log`)}
                    >
                      <ClipboardTextIcon size={15} />
                      Audit log
                    </Link>
                    <Link
                      to="/organizations/$orgId/settings"
                      params={{ orgId: activeOrg.id }}
                      className={navItemClass(pathname === `/organizations/${activeOrg.id}/settings`)}
                    >
                      <GearSixIcon size={15} />
                      Settings & billing
                    </Link>
                  </div>
                </div>
              </>
            ) : (
              <>
                <div className="space-y-0.5">
                  <Link to="/" className={navItemClass(pathname === "/")}>
                    <HouseIcon size={15} />
                    Account home
                  </Link>
                </div>

                {activeAccount && (
                  <div>
                    <div className="mb-1.5 px-2.5 text-xs font-medium text-kumo-subtle">Manage account</div>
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
                        User groups
                      </Link>
                      <Link
                        to="/accounts/$accountId/tokens"
                        params={{ accountId: activeAccount.id }}
                        className={navItemClass(pathname === `/accounts/${activeAccount.id}/tokens`)}
                      >
                        <KeyIcon size={15} />
                        Account API tokens
                      </Link>
                      <Link
                        to="/accounts/$accountId/audit-log"
                        params={{ accountId: activeAccount.id }}
                        className={navItemClass(pathname === `/accounts/${activeAccount.id}/audit-log`)}
                      >
                        <ClipboardTextIcon size={15} />
                        Audit log
                      </Link>
                      <Link
                        to="/accounts/$accountId/settings"
                        params={{ accountId: activeAccount.id }}
                        className={navItemClass(pathname === `/accounts/${activeAccount.id}/settings`)}
                      >
                        <GearSixIcon size={15} />
                        Settings & billing
                      </Link>
                    </div>
                  </div>
                )}

                <div>
                  <div className="mb-1.5 px-2.5 text-xs font-medium text-kumo-subtle">Multi-account</div>
                  <Link to="/organizations" className={navItemClass(pathname === "/organizations")}>
                    <BuildingsIcon size={15} />
                    Organizations
                  </Link>
                </div>

                <div>
                  <div className="mb-1.5 px-2.5 text-xs font-medium text-kumo-subtle">Personal</div>
                  <Link to="/profile" className={navItemClass(pathname === "/profile")}>
                    <UserCircleIcon size={15} />
                    My profile & tokens
                  </Link>
                </div>
              </>
            )}
          </nav>

          <div className="border-t border-kumo-hairline pt-3 text-xs text-kumo-subtle">
            <div className="truncate font-medium text-kumo-default">{session?.user?.name}</div>
            <div className="truncate">{session?.user?.email}</div>
          </div>
        </aside>

        {/* Main Workspace Content */}
        <main className="flex-1 overflow-x-auto p-6 lg:p-8">
          <div className="mx-auto max-w-5xl">
            <div className="mb-6 flex flex-col justify-between gap-4 border-b border-kumo-hairline pb-5 sm:flex-row sm:items-center">
              <div className="grid gap-1">
                <h1 className="text-xl font-semibold">{title}</h1>
                {description && <p className="text-base text-kumo-subtle">{description}</p>}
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
