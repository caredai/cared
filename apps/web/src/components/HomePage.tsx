import { Badge, Button, Surface } from "@cloudflare/kumo";
import { ArrowRightIcon, BuildingsIcon, CloudIcon, ShieldCheckIcon, UsersThreeIcon } from "@phosphor-icons/react";
import { Link } from "@tanstack/react-router";

interface HomePageProps {
  authenticated: boolean;
  userEmail?: string;
}

export function HomePage({ authenticated, userEmail }: HomePageProps) {
  return (
    <div className="min-h-dvh bg-kumo-canvas text-base text-kumo-default">
      <header className="sticky top-0 z-20 border-b border-kumo-hairline bg-kumo-base">
        <div className="mx-auto flex h-14 max-w-6xl items-center justify-between px-6">
          <Link to="/home" className="flex items-center gap-2 font-semibold">
            <span className="flex size-7 items-center justify-center rounded-md bg-kumo-brand text-kumo-inverse">
              <CloudIcon size={16} weight="fill" />
            </span>
            <span>Cared</span>
          </Link>

          <div className="flex items-center gap-3">
            {authenticated ? (
              <>
                {userEmail && <span className="hidden text-xs text-kumo-subtle sm:inline">{userEmail}</span>}
                <Link to="/">
                  <Button variant="primary" size="sm">
                    Open console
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
            <Badge variant="outline">Cloud control plane · Multi-tenant PaaS</Badge>
          </div>
          <h1 className="text-4xl font-semibold sm:text-5xl">
            Build, govern, and scale cloud applications from one control plane.
          </h1>
          <p className="mt-4 text-base text-kumo-subtle">
            Start with a self-contained account in seconds. Add optional organizations when you need multi-account
            governance, consolidated billing, reusable user groups, and scoped API tokens.
          </p>
          <div className="mt-8 flex flex-wrap items-center justify-center gap-3">
            {authenticated ? (
              <Link to="/">
                <Button variant="primary" size="lg">
                  Go to console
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
                    Sign in to console
                  </Button>
                </Link>
              </>
            )}
          </div>
        </section>

        <section className="mt-20 grid gap-5 md:grid-cols-3">
          <Surface className="rounded-xl border border-kumo-hairline px-5 py-4">
            <div className="grid gap-3">
              <div className="flex size-9 items-center justify-center rounded-lg bg-kumo-tint text-kumo-brand">
                <UsersThreeIcon size={20} />
              </div>
              <div className="grid gap-1.5">
                <h2 className="text-lg font-semibold">Standalone accounts first</h2>
                <p className="text-base text-kumo-subtle">
                  Every account is a complete tenant with its own members, user groups, API tokens, audit log, and
                  billing — zero forced wrappers when you do not need an organization.
                </p>
              </div>
            </div>
          </Surface>

          <Surface className="rounded-xl border border-kumo-hairline px-5 py-4">
            <div className="grid gap-3">
              <div className="flex size-9 items-center justify-center rounded-lg bg-kumo-tint text-kumo-brand">
                <BuildingsIcon size={20} />
              </div>
              <div className="grid gap-1.5">
                <h2 className="text-lg font-semibold">Optional organizations</h2>
                <p className="text-base text-kumo-subtle">
                  Group production, staging, or customer accounts under a flat organization for consolidated billing,
                  inherited admin and auditor roles, 2FA guardrails, and aggregated audit logs.
                </p>
              </div>
            </div>
          </Surface>

          <Surface className="rounded-xl border border-kumo-hairline px-5 py-4">
            <div className="grid gap-3">
              <div className="flex size-9 items-center justify-center rounded-lg bg-kumo-tint text-kumo-brand">
                <ShieldCheckIcon size={20} />
              </div>
              <div className="grid gap-1.5">
                <h2 className="text-lg font-semibold">Least-privilege access and tokens</h2>
                <p className="text-base text-kumo-subtle">
                  SpiceDB-backed role inheritance paired with user-, account-, and organization-owned API tokens
                  narrowed by resource and permission scopes.
                </p>
              </div>
            </div>
          </Surface>
        </section>
      </main>
    </div>
  );
}
