# Cared 设计规范

> [English](design.md) | 简体中文

> 本文档定义 Cared Web 控制台与官网（`apps/web` 与 `libs/ui`）的视觉风格、色彩 Token、排版、布局、组件约定与无障碍标准。

---

## 1. 设计理念

Cared 的界面融合了两个明确的设计方向：

1. **Cloudflare 风格的控制台信息架构**：常驻且随上下文切换的左侧导航栏、紧凑的顶部栏（含快速 Organization / Account 切换器），以及面向基础设施运维的高信息密度表格。
2. **Vercel 风格的黑白高对比单色视觉语言**：纯无彩度中性表面层次、浅色模式下利落的近黑主强调色（深色模式下自动反转为近白），以及克制的语义状态色（仅用于真实业务状态：成功、警告、危险、提示）。

所有基础组件均构建在 `@cloudflare/kumo`（封装 Base UI 原语）与 `@phosphor-icons/react` 之上，使用 Tailwind CSS v4 编排样式。Cared 的主题层集中定义在 [libs/ui/src/styles.css](../libs/ui/src/styles.css)，通过 `@cared/ui` 在所有前端包之间共享。

---

## 2. 色彩体系与语义 Token

### 2.1 语义 Token 优先原则

组件中**严禁**使用 Tailwind 原始色板类名（如 `bg-blue-500`、`text-gray-600`、`border-zinc-200`、`bg-orange-500`），也**严禁**手写 `dark:` 变体。所有表面、文本、边框和焦点环都必须使用 Kumo 语义 Token，通过 `<html>` 上的 `data-mode` 自动适配明暗模式。

### 2.2 表面层级

| 角色 | Token | 浅色模式 | 深色模式 | 典型用途 |
| :--- | :--- | :--- | :--- | :--- |
| 页面画布 | `bg-kumo-canvas` | `oklch(98.75% 0 0)` | `oklch(10% 0 0)` | 应用根背景 |
| 抬升框架 | `bg-kumo-elevated` | `oklch(98% 0 0)` | `oklch(12% 0 0)` | 顶部栏、左侧导航栏 |
| 主卡片 / 面板 | `bg-kumo-base` | `#ffffff` | `oklch(17% 0 0)` | 卡片、表格、弹窗、浮层 |
| 内凹区域 | `bg-kumo-recessed` | `oklch(96% 0 0)` | `oklch(15% 0 0)` | 代码块、内嵌容器 |
| 交互底色 | `bg-kumo-tint` | `oklch(97% 0 0)` | `oklch(26.9% 0 0)` | Hover 态、当前导航项、选中标签 |
| 高对比块 | `bg-kumo-contrast` | `oklch(8.5% 0 0)` | `oklch(98.5% 0 0)` | Tooltip、反色徽章 |

### 2.3 文本与边框层级

| 角色 | Token | 典型用途 |
| :--- | :--- | :--- |
| 主文本 | `text-kumo-default` | 正文、表格单元格、表单标签 |
| 强调文本 | `text-kumo-strong` | 标题、激活态标签、关键数值 |
| 次要文本 | `text-kumo-subtle` | 描述、元数据、时间戳、辅助说明 |
| 反色文本 | `text-kumo-inverse` | 位于 `bg-kumo-brand` 或 `bg-kumo-contrast` 上的文字/图标 |
| 细分隔线 | `border-kumo-hairline` | 区块分隔线、表格行分隔、侧边栏边界 |
| 控件边框 / 描边 | `border-kumo-line` / `ring-kumo-line` | 卡片、输入框、按钮、浮层 |
| 焦点环 | `ring-kumo-brand` / `ring-kumo-focus` | 键盘 `:focus-visible` 焦点指示 |

### 2.4 单色主品牌覆写

Kumo 默认内置了 Cloudflare 蓝色主色（`--color-kumo-brand`）和橙色品牌文本色（`--text-color-kumo-brand`）。Cared 在 [libs/ui/src/styles.css](../libs/ui/src/styles.css) 中将其覆写为 Vercel 风格的黑白高对比单色方案：

| Token | 浅色模式 | 深色模式 | 用途 |
| :--- | :--- | :--- | :--- |
| `--color-kumo-brand` | `oklch(17% 0 0)`（`#171717`） | `oklch(95% 0 0)`（`#ededed`） | 主操作按钮、品牌徽标、选中态边框 |
| `--color-kumo-brand-hover` | `oklch(28% 0 0)`（`#383838`） | `oklch(86% 0 0)`（`#d4d4d4`） | 主按钮 hover 状态 |
| `--text-color-kumo-brand` | `oklch(14.5% 0 0)` | `oklch(98.5% 0 0)` | 品牌图标与强调标识 |
| `--text-color-kumo-link` | `oklch(20.5% 0 0)` | `oklch(95% 0 0)` | 行内链接（配合 `hover:underline`） |

