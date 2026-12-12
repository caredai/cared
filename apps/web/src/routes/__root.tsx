// The document of every page and the providers every page uses.
import { ColorModeScript } from "@cared/ui/color-mode";
import { TransportProvider } from "@connectrpc/connect-query";
import type { QueryClient } from "@tanstack/react-query";
import { createRootRouteWithContext, HeadContent, Outlet, Scripts } from "@tanstack/react-router";
import { type ReactNode, useMemo } from "react";
import { createTransport } from "~/lib/transport.ts";
import styles from "~/styles.css?url";

export const Route = createRootRouteWithContext<{ queryClient: QueryClient }>()({
  head: () => ({
    meta: [
      { charSet: "utf-8" },
      { name: "viewport", content: "width=device-width, initial-scale=1" },
      { title: "Cared" },
    ],
    links: [{ rel: "stylesheet", href: styles }],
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

function Root() {
  const transport = useMemo(createTransport, []);
  return (
    <TransportProvider transport={transport}>
      <Outlet />
    </TransportProvider>
  );
}
