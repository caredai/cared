// Lightweight ICU MessageFormat subset runtime and Intl-based formatters,
// modeled after tanvo's zero-dependency i18n layer.
// Messages support plain text, {name} interpolation, and one top-level
// {count, plural, ...} block using # for the localized count.
import { createContext, type ReactNode, useContext, useMemo } from "react";
import type { Locale, MessageKey, Messages } from "./strings/index.ts";

export type { Locale, MessageKey, Messages };

/** Arguments passed to a translated message. */
export type Args = Record<string, string | number>;

type Part = string | { arg: string } | { count: true };
type Parsed = { parts: Part[] } | { plural: string; before: Part[]; forms: Record<string, Part[]>; after: Part[] };

function closing(s: string, start: number): number {
  let depth = 0;
  for (let i = start; i < s.length; i++) {
    if (s[i] === "{") depth++;
    else if (s[i] === "}" && --depth === 0) return i;
  }
  throw new Error(`unbalanced braces in ${JSON.stringify(s)}`);
}

function parts(s: string, inPlural: boolean): Part[] {
  const out: Part[] = [];
  let text = "";
  for (let i = 0; i < s.length; i++) {
    const c = s[i];
    if (c === "{") {
      const end = closing(s, i);
      if (text) out.push(text);
      text = "";
      out.push({ arg: s.slice(i + 1, end).trim() });
      i = end;
    } else if (c === "#" && inPlural) {
      if (text) out.push(text);
      text = "";
      out.push({ count: true });
    } else if (c === "'" && s[i + 1] === "'") {
      text += "'";
      i++;
    } else {
      text += c;
    }
  }
  if (text) out.push(text);
  return out;
}