**实现约束（Tailwind v4 + LightningCSS + Kumo）：**

1. **必须同时覆写 `@theme` 与无层级的选择器**：Tailwind v4 会将 `@theme` Token 编译为无 `@layer` 包裹的 `:root, :host` 规则。依据 CSS Cascade Layers 规范，无层级规则优先级始终高于 `@layer base`。因此 `libs/ui/src/styles.css` 既在 `@theme` 中覆写 `--color-kumo-brand*` 与 `--text-color-kumo-*`（保证 `/50` 等透明度修饰符也解析为单色），也在文件末尾通过无层级的 `:root, [data-theme="kumo"]` 和 `[data-mode="dark"]` 块确保运行时切换生效。
2. **深色模式主按钮文字反转**：Kumo 的 `Button variant="primary"` 内部写死了 `!text-white`，并将 `--color-kumo-brand` 与白色混合作为高光与 hover 渐变。在深色模式下（`--color-kumo-brand` 为近白），`libs/ui/src/styles.css` 专门针对 `[data-mode="dark"] button[style*="--color-kumo-brand"]`（及 `a[...]`）将前景色反转为 `var(--text-color-kumo-inverse)` 并微调 hover 暗度；危险按钮引用的是 `--color-kumo-danger`，不受影响，仍保持红底白字。

### 2.5 语义状态色

状态色直接沿用 Kumo 默认语义 Token，仅用于表达真实状态，不作装饰：

| 语义 | 文本 Token | 表面 / 浅底 Token |
| :--- | :--- | :--- |
| 危险 / 删除 / 错误 | `text-kumo-danger` | `bg-kumo-danger`、`bg-kumo-danger-tint` |
| 成功 / 健康 / 启用 | `text-kumo-success` | `bg-kumo-success`、`bg-kumo-success-tint` |
| 警告 / 注意 | `text-kumo-warning` | `bg-kumo-warning`、`bg-kumo-warning-tint` |
| 提示 / 中性通知 | `text-kumo-info` | `bg-kumo-info`、`bg-kumo-info-tint` |

### 2.6 明暗模式切换

- 通过 `document.documentElement` 上的 `data-mode="light"` 或 `data-mode="dark"` 控制。
- 用户选择持久化在 `localStorage` 中；首次访问时跟随系统 `prefers-color-scheme`。
- 控制台顶部栏提供一键明暗切换按钮。

---

## 3. 排版与间距

### 3.1 字号与字重

| 元素 | 类名 | 说明 |
| :--- | :--- | :--- |
| 页面标题（`h1`） | `text-lg font-semibold text-kumo-strong` | 句首大写（Sentence case）；每页仅一个 `h1` |
| 区块标题（`h2` / `h3`） | `text-base font-semibold text-kumo-strong` | 句首大写 |
| 正文与控件 | `text-base text-kumo-default` | Kumo 体系下为 `14px` |
| 元数据、说明、表头 | `text-xs text-kumo-subtle` | `12px`；不加宽字距 |
| 行内代码、ID、Slug、Token | `font-mono text-[0.9em]` | 略微缩小以对齐正文字高 |
| 数值与表格数字列 | `tabular-nums` | 避免数字变化导致列宽抖动 |

**排版铁律：**

- 所有标题、导航项、按钮与标签统一使用**句首大写（Sentence case）**，禁止全大写配 `tracking-wider`。
- 禁止使用 `font-bold`（`700`）——最大字重为 `font-semibold`（`600`）；标签、导航项、按钮使用 `font-medium`（`500`）。
- 禁止使用 `tracking-*` 字距工具类。

### 3.2 间距与层次

- **卡片视觉内边距**：卡片、面板与设置区块统一使用 `px-5 py-4`。
- **页面节奏**：主区块之间 `space-y-6`；卡片网格 `gap-4`；行内控件组 `gap-2` 或 `gap-3`。
- **边框与阴影**：禁止同时使用边框（`border`）和投影（`shadow-*`）。抬升/交互表面（卡片、浮层、按钮）使用 `ring ring-kumo-line`，平面结构分隔使用 `border border-kumo-hairline`。
- **Hover 反馈**：干脆利落、即时响应——禁止在 hover 上添加 `transition-colors`。

---

## 4. 信息架构与路由

### 4.1 双形态根路由

| 路由 | 未登录 | 已登录 |
| :--- | :--- | :--- |
| `/` | 官网首页（`HomePage`） | 控制台总览（Accounts 与 Organizations） |
| `/home` | 官网首页（`HomePage`） | 官网首页（`HomePage`） |
| `/auth/login`、`/auth/signup` | 登录 / 注册表单 | 重定向至 `/` |

### 4.2 控制台外壳与作用域层级

