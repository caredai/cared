// The document of every page and the providers every page uses.
import { ColorModeScript } from "@cared/ui/color-mode";
import { type LinkComponentProps, LinkProvider } from "@cloudflare/kumo";
import { TransportProvider } from "@connectrpc/connect-query";
import type { QueryClient } from "@tanstack/react-query";
import { createRootRouteWithContext, HeadContent, Link, Outlet, Scripts } from "@tanstack/react-router";
import { forwardRef, type ReactNode, useMemo } from "react";
import { createTransport } from "~/lib/transport.ts";
import styles from "~/styles.css?url";

export const Route = createRootRouteWithContext<{ queryClient: QueryClient }>()({
  head: () => ({
    meta: [
      { charSet: "utf-8" },
      { name: "viewport", content: "width=device-width, initial-scale=1" },
      { title: "Cared" },
      {
        name: "description",
        content: "Build, govern, and scale cloud applications from one control plane.",
      },
      { name: "theme-color", content: "#171717" },
      { property: "og:title", content: "Cared" },
      {
        property: "og:description",
        content: "Build, govern, and scale cloud applications from one control plane.",
      },
      { property: "og:type", content: "website" },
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
    ],
  }),
  shellComponent: Document,
  component: Root,
});

function Document({ children }: { children: ReactNode }) {
  return (
    // ColorModeScript sets data-mode before hydration, so React must not compare it.
    <html lang="en" suppressHydrationWarning>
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
  return (
    <TransportProvider transport={transport}>
      <LinkProvider component={RouterLink}>
        <Outlet />
      </LinkProvider>
    </TransportProvider>
  );
}