function parse(s: string): Parsed {
  const m = /\{\s*(\w+)\s*,\s*plural\s*,/.exec(s);
  if (!m) return { parts: parts(s, false) };
  const start = m.index;
  const end = closing(s, start);
  const forms: Record<string, Part[]> = {};
  const body = s.slice(start + m[0].length, end);
  for (let i = 0; i < body.length; ) {
    const fm = /^\s*([=\w]+)\s*\{/.exec(body.slice(i));
    if (!fm) break;
    const open = i + fm[0].length - 1;
    const close = closing(body, open);
    forms[fm[1]] = parts(body.slice(open + 1, close), true);
    i = close + 1;
  }
  return { plural: m[1], before: parts(s.slice(0, start), false), forms, after: parts(s.slice(end + 1), false) };
}

const cache = new Map<string, Parsed>();

/** Formats an ICU subset message for the given locale and arguments. */
export function formatMessage(locale: string, text: string, args: Args = {}): string {
  let parsed = cache.get(text);
  if (!parsed) {
    parsed = parse(text);
    cache.set(text, parsed);
  }
  const render = (ps: Part[], count?: number) =>
    ps
      .map((p) => {
        if (typeof p === "string") return p;
        if ("count" in p) return new Intl.NumberFormat(locale).format(count ?? 0);
        const v = args[p.arg];
        return v === undefined ? `{${p.arg}}` : typeof v === "number" ? new Intl.NumberFormat(locale).format(v) : v;
      })
      .join("");
  if ("parts" in parsed) return render(parsed.parts);
  const count = Number(args[parsed.plural] ?? 0);
  const form =
    parsed.forms[`=${count}`] ?? parsed.forms[new Intl.PluralRules(locale).select(count)] ?? parsed.forms.other;
  return render(parsed.before) + render(form ?? [], count) + render(parsed.after);
}

/** Active locale context provided to UI components. */
export interface I18n {
  locale: Locale;
  messages: Messages;
  timeZone?: string;
  setLocale?: (locale: Locale) => void;
}

const I18nContext = createContext<I18n | null>(null);

/** Provides locale, loaded messages, optional time zone, and locale switcher. */
export function I18nProvider({ value, children }: { value: I18n; children: ReactNode }) {
  return <I18nContext.Provider value={value}>{children}</I18nContext.Provider>;
}

/** Overrides the time zone for descendant date formatters. */
export function InTimeZone({ timeZone, children }: { timeZone: string | undefined; children: ReactNode }) {
  const outer = useI18n();
  const value = useMemo(() => (timeZone ? { ...outer, timeZone } : outer), [outer, timeZone]);
  return <I18nContext.Provider value={value}>{children}</I18nContext.Provider>;
}

/** Returns the current i18n context. */
export function useI18n(): I18n {
  const v = useContext(I18nContext);
  if (!v) throw new Error("useI18n outside I18nProvider");
  return v;
}

/** Translation function for a typed message key. */
export type T = (key: MessageKey, args?: Args) => string;

/** Returns the translation function for the active locale. */
export function useT(): T {
  const { locale, messages } = useI18n();
  return useMemo(
    () => (key: MessageKey, args?: Args) => formatMessage(locale, messages[key] ?? key, args),
    [locale, messages],
  );
}

/** Locale-aware Intl formatters. */
export type Format = ReturnType<typeof formatters>;

function formatters(locale: string, timeZone?: string) {
  const fmtCache = new Map<string, Intl.NumberFormat | Intl.DateTimeFormat>();
  const nf = (key: string, opts: Intl.NumberFormatOptions) => {
    let f = fmtCache.get(key) as Intl.NumberFormat | undefined;
    if (!f) {
      f = new Intl.NumberFormat(locale, opts);
      fmtCache.set(key, f);
    }
    return f;
  };
  const df = (key: string, opts: Intl.DateTimeFormatOptions) => {
    let f = fmtCache.get(key) as Intl.DateTimeFormat | undefined;
    if (!f) {
      f = new Intl.DateTimeFormat(locale, { timeZone, ...opts });
      fmtCache.set(key, f);
    }
    return f;
  };
  type Decimal = string | number | bigint;
  const num = (v: Decimal) => (typeof v === "string" ? (v as `${number}`) : v);
  return {
    number(v: Decimal, digits?: number) {
      return nf(`n${digits}`, { maximumFractionDigits: digits ?? 20 }).format(num(v));
    },
    percent(v: Decimal, digits = 2) {
      return nf(`p${digits}`, { style: "percent", maximumFractionDigits: digits }).format(num(v));
    },
    date(d: Date | string, style: "medium" | "long" | "short" = "medium") {
      if (typeof d === "string") {
        const [y, m, day] = d.split("-").map(Number);
        return new Intl.DateTimeFormat(locale, { dateStyle: style, timeZone: "UTC" }).format(Date.UTC(y, m - 1, day));
      }
      return df(`d${style}`, { dateStyle: style }).format(d);
    },
    dateTime(d: Date) {
      return df("dt", { dateStyle: "medium", timeStyle: "short" }).format(d);
    },
    relative(d: Date, now = new Date()) {
      const s = (d.getTime() - now.getTime()) / 1000;
      const rtf = new Intl.RelativeTimeFormat(locale, { numeric: "auto" });
      const steps: [Intl.RelativeTimeFormatUnit, number][] = [
        ["year", 31536000],
        ["month", 2592000],
        ["week", 604800],
        ["day", 86400],
        ["hour", 3600],
        ["minute", 60],
      ];
      for (const [unit, secs] of steps) if (Math.abs(s) >= secs) return rtf.format(Math.round(s / secs), unit);
      return rtf.format(Math.round(s), "second");
    },
    displayName(type: "currency" | "region" | "language", code: string) {
      try {
        return new Intl.DisplayNames(locale, { type }).of(code) ?? code;
      } catch {
        return code;
      }
    },
  };
}

/** Returns memoized Intl formatters for the active locale and time zone. */
export function useFormat(): Format {
  const { locale, timeZone } = useI18n();
  return useMemo(() => formatters(locale, timeZone), [locale, timeZone]);
}
