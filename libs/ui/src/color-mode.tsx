import { Button } from "@cloudflare/kumo";
import { MoonIcon, SunIcon } from "@phosphor-icons/react";
import { useEffect, useState } from "react";

const STORAGE_KEY = "cared-color-mode";

// The color mode: Kumo renders dark when an ancestor has data-mode="dark".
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

export function ColorModeToggle() {
  const [mode, setMode] = useState<"light" | "dark" | null>(null);

  useEffect(() => {
    const current = document.documentElement.dataset.mode === "dark" ? "dark" : "light";
    setMode(current);
  }, []);

  const toggle = () => {
    const next = (document.documentElement.dataset.mode === "dark" ? "light" : "dark") as "light" | "dark";
    document.documentElement.dataset.mode = next;
    try {
      localStorage.setItem(STORAGE_KEY, next);
    } catch {
      // ignore storage errors in restricted contexts
    }
    setMode(next);
  };

  const isDark = mode === "dark";

  return (
    <Button
      type="button"
      variant="ghost"
      size="sm"
      shape="square"
      onClick={toggle}
      aria-label={isDark ? "Switch to light mode" : "Switch to dark mode"}
      title={isDark ? "Switch to light mode" : "Switch to dark mode"}
    >
      {isDark ? <SunIcon size={15} /> : <MoonIcon size={15} />}
    </Button>
  );
}
