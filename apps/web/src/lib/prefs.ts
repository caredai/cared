// User locale preferences stored in a cookie so SSR renders the exact language on first paint,
// with Accept-Language / navigator.languages negotiation as fallback (tanvo pattern).
import { type Locale, locales, sourceLocale } from "@cared/ui/strings";
import { createIsomorphicFn } from "@tanstack/react-start";
import { getRequest } from "@tanstack/react-start/server";
import { pathLocale } from "./locale-path.ts";

export const localeCookie = "cared_locale";
export const lastAccountCookie = "cared_last_account";

function readCookie(header: string | null | undefined, name: string): string | undefined {
  for (const part of (header ?? "").split(";")) {
    const i = part.indexOf("=");
    if (i > 0 && part.slice(0, i).trim() === name) {
      return decodeURIComponent(part.slice(i + 1).trim());
    }
  }
  return undefined;
}

/** Maps a BCP 47 tag to a supported locale ("en" | "zh"), if any. */
export function matchLocale(tag: string): Locale | undefined {
  const t = tag.trim().toLowerCase();
  if (!t) return undefined;
  const exact = locales.find((l) => l.toLowerCase() === t);
  if (exact) return exact;
  const base = t.split(/[-_]/)[0];
  return locales.find((l) => l.toLowerCase() === base);
}

/** Negotiates the best supported locale from a prioritized list of BCP 47 tags. */
export function negotiateLocale(languages: readonly string[]): Locale {
  for (const lang of languages) {
    const matched = matchLocale(lang);
    if (matched) return matched;
  }
  return sourceLocale;
}

function parseAcceptLanguage(header: string | null): string[] {
  return (header ?? "")
    .split(",")
    .map((part) => {
      const [tag, ...params] = part.trim().split(";");
      const q = params.map((p) => p.trim()).find((p) => p.startsWith("q="));
      return { tag, q: q ? Number(q.slice(2)) : 1 };
    })
    .filter((x) => x.tag && x.q > 0)
    .sort((a, b) => b.q - a.q)
    .map((x) => x.tag);
}

/** Reads the user's preferred locale from cookie or Accept-Language / navigator.languages. */
export const readPreferredLocale = createIsomorphicFn()
  .server((): Locale => {
    const request = getRequest();
    const fromCookie = matchLocale(readCookie(request.headers.get("cookie"), localeCookie) ?? "");
    return fromCookie ?? negotiateLocale(parseAcceptLanguage(request.headers.get("accept-language")));
  })
  .client((): Locale => {
    const fromCookie = matchLocale(readCookie(document.cookie, localeCookie) ?? "");
    return fromCookie ?? negotiateLocale([...navigator.languages]);
  });

/** Resolves the active locale for a location: explicit public URL prefix wins, else preference. */
export function resolvePageLocale(publicHref: string): Locale {
  return pathLocale(publicHref).locale ?? readPreferredLocale();
}

/** Persists the chosen locale in a cookie for one year. */
export function saveLocaleCookie(locale: Locale) {
  const secure = typeof location !== "undefined" && location.protocol === "https:" ? "; Secure" : "";
  // biome-ignore lint/suspicious/noDocumentCookie: SSR reads this plain preference cookie.
  document.cookie = `${localeCookie}=${encodeURIComponent(locale)}; Path=/; Max-Age=31536000; SameSite=Lax${secure}`;
}

/** Reads the last visited account ID from cookie (isomorphic for SSR and browser). */
export const readLastAccountId = createIsomorphicFn()
  .server((): string | undefined => {
    const request = getRequest();
    return readCookie(request.headers.get("cookie"), lastAccountCookie) || undefined;
  })
  .client((): string | undefined => readCookie(document.cookie, lastAccountCookie) || undefined);

/** Persists the last visited account ID in a cookie for one year. */
export function saveLastAccountCookie(accountId: string) {
  if (!accountId || typeof document === "undefined") return;
  const secure = typeof location !== "undefined" && location.protocol === "https:" ? "; Secure" : "";
  // biome-ignore lint/suspicious/noDocumentCookie: SSR and client read this plain preference cookie.
  document.cookie = `${lastAccountCookie}=${encodeURIComponent(accountId)}; Path=/; Max-Age=31536000; SameSite=Lax${secure}`;
}

/** Picks the last visited account if still accessible, otherwise falls back to the first account. */
export function pickActiveAccount<T extends { id: string }>(
  accounts: readonly T[],
  lastAccountId?: string,
): T | undefined {
  if (lastAccountId) {
    const found = accounts.find((a) => a.id === lastAccountId);
    if (found) return found;
  }
  return accounts[0];
}
