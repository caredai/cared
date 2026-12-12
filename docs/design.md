# Cared Design System

> English | [简体中文](design.zh-CN.md)

> This document defines the visual identity, color tokens, typography, layout, component conventions, and accessibility standards for Cared's web console and marketing site (`apps/web` and `libs/ui`).

---

## 1. Design Philosophy

Cared's interface combines two deliberate influences:

1. **Cloudflare-style console structure**: a persistent, scope-aware left sidebar, a compact top bar with a fast Organization / Account context switcher, and high-density operational tables designed for infrastructure workflows.
2. **Vercel-style monochrome high-contrast visual language**: pure achromatic neutral surfaces, crisp near-black primary accents in light mode that invert cleanly to near-white in dark mode, and restrained semantic colors reserved strictly for operational states (success, warning, danger, info).

All UI primitives are built on `@cloudflare/kumo` (which wraps Base UI primitives) and `@phosphor-icons/react`, styled with Tailwind CSS v4. Cared's theme layer lives in [libs/ui/src/styles.css](../libs/ui/src/styles.css) and is shared across every frontend package via `@cared/ui`.

---

## 2. Color System & Semantic Tokens

### 2.1 Token-First Rule

Components **never** use raw Tailwind palette utilities (such as `bg-blue-500`, `text-gray-600`, `border-zinc-200`, `bg-orange-500`) or `dark:` utility variants. Every surface, text, border, and focus ring uses Kumo's semantic tokens, which automatically adapt to light and dark modes via `data-mode` on `<html>`.

### 2.2 Surface Hierarchy

| Role | Token | Light Mode | Dark Mode | Typical Use |
| :--- | :--- | :--- | :--- | :--- |
| Page canvas | `bg-kumo-canvas` | `oklch(98.75% 0 0)` | `oklch(10% 0 0)` | Root app background |
| Elevated chrome | `bg-kumo-elevated` | `oklch(98% 0 0)` | `oklch(12% 0 0)` | Top header, side navigation |
| Primary card / panel | `bg-kumo-base` | `#ffffff` | `oklch(17% 0 0)` | Cards, tables, dialogs, popovers |
| Recessed area | `bg-kumo-recessed` | `oklch(96% 0 0)` | `oklch(15% 0 0)` | Code blocks, inset wells |
| Interactive tint | `bg-kumo-tint` | `oklch(97% 0 0)` | `oklch(26.9% 0 0)` | Hover states, active nav items, selected chips |
| High-contrast block | `bg-kumo-contrast` | `oklch(8.5% 0 0)` | `oklch(98.5% 0 0)` | Tooltips, inverted badges |

### 2.3 Text & Border Hierarchy

| Role | Token | Typical Use |
| :--- | :--- | :--- |
| Primary text | `text-kumo-default` | Body copy, table cells, form labels |
| Strong emphasis | `text-kumo-strong` | Headings, active labels, key metrics |
| Secondary text | `text-kumo-subtle` | Descriptions, metadata, timestamps, helper text |
| Inverse text | `text-kumo-inverse` | Text/icons on `bg-kumo-brand` or `bg-kumo-contrast` |
| Subtle divider | `border-kumo-hairline` | Section dividers, table rows, sidebar borders |
| Control border / ring | `border-kumo-line` / `ring-kumo-line` | Cards, inputs, buttons, popovers |
| Focus ring | `ring-kumo-brand` / `ring-kumo-focus` | Keyboard `:focus-visible` indicators |

### 2.4 Monochrome Brand Overrides

Kumo ships with Cloudflare's blue primary accent (`--color-kumo-brand`) and orange brand text (`--text-color-kumo-brand`). Cared overrides these in [libs/ui/src/styles.css](../libs/ui/src/styles.css) to achieve Vercel's monochrome high-contrast palette:

| Token | Light Mode | Dark Mode | Purpose |
| :--- | :--- | :--- | :--- |
| `--color-kumo-brand` | `oklch(17% 0 0)` (`#171717`) | `oklch(95% 0 0)` (`#ededed`) | Primary CTA buttons, brand badge, active borders |
| `--color-kumo-brand-hover` | `oklch(28% 0 0)` (`#383838`) | `oklch(86% 0 0)` (`#d4d4d4`) | Primary hover state |
| `--text-color-kumo-brand` | `oklch(14.5% 0 0)` | `oklch(98.5% 0 0)` | Brand icons and accent marks |
| `--text-color-kumo-link` | `oklch(20.5% 0 0)` | `oklch(95% 0 0)` | Inline links (paired with `hover:underline`) |

