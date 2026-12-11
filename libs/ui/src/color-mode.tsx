// The color mode: Kumo renders dark when an ancestor has data-mode="dark".
// ColorModeScript runs before the page paints and follows the system setting,
// so the server-rendered page does not flash light on a dark system.
const script = `(() => {
  const media = matchMedia("(prefers-color-scheme: dark)");
  const apply = () => { document.documentElement.dataset.mode = media.matches ? "dark" : "light"; };
  apply();
  media.addEventListener("change", apply);
})();`;

export function ColorModeScript() {
  // biome-ignore lint/security/noDangerouslySetInnerHtml: a fixed inline script, not user input.
  return <script dangerouslySetInnerHTML={{ __html: script }} />;
}
