import { formatMessage } from "@cared/ui/i18n";
import { loadMessages, locales, sourceLocale } from "@cared/ui/strings";
import { describe, expect, it } from "vitest";
import { alternateLinks, localizedPath, pathLocale } from "./locale-path.ts";
import { matchLocale, negotiateLocale } from "./prefs.ts";

describe("i18n catalogs & ICU formatting", () => {
  it("keeps 100% key parity across all locales", async () => {
    const base = await loadMessages[sourceLocale]();
    const baseKeys = Object.keys(base).sort();
    expect(baseKeys.length).toBeGreaterThan(0);

    for (const loc of locales) {
      const msgs = await loadMessages[loc]();
      expect(Object.keys(msgs).sort()).toEqual(baseKeys);
      for (const [key, val] of Object.entries(msgs)) {
        expect(val.trim().length, `${loc}:${key} should be non-empty`).toBeGreaterThan(0);
      }
    }
  });

  it("formats interpolation and plural rules", () => {
    expect(formatMessage("en", "Organizations ({count})", { count: 3 })).toBe("Organizations (3)");
    expect(formatMessage("en", "{count, plural, one {# child account} other {# child accounts}}", { count: 1 })).toBe(
      "1 child account",
    );
    expect(formatMessage("en", "{count, plural, one {# child account} other {# child accounts}}", { count: 4 })).toBe(
      "4 child accounts",
    );
    expect(formatMessage("zh", "{count, plural, other {# 个子账户}}", { count: 2 })).toBe("2 个子账户");
  });
});

describe("public /zh URL rewrite & hreflang", () => {
  it("parses /zh and /zh/home cleanly", () => {
    expect(pathLocale("/zh")).toEqual({ path: "/", locale: "zh" });
    expect(pathLocale("/zh/home")).toEqual({ path: "/home", locale: "zh" });
    expect(pathLocale("/home")).toEqual({ path: "/home", locale: "en" });
    expect(pathLocale("/")).toEqual({ path: "/" });
    expect(pathLocale("/accounts/123/settings")).toEqual({ path: "/accounts/123/settings" });
  });

  it("formats localized public paths", () => {
    expect(localizedPath("/", "zh")).toBe("/zh");
    expect(localizedPath("/home", "zh")).toBe("/zh/home");
    expect(localizedPath("/home", "en")).toBe("/home");
    expect(localizedPath("/accounts/123/settings", "zh")).toBe("/accounts/123/settings");
  });

  it("emits canonical + hreflang only for public pages", () => {
    const links = alternateLinks("/zh/home", "zh");
    expect(links).toEqual([
      { rel: "canonical", href: "https://cared.dev/zh/home" },
      { rel: "alternate", hrefLang: "en", href: "https://cared.dev/home" },
      { rel: "alternate", hrefLang: "zh", href: "https://cared.dev/zh/home" },
      { rel: "alternate", hrefLang: "x-default", href: "https://cared.dev/home" },
    ]);
    expect(alternateLinks("/accounts/123/settings", "zh")).toEqual([]);
  });

  it("negotiates BCP 47 language tags", () => {
    expect(matchLocale("zh-CN")).toBe("zh");
    expect(matchLocale("zh-Hans")).toBe("zh");
    expect(matchLocale("en-US")).toBe("en");
    expect(negotiateLocale(["fr-FR", "zh-CN", "en"])).toBe("zh");
    expect(negotiateLocale(["ja-JP"])).toBe("en");
  });
});
