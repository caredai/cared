import type enAuth from "./en/auth.json";
import type enCommon from "./en/common.json";
import type enConsole from "./en/console.json";
import type enHome from "./en/home.json";
import type enNav from "./en/nav.json";

export const locales = ["en", "zh"] as const;
export const sourceLocale = "en" as const;

export type Locale = (typeof locales)[number];

export type MessageKey =
  | keyof typeof enCommon
  | keyof typeof enNav
  | keyof typeof enHome
  | keyof typeof enAuth
  | keyof typeof enConsole;

export type Messages = Record<MessageKey, string>;

/** Dynamic per-locale message loaders so Vite code-splits each language bundle. */
export const loadMessages: Record<Locale, () => Promise<Messages>> = {
  en: async () => {
    const [common, nav, home, auth, consoleArea] = await Promise.all([
      import("./en/common.json"),
      import("./en/nav.json"),
      import("./en/home.json"),
      import("./en/auth.json"),
      import("./en/console.json"),
    ]);
    return {
      ...common.default,
      ...nav.default,
      ...home.default,
      ...auth.default,
      ...consoleArea.default,
    };
  },
  zh: async () => {
    const [common, nav, home, auth, consoleArea] = await Promise.all([
      import("./zh/common.json"),
      import("./zh/nav.json"),
      import("./zh/home.json"),
      import("./zh/auth.json"),
      import("./zh/console.json"),
    ]);
    return {
      ...common.default,
      ...nav.default,
      ...home.default,
      ...auth.default,
      ...consoleArea.default,
    };
  },
};
