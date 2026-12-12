import { ColorModeToggle } from "@cared/ui/color-mode";
import { useT } from "@cared/ui/i18n";
import { LanguageToggle } from "@cared/ui/language-toggle";
import { CaredLogo } from "@cared/ui/logo";
import { Badge, LinkButton, Surface } from "@cloudflare/kumo";
import { ArrowRightIcon, BuildingsIcon, ShieldCheckIcon, UsersThreeIcon } from "@phosphor-icons/react";
import { Link } from "@tanstack/react-router";

interface HomePageProps {
  authenticated: boolean;
  userEmail?: string;
}

export function HomePage({ authenticated, userEmail }: HomePageProps) {
  const t = useT();

  return (
    <div className="min-h-dvh bg-kumo-canvas text-base text-kumo-default">
      <header className="sticky top-0 z-20 border-b border-kumo-hairline bg-kumo-base">
        <div className="mx-auto flex h-14 max-w-6xl items-center justify-between px-6">
          <Link to="/home" className="flex items-center gap-2 font-semibold text-kumo-strong">
            <CaredLogo size={24} />
            <span>Cared</span>
          </Link>

          <div className="flex items-center gap-2 sm:gap-3">
            <LanguageToggle />
            <ColorModeToggle />
            {authenticated ? (
              <>
                {userEmail && <span className="hidden text-xs text-kumo-subtle sm:inline">{userEmail}</span>}
                <LinkButton href="/" variant="primary" size="sm">
                  {t("home.openConsole")}
                  <ArrowRightIcon size={14} />
                </LinkButton>
              </>
            ) : (
              <>
                <LinkButton href="/auth/login" variant="ghost" size="sm">
                  {t("home.signIn")}
                </LinkButton>
                <LinkButton href="/auth/signup" variant="primary" size="sm">
                  {t("home.getStarted")}
                </LinkButton>
              </>
            )}
          </div>
        </div>
      </header>

      <main className="mx-auto max-w-6xl px-6 py-20">
        <section className="mx-auto max-w-3xl text-center">
          <div className="mb-4 flex justify-center">
            <Badge variant="outline">{t("home.badge")}</Badge>
          </div>
          <h1 className="text-4xl font-semibold sm:text-5xl">{t("home.heroTitle")}</h1>
          <p className="mt-4 text-base text-kumo-subtle">{t("home.heroSubtitle")}</p>
          <div className="mt-8 flex flex-wrap items-center justify-center gap-3">
            {authenticated ? (
              <LinkButton href="/" variant="primary" size="lg">
                {t("home.goToConsole")}
                <ArrowRightIcon size={16} />
              </LinkButton>
            ) : (
              <>
                <LinkButton href="/auth/signup" variant="primary" size="lg">
                  {t("home.createFreeAccount")}
                  <ArrowRightIcon size={16} />
                </LinkButton>
                <LinkButton href="/auth/login" variant="secondary" size="lg">
                  {t("home.signInToConsole")}
                </LinkButton>
              </>
            )}
          </div>
        </section>

        <section className="mt-20 grid gap-5 md:grid-cols-3">
          <Surface className="rounded-xl px-5 py-4">
            <div className="grid gap-3">
              <div className="flex size-9 items-center justify-center rounded-lg bg-kumo-tint text-kumo-brand">
                <UsersThreeIcon size={20} />
              </div>
              <div className="grid gap-1.5">
                <h2 className="text-lg font-semibold">{t("home.feature1Title")}</h2>
                <p className="text-base text-kumo-subtle">{t("home.feature1Body")}</p>
              </div>
            </div>
          </Surface>

          <Surface className="rounded-xl px-5 py-4">
            <div className="grid gap-3">
              <div className="flex size-9 items-center justify-center rounded-lg bg-kumo-tint text-kumo-brand">
                <BuildingsIcon size={20} />
              </div>
              <div className="grid gap-1.5">
                <h2 className="text-lg font-semibold">{t("home.feature2Title")}</h2>
                <p className="text-base text-kumo-subtle">{t("home.feature2Body")}</p>
              </div>
            </div>
          </Surface>

          <Surface className="rounded-xl px-5 py-4">
            <div className="grid gap-3">
              <div className="flex size-9 items-center justify-center rounded-lg bg-kumo-tint text-kumo-brand">
                <ShieldCheckIcon size={20} />
              </div>
              <div className="grid gap-1.5">
                <h2 className="text-lg font-semibold">{t("home.feature3Title")}</h2>
                <p className="text-base text-kumo-subtle">{t("home.feature3Body")}</p>
              </div>
            </div>
          </Surface>
        </section>
      </main>
    </div>
  );
}
