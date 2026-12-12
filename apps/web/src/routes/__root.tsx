// The document of every page and the providers every page uses.
import { ColorModeScript } from "@cared/ui/color-mode";
import { I18nProvider } from "@cared/ui/i18n";
import { type Locale, loadMessages, type Messages } from "@cared/ui/strings";
import { type LinkComponentProps, LinkProvider } from "@cloudflare/kumo";
import { TransportProvider } from "@connectrpc/connect-query";
import type { QueryClient } from "@tanstack/react-query";
import { createRootRouteWithContext, HeadContent, Link, Outlet, Scripts, useRouter } from "@tanstack/react-router";
import { forwardRef, type ReactNode, useCallback, useMemo } from "react";
import { alternateLinks, isPublicPath, localizedPath, pathLocale, routerLanguage } from "~/lib/locale-path.ts";
import { resolvePageLocale, saveLocaleCookie } from "~/lib/prefs.ts";
import { createTransport } from "~/lib/transport.ts";
import styles from "~/styles.css?url";

export const Route = createRootRouteWithContext<{ queryClient: QueryClient }>()({
  staleTime: Number.POSITIVE_INFINITY,
  loader: async ({ location }) => {
    const locale = resolvePageLocale(location.publicHref);
    const messages = await loadMessages[locale]();
    return { locale, messages, publicHref: location.publicHref };
  },
  head: ({ loaderData }) => {
    const locale: Locale = loaderData?.locale ?? "en";
    const messages: Messages | undefined = loaderData?.messages;
    const isZh = locale === "zh";
    const description =
      messages?.["home.metaDescription"] ?? "Build, govern, and scale cloud applications from one control plane.";
    const path = loaderData?.publicHref ?? "/";

    return {
      meta: [
        { charSet: "utf-8" },
        { name: "viewport", content: "width=device-width, initial-scale=1" },
        { title: messages?.["home.metaTitle"] ?? "Cared" },
        { name: "description", content: description },
        { name: "theme-color", content: "#171717" },
        { property: "og:title", content: "Cared" },
        { property: "og:description", content: description },
        { property: "og:type", content: "website" },
        { property: "og:locale", content: isZh ? "zh_CN" : "en_US" },
        { property: "og:image", content: "/og-image.png" },
        { name: "twitter:card", content: "summary_large_image" },
        { name: "twitter:title", content: "Cared" },
        { name: "twitter:image", content: "/og-image.png" },
      ],
      links: [
        { rel: "stylesheet", href: styles },
        { rel: "icon", type: "image/svg+xml", href: "/cared.svg" },
        { rel: "icon", type: "image/png", sizes: "96x96", href: "/favicon-96x96.png" },
        { rel: "icon", type: "image/png", sizes: "32x32", href: "/favicon-32x32.png" },
        { rel: "shortcut icon", href: "/favicon.ico" },
        { rel: "apple-touch-icon", sizes: "180x180", href: "/apple-touch-icon.png" },
        { rel: "manifest", href: "/site.webmanifest" },
        ...alternateLinks(path, locale),
      ],
    };
  },
  shellComponent: Document,
  component: Root,
});

function Document({ children }: { children: ReactNode }) {
  const data = Route.useLoaderData();
  const locale = data?.locale ?? "en";
  return (
    // ColorModeScript sets data-mode before hydration, so React must not compare it.
    <html lang={locale} suppressHydrationWarning>
      <head>
        <ColorModeScript />
        <HeadContent />
      </head>
      <body className="bg-kumo-canvas text-base text-kumo-default">
        {/* Kumo's popups portal to the end of <body>; isolate the app so they stack above it. */}
        <div className="isolate">{children}</div>
        <Scripts />
      </body>
    </html>
  );
}

const RouterLink = forwardRef<HTMLAnchorElement, LinkComponentProps>(function RouterLink({ href, to, ...props }, ref) {
  const target = (to ?? href ?? "/") as string;
  return <Link ref={ref} to={target} {...props} />;
});

function Root() {
  const transport = useMemo(createTransport, []);
  const router = useRouter();
  const { locale, messages } = Route.useLoaderData();

  const setLocale = useCallback(
    (next: Locale) => {
      saveLocaleCookie(next);
      const langState = routerLanguage.get(router);
      if (langState) langState.zh = next === "zh";

      const currentUrlPath = typeof window !== "undefined" ? window.location.pathname : "/";
      const parsed = pathLocale(currentUrlPath);
      if (parsed.path === "/home" || currentUrlPath === "/zh") {
        const target = localizedPath(parsed.path, next);
        if (typeof window !== "undefined" && window.location.pathname !== target) {
          window.location.assign(target);
          return;
        }
      } else if (isPublicPath(parsed.path) && next === "zh" && currentUrlPath === "/home") {
        window.location.assign("/zh/home");
        return;
      }

      void router.invalidate();
    },
    [router],
  );

  const i18nValue = useMemo(() => ({ locale, messages, setLocale }), [locale, messages, setLocale]);

  return (
    <I18nProvider value={i18nValue}>
      <TransportProvider transport={transport}>
        <LinkProvider component={RouterLink}>
          <Outlet />
        </LinkProvider>
      </TransportProvider>
    </I18nProvider>
  );
}