控制台（`ConsoleShell`）直接映射 [架构文档 §3.1](architecture.zh-CN.md) 定义的资源模型：

1. **全局总览（`/`）**：展示当前用户可访问的全部独立 Account 与隶属于 Organization 的 Account，以及 Organization 入口。
2. **Account 作用域（`/accounts/$accountId/*`）**：核心资源与计费边界——Overview、Members、Permission Groups、API Tokens、Audit Log、Settings。
3. **Organization 作用域（`/organizations/$orgId/*`）**：扁平多账号容器——Accounts、Members、Permission Groups、API Tokens、Audit Log、Settings。
4. **个人资料（`/profile/*`）**：个人身份、会话与用户级 API Token。

**导航规则：**

- 顶部栏包含 Cared 品牌标识、**上下文切换器**（`Popover`，列出独立 Accounts 与 Organizations）、明暗模式切换和用户菜单。
- 左侧边栏随当前作用域（总览、Account、Organization、Profile）自动切换，确保用户始终清楚当前所处的租户边界。

---

## 5. 组件与交互规范

### 5.1 组件归属

| 包 / 目录 | 归属内容 |
| :--- | :--- |
| `@cloudflare/kumo` | 所有标准控件的首选（`Button`、`Input`、`Select`、`Popover`、`Table`、`Dialog`、`DeleteResource`、`Field`、`Badge`、`Banner`、`Empty`、`Switch`、`Tabs`） |
| `libs/ui`（`@cared/ui`） | Cared 共享主题（`styles.css`），以及 Kumo 缺失的可复用基础/复合组件（基于 Kumo Token 与 `@cloudflare/kumo/primitives` Base UI 原语构建） |
| `apps/web/src/components` | 应用专属布局与领域视图（`ConsoleShell`、`HomePage`、`TokenManager` 等） |

### 5.2 标准交互模式

- **表单**：输入控件统一使用 Kumo `<Field>` 包裹，提供明确的标签、辅助说明与行内校验错误。
- **弹窗（Dialog）**：严禁使用 `{open && <Dialog />}` 条件渲染——始终保持组件挂载，通过 `open` 属性控制显隐，以保证退出过渡动画与焦点恢复正常工作。
- **危险操作**：统一使用 Kumo 的 `DeleteResource` 确认流程，或 `variant="destructive"` / `variant="secondary-destructive"` 配合显式确认。
- **表格**：使用 Kumo `<Table>`，表头采用 `text-xs text-kumo-subtle`，计数与时间列使用 `tabular-nums`，无数据时展示带主操作引导的 `<Empty>` 状态。
- **加载与反馈**：异步提交时向 `<Button>` 传递 `loading`；接口报错在触发该操作的表单或区块附近以行内错误提示条（`bg-kumo-danger-tint text-kumo-danger`）展示。
- **图标**：统一使用 `@phosphor-icons/react`（界面控件 `14px`–`18px`，空状态与特性卡片 `20px`+）。

---

## 6. 无障碍规范（a11y）

所有页面与组件在浅色和深色模式下均须满足 **WCAG 2.1 AA** 标准：

1. **对比度**：正文与界面文字 `>= 4.5:1`；大号文字与交互控件边框 `>= 3:1`。坚持使用 Kumo 语义 Token 与 Cared 已验证的单色覆写即可保证达标。
2. **键盘导航**：所有交互控件（含上下文切换器、菜单、弹窗、表格操作）均须支持 `Tab` / 方向键到达，并可通过 `Enter` / `Space` / `Escape` 操作。优先使用 Kumo / Base UI 原语，避免手写可点击 `<div>`。
3. **焦点可见性**：禁止在未提供替代样式的情况下移除焦点轮廓（统一使用 `focus-visible:ring-2 focus-visible:ring-kumo-brand`）。
4. **语义地标与标签**：合理使用 `<header>`、`<nav>`、`<main>`、`<section>`；纯图标按钮必须提供 `aria-label`；每个表单控件必须通过 `<Field>` 或 `htmlFor` 关联 `<label>`。

---

## 7. 本地开发与验证

- **基础依赖服务**通过 Docker Compose 启动（`docker compose -f deploy/compose/compose.yaml up -d`）；`cared-server` 与 `cared-web` 置于 `--profile app` 下，开发时默认不启容器。
- **前端开发**直接在宿主机运行 Vite HMR（`pnpm --filter @cared/web dev`）连接宿主机 `cared-server`，样式、布局与组件改动即时热更新。
- **提交前自动检查**：
  - `pnpm nx run-many -p ui,cared-web -t build test lint`（Biome 格式化与静态检查、TypeScript 严格类型检查、Vite 生产与 SSR 构建）。
  - 确认 `apps/web/src` 与 `libs/ui/src` 中不存在原始 Tailwind 颜色类名与 `dark:` 变体。
