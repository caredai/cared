import { Badge, Button, Surface } from "@cloudflare/kumo";
import {
  ArrowRightIcon,
  BuildingsIcon,
  CloudIcon,
  KeyIcon,
  ShieldCheckIcon,
  UsersThreeIcon,
} from "@phosphor-icons/react";
import { Link } from "@tanstack/react-router";

interface HomePageProps {
  authenticated: boolean;
  userEmail?: string;
}

export function HomePage({ authenticated, userEmail }: HomePageProps) {
  return (
    <div className="min-h-dvh bg-kumo-base text-kumo-default">
      <header className="sticky top-0 z-20 border-b border-kumo-line bg-kumo-base/90 backdrop-blur">
        <div className="mx-auto flex h-14 max-w-6xl items-center justify-between px-6">
          <Link to="/home" className="flex items-center gap-2 font-semibold tracking-tight">
            <span className="flex size-7 items-center justify-center rounded-md bg-orange-500 text-white">
              <CloudIcon size={16} weight="fill" />
            </span>
            <span className="text-base">Cared</span>
          </Link>

          <div className="flex items-center gap-3">
            {authenticated ? (
              <>
                {userEmail && <span className="hidden text-xs text-kumo-subtle sm:inline">{userEmail}</span>}
                <Link to="/">
                  <Button variant="primary" size="sm">
                    Open Console
                    <ArrowRightIcon size={14} />
                  </Button>
                </Link>
              </>
            ) : (
              <>
                <Link to="/auth/login">
                  <Button variant="ghost" size="sm">
                    Sign in
                  </Button>
                </Link>
                <Link to="/auth/signup">
                  <Button variant="primary" size="sm">
                    Get started
                  </Button>
                </Link>
              </>
            )}
          </div>
        </div>
      </header>

      <main className="mx-auto max-w-6xl px-6 py-20">
        <section className="mx-auto max-w-3xl text-center">
          <div className="mb-4 flex justify-center">
            <Badge variant="outline">Cloud Control Plane · Multi-Tenant PaaS</Badge>
          </div>
          <h1 className="text-4xl font-semibold tracking-tight sm:text-5xl">
            Build, govern, and scale cloud applications from one control plane.
          </h1>
          <p className="mt-5 text-base leading-relaxed text-kumo-subtle sm:text-lg">
            Start with a self-contained account in seconds. Add optional organizations when you need multi-account
            governance, consolidated billing, reusable user groups, and scoped API tokens.
          </p>
          <div className="mt-8 flex flex-wrap items-center justify-center gap-3">
            {authenticated ? (
              <Link to="/">
                <Button variant="primary" size="lg">
                  Go to Console
                  <ArrowRightIcon size={16} />
                </Button>
              </Link>
            ) : (
              <>
                <Link to="/auth/signup">
                  <Button variant="primary" size="lg">
                    Create free account
                    <ArrowRightIcon size={16} />
                  </Button>
                </Link>
                <Link to="/auth/login">
                  <Button variant="secondary" size="lg">
                    Sign in to Console
                  </Button>
                </Link>
              </>
            )}
          </div>
        </section>

        <section className="mt-20 grid gap-5 md:grid-cols-3">
          <Surface className="rounded-xl border border-kumo-line p-6">
            <div className="mb-3 flex size-9 items-center justify-center rounded-lg bg-orange-500/10 text-orange-600 dark:text-orange-400">
              <UsersThreeIcon size={20} />
            </div>
            <h2 className="text-base font-semibold">Standalone Accounts First</h2>
            <p className="mt-2 text-sm leading-relaxed text-kumo-subtle">
              Every account is a complete tenant with its own members, user groups, API tokens, audit log, and billing —
              zero forced wrappers when you do not need an organization.
            </p>
          </Surface>

          <Surface className="rounded-xl border border-kumo-line p-6">
            <div className="mb-3 flex size-9 items-center justify-center rounded-lg bg-orange-500/10 text-orange-600 dark:text-orange-400">
              <BuildingsIcon size={20} />
            </div>
            <h2 className="text-base font-semibold">Optional Organizations</h2>
            <p className="mt-2 text-sm leading-relaxed text-kumo-subtle">
              Group production, staging, or customer accounts under a flat organization for consolidated billing,
              inherited admin/auditor roles, 2FA guardrails, and aggregated audit logs.
            </p>
          </Surface>

          <Surface className="rounded-xl border border-kumo-line p-6">
            <div className="mb-3 flex size-9 items-center justify-center rounded-lg bg-orange-500/10 text-orange-600 dark:text-orange-400">
              <ShieldCheckIcon size={20} />
            </div>
            <h2 className="text-base font-semibold">Least-Privilege Access & Tokens</h2>
            <p className="mt-2 text-sm leading-relaxed text-kumo-subtle">
              SpiceDB-backed role inheritance paired with user-, account-, and organization-owned API tokens narrowed by
              resource and permission scopes.
            </p>
          </Surface>
        </section>

        <section className="mt-16 rounded-xl border border-kumo-line bg-kumo-elevated p-6 sm:p-8">
          <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-center">
            <div className="flex items-start gap-3">
              <KeyIcon size={22} className="mt-0.5 shrink-0 text-orange-500" />
              <div>
                <h3 className="text-sm font-semibold">Try the local demo workspace</h3>
                <p className="mt-1 text-sm text-kumo-subtle">
                  Sign in with <code className="font-mono text-xs">demo@cared.dev</code> /{" "}
                  <code className="font-mono text-xs">password123</code> or register a fresh user to explore standalone
                  accounts and organizations.
                </p>
              </div>
            </div>
            <Link to={authenticated ? "/" : "/auth/login"}>
              <Button variant="secondary" size="sm">
                {authenticated ? "Open Console" : "Sign in"}
              </Button>
            </Link>
          </div>
        </section>
      </main>
    </div>
  );
}
