// The router of a request on the server, or of the browser.
import { QueryClient } from "@tanstack/react-query";
import { createRouter } from "@tanstack/react-router";
import { setupRouterSsrQueryIntegration } from "@tanstack/react-router-ssr-query";
import { isPublicPath, localizedPath, pathLocale, type RouterLanguage, routerLanguage } from "./lib/locale-path.ts";
import { routeTree } from "./routeTree.gen.ts";

export function getRouter() {
  const queryClient = new QueryClient();
  const language: RouterLanguage = { zh: false };
  const router = createRouter({
    routeTree,
    context: { queryClient },
    scrollRestoration: true,
    defaultPreload: "intent",
    // Public Chinese pages live at /zh and /zh/home; routes match without the prefix.
    rewrite: {
      input: ({ url }) => {
        const { path, locale } = pathLocale(url.pathname);
        if (locale) {
          language.zh = locale === "zh";
          url.pathname = path;
        }
        return url;
      },
      output: ({ url }) => {
        if (language.zh && isPublicPath(url.pathname)) {
          url.pathname = localizedPath(url.pathname, "zh");
        }
        return url;
      },
    },
  });
  routerLanguage.set(router, language);
  setupRouterSsrQueryIntegration({ router, queryClient });
  return router;
}

declare module "@tanstack/react-router" {
  interface Register {
    router: ReturnType<typeof getRouter>;
  }
}