**Implementation constraints (Tailwind v4 + LightningCSS + Kumo):**

1. **Both `@theme` and unlayered overrides are required**: Tailwind v4 compiles `@theme` tokens into an unlayered `:root, :host` rule. Per CSS Cascade Layers, any unlayered rule beats `@layer base`. Therefore, `libs/ui/src/styles.css` overrides `--color-kumo-brand*` and `--text-color-kumo-*` inside `@theme` (so opacity modifiers such as `/50` resolve to monochrome) **and** in unlayered `:root, [data-theme="kumo"]` and `[data-mode="dark"]` blocks at the end of the stylesheet.
2. **Dark-mode primary button text inversion**: Kumo's `Button variant="primary"` hardcodes `!text-white` and mixes `--color-kumo-brand` with white for its top sheen and hover gradient. In dark mode (where `--color-kumo-brand` is near-white), `libs/ui/src/styles.css` targets `[data-mode="dark"] button[style*="--color-kumo-brand"]` (and `a[...]`) to invert foreground text to `var(--text-color-kumo-inverse)` and darken the hover state slightly. Destructive buttons reference `--color-kumo-danger` and remain untouched (red background with white text).

### 2.5 Semantic Status Colors

Status colors are inherited from Kumo without override and used strictly for meaning, never decoration:

| Meaning | Text Token | Surface / Tint Token |
| :--- | :--- | :--- |
| Danger / Destructive / Error | `text-kumo-danger` | `bg-kumo-danger`, `bg-kumo-danger-tint` |
| Success / Healthy / Active | `text-kumo-success` | `bg-kumo-success`, `bg-kumo-success-tint` |
| Warning / Attention | `text-kumo-warning` | `bg-kumo-warning`, `bg-kumo-warning-tint` |
| Info / Neutral notice | `text-kumo-info` | `bg-kumo-info`, `bg-kumo-info-tint` |

### 2.6 Light & Dark Mode

- Mode is controlled by `data-mode="light"` or `data-mode="dark"` on `document.documentElement`.
- User preference is stored in `localStorage`; on first visit, it follows `prefers-color-scheme`.
- A theme toggle is accessible in the top header of the console.

---

## 3. Typography & Spacing

### 3.1 Type Scale & Weights

| Element | Classes | Notes |
| :--- | :--- | :--- |
| Page title (`h1`) | `text-lg font-semibold text-kumo-strong` | Sentence case; one `h1` per view |
| Section heading (`h2` / `h3`) | `text-base font-semibold text-kumo-strong` | Sentence case |
| Body & controls | `text-base text-kumo-default` | `14px` in Kumo's scale |
| Metadata, captions, table headers | `text-xs text-kumo-subtle` | `12px`; no wide letter-spacing |
| Inline code, IDs, slugs, tokens | `font-mono text-[0.9em]` | Slightly scaled down to match prose x-height |
| Numeric / table columns | `tabular-nums` | Prevents horizontal jitter |

**Typography rules:**

- Use **sentence case** for all headings, navigation items, buttons, and labels (never ALL CAPS with `tracking-wider`).
- Never use `font-bold` (`700`) — `font-semibold` (`600`) is the maximum weight; `font-medium` (`500`) is used for labels, nav items, and buttons.
- Never use `tracking-*` utilities.

### 3.2 Spacing & Elevation

- **Optical card padding**: `px-5 py-4` for cards, panels, and settings sections.
- **Page rhythm**: `space-y-6` between major sections; `gap-4` for card grids; `gap-2` or `gap-3` for inline control groups.
- **Borders vs. shadows**: never combine a border (`border`) with a drop shadow (`shadow-*`). Use `ring ring-kumo-line` for elevated/interactive surfaces (cards, popovers, buttons) or `border border-kumo-hairline` for flat structural dividers.
- **Hover feedback**: crisp, instant state changes — do not add `transition-colors` on hover.

---

## 4. Information Architecture & Routing

### 4.1 Dual-Mode Root Route

| Route | Unauthenticated | Authenticated |
| :--- | :--- | :--- |
| `/` | Marketing homepage (`HomePage`) | Console overview (Accounts & Organizations) |
| `/home` | Marketing homepage (`HomePage`) | Marketing homepage (`HomePage`) |
| `/auth/login`, `/auth/signup` | Authentication forms | Redirects to `/` |

### 4.2 Console Shell & Context Hierarchy

