import { Button } from "@cloudflare/kumo";
import { TranslateIcon } from "@phosphor-icons/react";
import { useI18n, useT } from "./i18n.tsx";

export function LanguageToggle() {
  const { locale, setLocale } = useI18n();
  const t = useT();
  const next = locale === "zh" ? "en" : "zh";

  return (
    <Button
      type="button"
      variant="ghost"
      size="sm"
      onClick={() => setLocale?.(next)}
      aria-label={t("nav.switchLanguage")}
      title={t("nav.switchLanguage")}
    >
      <TranslateIcon size={15} />
      <span className="text-xs font-medium">{locale === "zh" ? "EN" : "中文"}</span>
    </Button>
  );
}
