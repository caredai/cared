import type { Account } from "@cared/proto/cared/account/v1/account_pb";
import type { Organization } from "@cared/proto/cared/organization/v1/organization_pb";
import { ThemeButtons, ThemeSelect } from "@cared/ui/color-mode";
import { useI18n, useT } from "@cared/ui/i18n";
import { LanguageSelect, LOCALE_NAMES } from "@cared/ui/language-toggle";
import { CaredLogo } from "@cared/ui/logo";
import { locales } from "@cared/ui/strings";
import { Badge, Banner, Button, Dialog, Input, Loader, Popover } from "@cloudflare/kumo";
import {
  ArrowLeftIcon,
  BookOpenIcon,
  BuildingsIcon,
  CaretDownIcon,
  CaretRightIcon,
  CaretUpDownIcon,
  CheckIcon,
  ClipboardTextIcon,
  GearSixIcon,
  GlobeIcon,
  HouseIcon,
  KeyIcon,
  ListIcon,
  PaletteIcon,
  PlusIcon,
  QuestionIcon,
  SignOutIcon,
  SparkleIcon,
  UserCircleIcon,
  UsersIcon,
  UsersThreeIcon,
  XIcon,
} from "@phosphor-icons/react";
import { useQueryClient } from "@tanstack/react-query";
import { Link, useNavigate, useRouterState } from "@tanstack/react-router";
import { type FormEvent, type ReactNode, useEffect, useState } from "react";
import {
  accountClient,
  authClient,
  errorMessage,
  queryKeys,
  useAccounts,
  useOrganizations,
  useSession,
} from "~/lib/clients.ts";
import { pickActiveAccount, readLastAccountId, saveLastAccountCookie } from "~/lib/prefs.ts";

interface ConsoleShellProps {
  title: string;
  description?: string;
  mode?: "dashboard" | "settings";
  accountId?: string;
  organizationId?: string;
  actions?: ReactNode;
  children: ReactNode;
}

