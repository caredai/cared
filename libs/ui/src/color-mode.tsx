import { Button, Popover } from "@cloudflare/kumo";
import { CheckIcon, MonitorIcon, MoonIcon, SunIcon } from "@phosphor-icons/react";
import { useEffect, useState, useSyncExternalStore } from "react";
import { useT } from "./i18n.tsx";

export const THEMES = ["system", "light", "dark"] as const;
export type Theme = (typeof THEMES)[number];

const STORAGE_KEY = "cared-color-mode";

const listeners = new Set<() => void>();
let currentTheme: Theme | undefined;

function readStoredTheme(): Theme {
  if (typeof window === "undefined") return "system";
  try {
    const v = localStorage.getItem(STORAGE_KEY);
    if (v === "light" || v === "dark" || v === "system") return v;
  } catch {
    // ignore restricted storage
  }
  return "system";
}

function applyThemeToDocument(theme: Theme) {
  if (typeof document === "undefined") return;
  const resolved =
    theme === "system" ? (window.matchMedia("(prefers-color-scheme: dark)").matches ? "dark" : "light") : theme;
  document.documentElement.dataset.mode = resolved;
}

export function setColorMode(theme: Theme) {
  currentTheme = theme;
  try {
    if (theme === "system") localStorage.removeItem(STORAGE_KEY);
    else localStorage.setItem(STORAGE_KEY, theme);
  } catch {
    // ignore restricted storage
  }
  applyThemeToDocument(theme);
  for (const listener of listeners) listener();
}

function subscribe(listener: () => void) {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

function getSnapshot(): Theme {
  currentTheme ??= readStoredTheme();
  return currentTheme;
}

export function useColorMode(): { theme: Theme; setTheme: (t: Theme) => void } {
  const theme = useSyncExternalStore(subscribe, getSnapshot, (): Theme => "system");

  useEffect(() => {
    const media = window.matchMedia("(prefers-color-scheme: dark)");
    const onChange = () => {
      if (getSnapshot() === "system") applyThemeToDocument("system");
    };
    media.addEventListener("change", onChange);
    return () => media.removeEventListener("change", onChange);
  }, []);

  return { theme, setTheme: setColorMode };
}

// ColorModeScript runs before the page paints, honoring saved preference first
// and falling back to prefers-color-scheme so SSR never flashes the wrong mode.
const script = `(() => {
  const media = matchMedia("(prefers-color-scheme: dark)");
  const readSaved = () => {
    try {
      const v = localStorage.getItem(${JSON.stringify(STORAGE_KEY)});
      return v === "dark" || v === "light" ? v : null;
    } catch {
      return null;
    }
  };
  const apply = () => {
    const saved = readSaved();
    document.documentElement.dataset.mode = saved ?? (media.matches ? "dark" : "light");
  };
  apply();
  media.addEventListener("change", () => {
    if (!readSaved()) apply();
  });
})();`;

export function ColorModeScript() {
  // biome-ignore lint/security/noDangerouslySetInnerHtml: a fixed inline script, not user input.
  return <script dangerouslySetInnerHTML={{ __html: script }} />;
}

function ThemeGlyph({ theme, size = 15 }: { theme: Theme; size?: number }) {
  if (theme === "light") return <SunIcon size={size} />;
  if (theme === "dark") return <MoonIcon size={size} />;
  return <MonitorIcon size={size} />;
}

/** Header theme selector (greatacademy style): icon button opening System / Light / Dark menu. */
export function ThemeSelect() {
  const t = useT();
  const { theme, setTheme } = useColorMode();
  const [open, setOpen] = useState(false);

  const labels: Record<Theme, string> = {
    system: t("nav.themeSystem"),
    light: t("nav.themeLight"),
    dark: t("nav.themeDark"),
  };

  return (
    <Popover open={open} onOpenChange={setOpen}>
      <Popover.Trigger
        render={
          <Button
            type="button"
            variant="ghost"
            size="sm"
            shape="square"
            aria-label={t("nav.theme")}
            title={t("nav.theme")}
          >
            <ThemeGlyph theme={theme} size={16} />
          </Button>
        }
      />
      <Popover.Content side="bottom" align="end" sideOffset={6} className="w-36 p-1">
        {THEMES.map((item) => {
          const active = theme === item;
          return (
            <button
              key={item}
              type="button"
              onClick={() => {
                setTheme(item);
                setOpen(false);
              }}
              className={`flex w-full items-center gap-2 rounded-md px-2.5 py-1.5 text-left text-sm focus-visible:outline-2 focus-visible:outline-kumo-focus ${
                active
                  ? "bg-kumo-tint font-medium text-kumo-default"
                  : "text-kumo-subtle hover:bg-kumo-tint hover:text-kumo-default"
              }`}
            >
              <ThemeGlyph theme={item} size={15} />
              <span className="flex-1">{labels[item]}</span>
              {active && <CheckIcon size={13} className="text-kumo-brand" />}
            </button>
          );
        })}
      </Popover.Content>
    </Popover>
  );
}

/** Compact 3-way segmented System / Light / Dark toggle for inside the account menu. */
export function ThemeButtons() {
  const t = useT();
  const { theme, setTheme } = useColorMode();

  const labels: Record<Theme, string> = {
    system: t("nav.themeSystem"),
    light: t("nav.themeLight"),
    dark: t("nav.themeDark"),
  };

  return (
    <fieldset
      aria-label={t("nav.theme")}
      className="flex shrink-0 items-center rounded-md border border-kumo-hairline bg-kumo-canvas p-0.5"
    >
      {THEMES.map((item) => {
        const active = theme === item;
        return (
          <button
            key={item}
            type="button"
            aria-pressed={active}
            aria-label={labels[item]}
            title={labels[item]}
            onClick={() => setTheme(item)}
            className={`rounded p-1 focus-visible:outline-2 focus-visible:outline-kumo-focus ${
              active ? "bg-kumo-base text-kumo-default ring ring-kumo-line" : "text-kumo-subtle hover:text-kumo-default"
            }`}
          >
            <ThemeGlyph theme={item} size={14} />
          </button>
        );
      })}
    </fieldset>
  );
}
