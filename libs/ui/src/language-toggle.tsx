import { Button, Popover } from "@cloudflare/kumo";
import { CheckIcon, GlobeIcon } from "@phosphor-icons/react";
import { useState } from "react";
import { useI18n, useT } from "./i18n.tsx";
import { type Locale, locales } from "./strings/index.ts";

export const LOCALE_NAMES: Record<Locale, string> = {
  en: "English",
  zh: "简体中文",
};

/** Header language selector (greatacademy style): globe button opening a language picker menu. */
export function LanguageSelect() {
  const { locale, setLocale } = useI18n();
  const t = useT();
  const [open, setOpen] = useState(false);

  return (
    <Popover open={open} onOpenChange={setOpen}>
      <Popover.Trigger
        render={
          <Button
            type="button"
            variant="ghost"
            size="sm"
            shape="square"
            aria-label={t("nav.language")}
            title={t("nav.language")}
          >
            <GlobeIcon size={16} />
          </Button>
        }
      />
      <Popover.Content side="bottom" align="end" sideOffset={6} className="w-36 p-1">
        {locales.map((loc) => {
          const active = locale === loc;
          return (
            <button
              key={loc}
              type="button"
              lang={loc}
              onClick={() => {
                setLocale?.(loc);
                setOpen(false);
              }}
              className={`flex w-full items-center justify-between gap-2 rounded-md px-2.5 py-1.5 text-left text-sm focus-visible:outline-2 focus-visible:outline-kumo-focus ${
                active
                  ? "bg-kumo-tint font-medium text-kumo-default"
                  : "text-kumo-subtle hover:bg-kumo-tint hover:text-kumo-default"
              }`}
            >
              <span>{LOCALE_NAMES[loc]}</span>
              {active && <CheckIcon size={13} className="text-kumo-brand" />}
            </button>
          );
        })}
      </Popover.Content>
    </Popover>
  );
}