The console (`ConsoleShell`) reflects Cared's resource model defined in [Architecture §3.1](architecture.md):

1. **Global Overview (`/`)**: lists all Standalone Accounts and Organization-owned Accounts accessible to the user, plus quick entry into Organizations.
2. **Account Scope (`/accounts/$accountId/*`)**: the primary resource and billing boundary — Overview, Members, Permission Groups, API Tokens, Audit Log, Settings.
3. **Organization Scope (`/organizations/$orgId/*`)**: flat multi-account umbrella — Accounts, Members, Permission Groups, API Tokens, Audit Log, Settings.
4. **User Profile (`/profile/*`)**: personal identity, sessions, and user-scoped API tokens.

**Navigation rules:**

- The top header contains the Cared brand mark, the **Context Switcher** (`Popover` listing Standalone Accounts and Organizations), theme toggle, and user menu.
- The left sidebar adapts automatically to the active scope (Overview, Account, Organization, or Profile) so users always know which tenant boundary they are operating in.

---

## 5. Component & Interaction Conventions

### 5.1 Component Placement

| Package / Directory | What Belongs Here |
| :--- | :--- |
| `@cloudflare/kumo` | First choice for all standard controls (`Button`, `Input`, `Select`, `Popover`, `Table`, `Dialog`, `DeleteResource`, `Field`, `Badge`, `Banner`, `Empty`, `Switch`, `Tabs`) |
| `libs/ui` (`@cared/ui`) | Shared Cared theme (`styles.css`) and reusable primitives/composites Kumo does not provide, built on Kumo tokens and `@cloudflare/kumo/primitives` (Base UI) |
| `apps/web/src/components` | Application-specific layout and domain views (`ConsoleShell`, `HomePage`, `TokenManager`, etc.) |

### 5.2 Standard Interaction Patterns

- **Forms**: wrap inputs in Kumo `<Field>` with explicit labels, helper descriptions, and inline validation errors.
- **Dialogs & Modals**: never conditionally mount dialogs with `{open && <Dialog />}` — keep the component mounted and control visibility via the `open` prop so exit transitions and focus restoration work reliably.
- **Destructive Actions**: always use Kumo's `DeleteResource` confirmation flow or `variant="destructive"` / `variant="secondary-destructive"` with explicit user confirmation.
- **Tables**: use Kumo `<Table>` with `text-xs text-kumo-subtle` headers, `tabular-nums` for counts/dates, and an `<Empty>` state with a primary action when the list has zero rows.
- **Loading & Feedback**: pass `loading` to `<Button>` during async mutations; display API errors in an inline error banner (`bg-kumo-danger-tint text-kumo-danger`) near the form or action that failed.
- **Icons**: use `@phosphor-icons/react` (`14px`–`18px` for UI controls, `20px`+ for empty states and feature headers).

---

## 6. Accessibility (a11y)

Every page and component must meet **WCAG 2.1 AA** in both light and dark modes:

1. **Contrast**: body and UI text `>= 4.5:1`; large text and interactive control borders `>= 3:1`. Using Kumo's semantic tokens and Cared's tested monochrome overrides guarantees compliance.
2. **Keyboard Navigation**: every interactive control (including context switchers, menus, dialogs, and table actions) must be reachable via `Tab` / arrow keys and operable via `Enter` / `Space` / `Escape`. Prefer Kumo / Base UI primitives over custom `<div>` click handlers.
3. **Focus Visibility**: never remove focus outlines without a visible replacement (`focus-visible:ring-2 focus-visible:ring-kumo-brand`).
4. **Landmarks & Labels**: use semantic `<header>`, `<nav>`, `<main>`, and `<section>` elements; every icon-only button must carry an explicit `aria-label`; every form control must be associated with a `<label>` (via `<Field>` or `htmlFor`).

---

## 7. Local Development & Verification

- **Backing services** run via Docker Compose (`docker compose -f deploy/compose/compose.yaml up -d`); `cared-server` and `cared-web` are gated behind `--profile app` so they do not start in containers by default.
- **Frontend development** runs directly on the host with Vite HMR (`pnpm --filter @cared/web dev`) against a host `cared-server`, enabling instant feedback for theme, layout, and component changes.
- **Automated checks** before every commit:
  - `pnpm nx run-many -p ui,cared-web -t build test lint` (Biome formatting/linting, TypeScript strict check, Vite production + SSR build).
  - Verify zero raw Tailwind color utilities and zero `dark:` classes in `apps/web/src` and `libs/ui/src`.
