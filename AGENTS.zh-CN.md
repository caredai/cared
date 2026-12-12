# AGENTS.md

> [English](AGENTS.md) | 简体中文

本文件是给 AI 编码代理与贡献者的仓库工作指南。设计细节见 [docs/architecture.zh-CN.md](docs/architecture.zh-CN.md)；两者冲突时以架构文档为准，并修正本文件。

## 常用命令

工具版本由 `mise.toml` 锁定。

```bash
mise install                                             # 安装工具链
pnpm install                                             # 安装 Nx 与 TS 依赖
pnpm nx run-many -t build test lint tidy-check buf-lint  # 检查全部
pnpm nx affected -t build test lint tidy-check buf-lint  # 只检查受影响项目
pnpm nx show projects                                    # app 为 cared-<目录名>（cared-edge），lib 为 <目录名>（edge）
pnpm nx run proto:generate                               # 修改 .proto 后重新生成代码
```

每个 Go 模块都可脱离 Nx 使用：`cd libs/core && go test ./...`。

## Go 约定

* 模块路径为 `github.com/caredai/cared/<dir>`；新模块需加入 `go.work`，仓库内依赖在 `go.mod` 中用 `v0.0.0` + `replace` 指向相对路径（`tidy-check` 以 `GOWORK=off` 运行）。
* 遵守架构文档 §4.2 的依赖方向（depguard 强制）：apps 互不导入；数据面（edge、agent）不导入 store、jobs；`core` 不导入仓库内模块。
* 二进制要求 `CGO_ENABLED=0`；agent 通过 API 与可执行文件驱动 containerd 和 gVisor，从不经由 cgo。
* 错误用 `%w` 包装；日志用 `log/slog`；库只依赖 OpenTelemetry API。控制面 metrics 不得携带 `account_id`、`project_id`、`deployment_id` 等高基数标签。
* 显式 SQL、不用 ORM：修改 `libs/store` 的 Atlas schema 后，生成版本化迁移并运行 `sqlc generate`，将生成结果一并提交。依赖外部服务（PostgreSQL、Kratos、SpiceDB 等）的测试通过环境变量触发，确保默认 `go test ./...` 在任意环境均可运行。
* 本地开发与集成测试统一使用 **Docker Compose**（`deploy/compose/compose.yaml`）启动基础依赖服务，不使用 Kubernetes。默认不启动 `cared-server` 与 `cared-web` 容器（置于 `--profile app` 按需启用）；开发期间直接在宿主机运行它们以便快速迭代与热更新。
* 不要在服务端启动代码或前端界面中写死或自动写入 seed / 演示数据；应编写独立的 seed 工具（如 `apps/server/cmd/cared-seed`），以便随时按需向 PostgreSQL、Kratos、SpiceDB 等填充测试数据。

## TypeScript 约定

* 包名 `@cared/<name>`，Nx 项目名在 `package.json` 的 `nx.name` 中声明，遵循同样的规则（app 为 `cared-<目录名>`，lib 与 package 为 `<目录名>`），且不得与 Go 项目重名。
* 格式化与 lint 使用 Biome（`pnpm exec biome check --write .`）；类型检查使用 `tsc -p tsconfig.json`。
* API 调用只经由 `@cared/proto` 生成的类型与 connect-es / connect-query，不手写 fetch。
* 使用 Kumo（`@cloudflare/kumo`）的组件、语义化 Tailwind token（`bg-kumo-canvas`、`bg-kumo-base`、`bg-kumo-elevated`、`bg-kumo-brand`、`text-kumo-default`、`text-kumo-subtle`、`border-kumo-hairline`、`border-kumo-line` 等）与 Phosphor 图标；Kumo 缺少的组件加入 `libs/ui`（`@cared/ui`），基于 Kumo 的 token 与 `@cloudflare/kumo/primitives` 中的 Base UI 原语实现。
* 遵守 Cared 设计规范（[docs/design.zh-CN.md](docs/design.zh-CN.md)）与 Kumo 的色彩、可访问性与设计规范（`.agents/skills/kumo-design/SKILL.md`）：禁止使用原始 Tailwind 色值（如 `bg-orange-500`、`text-red-600`）与 `dark:` 变体（语义 token 通过 `data-mode` 与 `light-dark()` 自动适配）；正文用 14px（Kumo 的 `text-base`）、标题句首大写、禁用 `tracking-*`、禁用 `font-bold`、悬停禁用 `transition-colors`、禁止边框与阴影混用（改用 `ring ring-kumo-line`）、卡片采用 `px-5 py-4` 视觉对齐留白、行内等宽字体使用 `text-[0.9em]`、禁止条件渲染弹窗（使用 `open` 属性）。优先使用 Kumo 原生组件（`Popover`、`Table`、`DeleteResource`、`Field`、`Select`）以保障键盘导航与焦点管理。

## 契约

* `libs/proto` 是所有 API 与进程间边界的唯一事实来源；先改契约，再改实现。
* 生成代码（`libs/proto/gen`、`descriptor`）随提交入库，CI 会检查其是否最新。

## 正式发版前的兼容性

* 在正式发布版本之前，cared 的所有设计与实现均**不需要考虑历史兼容**——契约、schema、API 与代码均可直接做干净的重构，不保留过渡兼容层或旧路径。
* 开发期间的数据库迁移历史可以保留，在正式发版时合并为单个初始迁移。

## 文档

* **双语同步。** 文档以英文写在 `*.md` 中；每篇都有简体中文对照版 `*.zh-CN.md`，在标题下方的语言切换行互相链接，并保持**相同的标题结构**（标题数量与顺序）、表格、链接与代码块。修改文档时在同一次提交中同时更新两个版本；以英文版为准。
* 使用绝对日期（`YYYY-MM-DD`），不要使用“最近”“下个月”；对照上游仓库或规范核实的事实应注明核实日期（必要时附 commit/tag）。
* 不要为迁就 cared 的设计而修改 `docs/research/**`——调研文档只客观记录外部平台的做法；cared 自身的设计决策写在 `docs/architecture.zh-CN.md` 等设计文档中。

## Git 与安全

* **每个逻辑检查点主动 commit**，无需等待询问（例如完成文档修改、一个可构建通过的功能或修复）。**未经要求不要 push。**
* **直接在 `main` 上提交**，不为本仓库创建 feature branch 或 pull request。
* **禁止 `Co-Authored-By:` trailer**，也不要在 commit message 或描述中添加任何 AI / 工具署名行；此规则覆盖工具的默认行为。
* commit message 使用 Conventional Commits（如 `feat(auth): ...`、`docs: ...`、`chore: ...`）。
* 绝不提交密钥、kubeconfig、`.env` 文件或临时调试/构建产物。
* 执行大体积网络下载，以及任何创建或变更外部云资源的操作前，先询问确认。
* 维护者使用中文沟通，除非另有要求否则用中文回复；代码、标识符、权威文档与 commit message 保持英文。
