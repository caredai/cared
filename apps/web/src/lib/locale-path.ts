import type { Locale } from "@cared/ui/strings";

/** Public site origin used for canonical and hreflang alternate links. */
export const SITE_ORIGIN = "https://cared.dev";

/** URL prefix for Chinese public pages; English public pages have no prefix. */
export const ZH_PREFIX = "/zh";

const PUBLIC_PATH = /^\/(?:|home)$/;

/** Reports whether a prefix-stripped path is a public SEO page. */
export const isPublicPath = (path: string): boolean => PUBLIC_PATH.test(path);

/**
 * Parses a URL pathname into its route path (without /zh) and explicit URL locale.
 * - `/zh` and `/zh/home` explicitly select `"zh"`.
 * - `/home` explicitly selects `"en"`.
 * - `/` and authenticated console routes defer to cookie / Accept-Language.
 */
export function pathLocale(pathname: string): { path: string; locale?: Locale } {
  const clean = pathname.split(/[?#]/)[0] || "/";
  if (clean === ZH_PREFIX || clean.startsWith(`${ZH_PREFIX}/`)) {
    const inner = clean.slice(ZH_PREFIX.length) || "/";
    if (isPublicPath(inner)) return { path: inner, locale: "zh" };
    return { path: clean };
  }
  if (clean === "/home") return { path: "/home", locale: "en" };
  return { path: clean };
}

/** Formats a public path for the target locale (`/zh` prefix for Chinese). */
export function localizedPath(path: string, locale: Locale): string {
  if (locale !== "zh" || !isPublicPath(path)) return path;
  return path === "/" ? ZH_PREFIX : `${ZH_PREFIX}${path}`;
}

/**
 * Generates canonical and hreflang alternate `<link>` descriptors for public pages.
 * Non-public console routes return an empty list.
 */
export function alternateLinks(path: string, locale: Locale): { rel: string; href: string; hrefLang?: string }[] {
  const clean = pathLocale(path).path;
  if (!isPublicPath(clean)) return [];
  const canonicalBase = clean === "/home" ? "/home" : "/";
  const enHref = `${SITE_ORIGIN}${localizedPath(canonicalBase, "en")}`;
  const zhHref = `${SITE_ORIGIN}${localizedPath(canonicalBase, "zh")}`;
  return [
    { rel: "canonical", href: locale === "zh" ? zhHref : enHref },
    { rel: "alternate", hrefLang: "en", href: enHref },
    { rel: "alternate", hrefLang: "zh", href: zhHref },
    { rel: "alternate", hrefLang: "x-default", href: enHref },
  ];
}

/** Tracks whether the current router instance rewrites public links with `/zh`. */
export interface RouterLanguage {
  zh: boolean;
}

export const routerLanguage = new WeakMap<object, RouterLanguage>();