export function ConsoleShell({
  title,
  description,
  mode,
  accountId,
  organizationId,
  actions,
  children,
}: ConsoleShellProps) {
  const t = useT();
  const { locale, setLocale } = useI18n();
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const pathname = useRouterState({ select: (s) => s.location.pathname });
  const { data: session, isLoading: sessionLoading } = useSession();
  const isAuthed = Boolean(session?.authenticated);

  const { data: accountsRes } = useAccounts(isAuthed);
  const { data: orgsRes } = useOrganizations(isAuthed);

  const accounts = accountsRes?.accounts ?? [];
  const organizations = orgsRes?.organizations ?? [];

  const activeAccount: Account | undefined = pickActiveAccount(accounts, accountId ?? readLastAccountId());
  const activeOrg: Organization | undefined = organizations.find((o) => o.id === organizationId);
  const effectiveOrg: Organization | undefined =
    activeOrg ??
    (activeAccount?.organizationId ? organizations.find((o) => o.id === activeAccount.organizationId) : undefined);

  const [switcherOpen, setSwitcherOpen] = useState(false);
  const [mobileNavOpen, setMobileNavOpen] = useState(false);
  const [accountMenuOpen, setAccountMenuOpen] = useState(false);
  const [langSubmenuOpen, setLangSubmenuOpen] = useState(false);
  const [newAcctOpen, setNewAcctOpen] = useState(false);
  const [newAcctName, setNewAcctName] = useState("");
  const [creatingAcct, setCreatingAcct] = useState(false);
  const [newAcctErr, setNewAcctErr] = useState<string | null>(null);

  const isOrgsList = pathname === "/organizations";
  const isProfile = pathname.startsWith("/profile");
  const isSettingsMode = mode ? mode === "settings" : true;

  const dashboardHref = activeAccount ? `/accounts/${activeAccount.id}` : "/";
  const settingsHref = activeAccount ? `/accounts/${activeAccount.id}/settings` : "/profile";

  useEffect(() => {
    if (accountId) saveLastAccountCookie(accountId);
  }, [accountId]);

  useEffect(() => {
    if (pathname) {
      setMobileNavOpen(false);
      setAccountMenuOpen(false);
      setLangSubmenuOpen(false);
    }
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
    setAccountMenuOpen(false);
    await authClient.signOut({});
    await queryClient.invalidateQueries({ queryKey: queryKeys.session });
    queryClient.clear();
    void navigate({ to: "/" });
  };

  const handleCreateAccount = async (e: FormEvent) => {
    e.preventDefault();
    if (!newAcctName.trim()) return;
    setNewAcctErr(null);
    setCreatingAcct(true);
    try {
      const res = await accountClient.createAccount({ name: newAcctName.trim(), organizationId: "" });
      setNewAcctName("");
      setNewAcctOpen(false);
      await queryClient.invalidateQueries({ queryKey: queryKeys.accounts });
      if (res.account?.id) {
        saveLastAccountCookie(res.account.id);
        void navigate({ to: "/accounts/$accountId", params: { accountId: res.account.id } });
      }
    } catch (e) {
      setNewAcctErr(errorMessage(e));
    } finally {
      setCreatingAcct(false);
    }
  };

  const navItemClass = (active: boolean) =>
    `flex items-center gap-2.5 rounded-md px-2.5 py-1.5 text-base focus-visible:outline-2 focus-visible:outline-kumo-focus ${
      active
        ? "bg-kumo-tint font-medium text-kumo-default"
        : "text-kumo-subtle hover:bg-kumo-tint hover:text-kumo-default"
    }`;

  const menuItemClass =
    "flex w-full items-center gap-2.5 rounded-md px-2.5 py-1.5 text-left text-sm text-kumo-default hover:bg-kumo-tint focus-visible:outline-2 focus-visible:outline-kumo-focus";

  const renderSidebarNav = () => {
    if (!isSettingsMode) {
      return (
        <div className="space-y-0.5">
          {activeAccount && (
            <Link
              to="/accounts/$accountId"
              params={{ accountId: activeAccount.id }}
              className={navItemClass(pathname === `/accounts/${activeAccount.id}`)}
            >
              <HouseIcon size={15} />
              {t("nav.overview")}
            </Link>
          )}
        </div>
      );
    }

    return (
      <>
        <div>
          <Link to={dashboardHref} className={navItemClass(false)}>
            <ArrowLeftIcon size={15} />
            {t("nav.backToDashboard")}
          </Link>
        </div>

        {/* 1. Account settings menu */}
        {activeAccount && (
          <div>
            <div className="mb-1.5 px-2.5 text-xs font-medium text-kumo-subtle">{t("nav.accountSettings")}</div>
            <div className="space-y-0.5">
              <Link
                to="/accounts/$accountId/settings"
                params={{ accountId: activeAccount.id }}
                className={navItemClass(pathname === `/accounts/${activeAccount.id}/settings`)}
              >
                <GearSixIcon size={15} />
                {t("nav.generalAndBilling")}
              </Link>
              <Link
                to="/accounts/$accountId/members"
                params={{ accountId: activeAccount.id }}
                className={navItemClass(pathname === `/accounts/${activeAccount.id}/members`)}
              >
                <UsersIcon size={15} />
                {t("nav.members")}
              </Link>
              <Link
                to="/accounts/$accountId/groups"
                params={{ accountId: activeAccount.id }}
                className={navItemClass(pathname === `/accounts/${activeAccount.id}/groups`)}
              >
                <UsersThreeIcon size={15} />
                {t("nav.userGroups")}
              </Link>
              <Link
                to="/accounts/$accountId/tokens"
                params={{ accountId: activeAccount.id }}
                className={navItemClass(pathname === `/accounts/${activeAccount.id}/tokens`)}
              >
                <KeyIcon size={15} />
                {t("nav.apiTokens")}
              </Link>
              <Link
                to="/accounts/$accountId/audit-log"
                params={{ accountId: activeAccount.id }}
                className={navItemClass(pathname === `/accounts/${activeAccount.id}/audit-log`)}
              >
                <ClipboardTextIcon size={15} />
                {t("nav.auditLog")}
              </Link>
            </div>
          </div>
        )}

        {/* 2. Organization menu */}
        <div>
          <div className="mb-1.5 px-2.5 text-xs font-medium text-kumo-subtle">{t("nav.orgSettings")}</div>
          <div className="space-y-0.5">
            <Link to="/organizations" className={navItemClass(isOrgsList)}>
              <BuildingsIcon size={15} />
              {t("nav.allOrganizations")}
            </Link>
            {effectiveOrg && (
              <>
                <Link
                  to="/organizations/$orgId/accounts"
                  params={{ orgId: effectiveOrg.id }}
                  className={navItemClass(pathname === `/organizations/${effectiveOrg.id}/accounts`)}
                >
                  <HouseIcon size={15} />
                  {t("nav.accounts")}
                </Link>
                <Link
                  to="/organizations/$orgId/members"
                  params={{ orgId: effectiveOrg.id }}
                  className={navItemClass(pathname === `/organizations/${effectiveOrg.id}/members`)}
                >
                  <UsersIcon size={15} />
                  {t("nav.members")}
                </Link>
                <Link
                  to="/organizations/$orgId/groups"
                  params={{ orgId: effectiveOrg.id }}
                  className={navItemClass(pathname === `/organizations/${effectiveOrg.id}/groups`)}
                >
                  <UsersThreeIcon size={15} />
                  {t("nav.userGroups")}
                </Link>
                <Link
                  to="/organizations/$orgId/tokens"
                  params={{ orgId: effectiveOrg.id }}
                  className={navItemClass(pathname === `/organizations/${effectiveOrg.id}/tokens`)}
                >
                  <KeyIcon size={15} />
                  {t("nav.apiTokens")}
                </Link>
                <Link
                  to="/organizations/$orgId/audit-log"
                  params={{ orgId: effectiveOrg.id }}
                  className={navItemClass(pathname === `/organizations/${effectiveOrg.id}/audit-log`)}
                >
                  <ClipboardTextIcon size={15} />
                  {t("nav.auditLog")}
                </Link>
                <Link
                  to="/organizations/$orgId/settings"
                  params={{ orgId: effectiveOrg.id }}
                  className={navItemClass(pathname === `/organizations/${effectiveOrg.id}/settings`)}
                >
                  <GearSixIcon size={15} />
                  {t("nav.generalAndBilling")}
                </Link>
              </>
            )}
          </div>
        </div>

        {/* 3. User menu */}
        <div>
          <div className="mb-1.5 px-2.5 text-xs font-medium text-kumo-subtle">{t("nav.userSettings")}</div>
          <div className="space-y-0.5">
            <Link to="/profile" className={navItemClass(isProfile)}>
              <UserCircleIcon size={15} />
              {t("nav.profileAndTokens")}
            </Link>
          </div>
        </div>
      </>
    );
  };

  const renderSidebarFooter = () => (
    <div className="mt-4 border-t border-kumo-hairline pt-2.5">
      <Popover
        open={accountMenuOpen}
        onOpenChange={(open) => {
          setAccountMenuOpen(open);
          if (!open) setLangSubmenuOpen(false);
        }}
      >
        <Popover.Trigger
          render={
            <button
              type="button"
              aria-label={t("nav.openAccountMenu")}
              className="flex w-full items-center justify-between gap-2 rounded-md px-2.5 py-2 text-left text-sm font-medium text-kumo-default hover:bg-kumo-tint focus-visible:outline-2 focus-visible:outline-kumo-focus"
            >
              <span className="flex min-w-0 items-center gap-2">
                <UserCircleIcon size={17} className="shrink-0 text-kumo-subtle" />
                <span className="truncate">{session?.user?.name || session?.user?.email}</span>
              </span>
              <CaretUpDownIcon size={14} className="shrink-0 text-kumo-subtle" />
            </button>
          }
        />
        <Popover.Content side="top" align="start" sideOffset={8} className="w-60 p-1.5">
          {/* Top identity row with Settings button */}
          <Link
            to={settingsHref}
            onClick={() => setAccountMenuOpen(false)}
            aria-label={t("nav.openSettings")}
            className="flex items-center justify-between gap-2 rounded-md px-2.5 py-2 hover:bg-kumo-tint focus-visible:outline-2 focus-visible:outline-kumo-focus"
          >
            <div className="min-w-0">
              <div className="truncate text-sm font-medium text-kumo-default">{session?.user?.name}</div>
              <div className="truncate text-xs text-kumo-subtle">{session?.user?.email}</div>
            </div>
            <span className="flex size-7 shrink-0 items-center justify-center rounded-md text-kumo-subtle">
              <GearSixIcon size={16} />
            </span>
          </Link>

          <div className="my-1.5 border-t border-kumo-hairline" />

          {/* Theme segmented control (System / Light / Dark) */}
          <div className="flex items-center justify-between gap-2 px-2.5 py-1.5">
            <span className="flex items-center gap-2.5 text-sm text-kumo-default">
              <PaletteIcon size={15} className="text-kumo-subtle" />
              <span>{t("nav.theme")}</span>
            </span>
            <ThemeButtons />
          </div>

          {/* Language submenu trigger */}
          <Popover open={langSubmenuOpen} onOpenChange={setLangSubmenuOpen}>
            <Popover.Trigger
              render={
                <button type="button" className={`${menuItemClass} justify-between`}>
                  <span className="flex items-center gap-2.5">
                    <GlobeIcon size={15} className="text-kumo-subtle" />
                    <span>{t("nav.language")}</span>
                  </span>
                  <span className="flex items-center gap-1 text-xs text-kumo-subtle">
                    <span>{LOCALE_NAMES[locale]}</span>
                    <CaretRightIcon size={12} />
                  </span>
                </button>
              }
            />
            <Popover.Content side="right" align="start" sideOffset={6} className="w-36 p-1">
              {locales.map((loc) => {
                const active = locale === loc;
                return (
                  <button
                    key={loc}
                    type="button"
                    lang={loc}
                    onClick={() => {
                      setLocale?.(loc);
                      setLangSubmenuOpen(false);
                      setAccountMenuOpen(false);
                    }}
                    className={`flex w-full items-center justify-between gap-2 rounded-md px-2.5 py-1.5 text-left text-sm focus-visible:outline-2 focus-visible:outline-kumo-focus ${
                      active
                        ? "bg-kumo-tint font-medium text-kumo-default"
                        : "text-kumo-subtle hover:bg-kumo-tint hover:text-kumo-default"
                    }`}
                  >
                    <span>{LOCALE_NAMES[loc]}</span>
                    {active && <CheckIcon size={13} className="text-kumo-brand" />}
                  </button>
                );
              })}
            </Popover.Content>
          </Popover>

          {/* Intro, Help, Docs */}
          <Link to="/home" onClick={() => setAccountMenuOpen(false)} className={menuItemClass}>
            <SparkleIcon size={15} className="text-kumo-subtle" />
            <span>{t("nav.intro")}</span>
          </Link>
          <Link to="/home" hash="help" onClick={() => setAccountMenuOpen(false)} className={menuItemClass}>
            <QuestionIcon size={15} className="text-kumo-subtle" />
            <span>{t("nav.help")}</span>
          </Link>
          <Link to="/home" hash="docs" onClick={() => setAccountMenuOpen(false)} className={menuItemClass}>
            <BookOpenIcon size={15} className="text-kumo-subtle" />
            <span>{t("nav.docs")}</span>
          </Link>

          <div className="my-1.5 border-t border-kumo-hairline" />

          <button type="button" onClick={handleSignOut} className={menuItemClass}>
            <SignOutIcon size={15} className="text-kumo-subtle" />
            <span>{t("nav.signOut")}</span>
          </button>
        </Popover.Content>
      </Popover>
    </div>
  );

  return (
    <div className="flex min-h-dvh flex-col bg-kumo-canvas text-base text-kumo-default">
      <header className="sticky top-0 z-30 flex h-13 items-center justify-between border-b border-kumo-hairline bg-kumo-base px-4">
        <div className="flex min-w-0 items-center gap-2 sm:gap-3">
          <Button
            type="button"
            variant="ghost"
            size="sm"
            shape="square"
            className="md:hidden"
            onClick={() => setMobileNavOpen((prev) => !prev)}
            aria-label={mobileNavOpen ? t("nav.closeMenu") : t("nav.openMenu")}
            aria-expanded={mobileNavOpen}
          >
            {mobileNavOpen ? <XIcon size={16} /> : <ListIcon size={16} />}
          </Button>
          <Link to={dashboardHref} className="flex shrink-0 items-center gap-2 font-semibold text-kumo-strong">
            <CaredLogo size={24} />
            <span className="hidden sm:inline">Cared</span>
          </Link>

          <span className="text-kumo-line" aria-hidden="true">
            /
          </span>

          <Popover open={switcherOpen} onOpenChange={setSwitcherOpen}>
            <Popover.Trigger
              render={
                <Button variant="secondary" size="sm" aria-label={t("nav.switchContext")}>
                  {activeOrg ? (
                    <>
                      <BuildingsIcon size={15} className="text-kumo-brand" />
                      <span className="max-w-36 truncate sm:max-w-44">{activeOrg.name}</span>
                      <Badge variant="outline">{t("nav.orgBadge")}</Badge>
                    </>
                  ) : isOrgsList ? (
                    <>
                      <BuildingsIcon size={15} className="text-kumo-subtle" />
                      <span className="max-w-36 truncate sm:max-w-44">{t("nav.organizations")}</span>
                    </>
                  ) : isProfile ? (
                    <>
                      <UserCircleIcon size={15} className="text-kumo-subtle" />
                      <span className="max-w-36 truncate sm:max-w-44">{t("nav.userSettings")}</span>
                    </>
                  ) : (
                    <>
                      <UsersThreeIcon size={15} className="text-kumo-subtle" />
                      <span className="max-w-36 truncate sm:max-w-44">
                        {activeAccount?.name ?? t("nav.allAccounts")}
                      </span>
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
              <div className="px-2 py-1 text-xs font-medium text-kumo-subtle">{t("nav.standaloneAccounts")}</div>
              {standaloneAccounts.length === 0 ? (
                <div className="px-2 py-1.5 text-xs text-kumo-subtle">{t("nav.noStandaloneAccounts")}</div>
              ) : (
                standaloneAccounts.map((a) => (
                  <Link
                    key={a.id}
                    to="/accounts/$accountId"
                    params={{ accountId: a.id }}
                    onClick={() => {
                      saveLastAccountCookie(a.id);
                      setSwitcherOpen(false);
                    }}
                    className="flex items-center justify-between rounded-md px-2 py-1.5 text-base hover:bg-kumo-tint"
                  >
                    <span className="truncate font-medium">{a.name}</span>
                    <Badge variant="outline">{a.plan}</Badge>
                  </Link>
                ))
              )}

              <div className="mt-2 border-t border-kumo-hairline pt-2">
                <div className="flex items-center justify-between px-2 py-1">
                  <span className="text-xs font-medium text-kumo-subtle">{t("nav.organizations")}</span>
                  <Link
                    to="/organizations"
                    onClick={() => setSwitcherOpen(false)}
                    className="text-xs text-kumo-link hover:underline"
                  >
                    {t("nav.manageAll")}
                  </Link>
                </div>
                {organizations.length === 0 ? (
                  <div className="px-2 py-1.5 text-xs text-kumo-subtle">{t("nav.noOrgsYet")}</div>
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
                          <Badge variant="outline">{t("nav.acctsCount", { count: org.accountCount })}</Badge>
                        </Link>
                        {childrenAccts.map((child) => (
                          <Link
                            key={child.id}
                            to="/accounts/$accountId"
                            params={{ accountId: child.id }}
                            onClick={() => {
                              saveLastAccountCookie(child.id);
                              setSwitcherOpen(false);
                            }}
                            className="flex items-center justify-between rounded-md py-1 pr-2 pl-7 text-xs text-kumo-subtle hover:bg-kumo-tint hover:text-kumo-default"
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
                <button
                  type="button"
                  onClick={() => {
                    setSwitcherOpen(false);
                    setNewAcctOpen(true);
                  }}
                  className="flex flex-1 items-center justify-center gap-1 rounded-md border border-kumo-line px-2 py-1.5 text-xs font-medium hover:bg-kumo-tint"
                >
                  <PlusIcon size={12} />
                  {t("nav.newAccount")}
                </button>
                <Link
                  to="/organizations"
                  onClick={() => setSwitcherOpen(false)}
                  className="flex flex-1 items-center justify-center gap-1 rounded-md border border-kumo-line px-2 py-1.5 text-xs font-medium hover:bg-kumo-tint"
                >
                  <BuildingsIcon size={12} />
                  {t("nav.organizations")}
                </Link>
              </div>
            </Popover.Content>
          </Popover>
        </div>

        <div className="flex shrink-0 items-center gap-1">
          <LanguageSelect />
          <ThemeSelect />
        </div>
      </header>

      {mobileNavOpen && (
        <div className="fixed inset-x-0 top-13 bottom-0 z-40 flex md:hidden">
          <div className="flex w-64 max-w-[80vw] flex-col justify-between overflow-y-auto border-r border-kumo-hairline bg-kumo-elevated p-3">
            <nav aria-label="Mobile dashboard navigation" className="space-y-5">
              {renderSidebarNav()}
            </nav>
            {renderSidebarFooter()}
          </div>
          <button
            type="button"
            aria-label={t("nav.closeMenu")}
            className="flex-1 bg-kumo-contrast/25"
            onClick={() => setMobileNavOpen(false)}
          />
        </div>
      )}

      <div className="flex flex-1">
        <aside className="sticky top-13 hidden h-[calc(100dvh-3.25rem)] w-60 shrink-0 overflow-y-auto border-r border-kumo-hairline bg-kumo-elevated p-3 md:flex md:flex-col md:justify-between">
          <nav aria-label={isSettingsMode ? "Settings navigation" : "Dashboard navigation"} className="space-y-5">
            {renderSidebarNav()}
          </nav>
          {renderSidebarFooter()}
        </aside>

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

      {/* Always mounted (never conditionally rendered) per Kumo dialog-rendering rule */}
      <Dialog.Root
        open={newAcctOpen}
        onOpenChange={(open) => {
          setNewAcctOpen(open);
          if (!open) setNewAcctErr(null);
        }}
      >
        <Dialog className="p-6">
          <Dialog.Title className="text-lg font-semibold">{t("console.createStandaloneTitle")}</Dialog.Title>
          <Dialog.Description className="mt-1 text-sm text-kumo-subtle">
            {t("console.createStandaloneDescription")}
          </Dialog.Description>
          {newAcctErr && (
            <div className="mt-3">
              <Banner variant="error">{newAcctErr}</Banner>
            </div>
          )}
          <form onSubmit={handleCreateAccount} className="mt-4 space-y-4">
            <div>
              <label className="mb-1 block text-xs font-medium text-kumo-subtle" htmlFor="new-acct-name">
                {t("console.accountNameLabel")}
              </label>
              <Input
                id="new-acct-name"
                value={newAcctName}
                onChange={(e) => setNewAcctName(e.target.value)}
                placeholder={t("console.newAccountPlaceholder")}
                className="w-full"
                required
              />
            </div>
            <div className="flex justify-end gap-2">
              <Button type="button" variant="secondary" size="sm" onClick={() => setNewAcctOpen(false)}>
                {t("common.cancel")}
              </Button>
              <Button type="submit" variant="primary" size="sm" loading={creatingAcct}>
                {t("console.createAccountButton")}
              </Button>
            </div>
          </form>
        </Dialog>
      </Dialog.Root>
    </div>
  );
}
