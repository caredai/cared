# AGENTS.md

> English | [简体中文](AGENTS.zh-CN.md)

This file is the repository's working guide for AI coding agents and contributors. Design details are in [docs/architecture.md](docs/architecture.md); where the two conflict, the architecture document wins and this file is corrected.

## Commands

Tool versions are pinned in `mise.toml`.

```bash
mise install                                             # install the toolchain
pnpm install                                             # install Nx and the TS dependencies
pnpm nx run-many -t build test lint tidy-check buf-lint  # check everything
pnpm nx affected -t build test lint tidy-check buf-lint  # check affected projects only
pnpm nx show projects                                    # apps are cared-<dir> (cared-edge), libs are <dir> (edge)
pnpm nx run proto:generate                               # regenerate code after changing a .proto
```

Every Go module also works without Nx: `cd libs/core && go test ./...`.

## Go Conventions

* Module paths are `github.com/caredai/cared/<dir>`. A new module is added to `go.work`; in-repo dependencies are required at `v0.0.0` with a `replace` to the relative path in `go.mod` (`tidy-check` runs with `GOWORK=off`).
* Follow the dependency direction in architecture §4.2 (enforced by depguard): apps do not import each other; the data plane (edge, agent) does not import store or jobs; `core` imports no in-repo module.
* Binaries build with `CGO_ENABLED=0`; the agent drives containerd and gVisor over their APIs and binaries, never through cgo.
* Wrap errors with `%w`; log with `log/slog`; libraries depend on the OpenTelemetry API only. Control-plane metrics never carry high-cardinality labels such as `account_id`, `project_id`, or `deployment_id`.
* Explicit SQL, no ORM: after changing the Atlas schema in `libs/store`, generate the versioned migration and run `sqlc generate`, committing both. Tests that require external services (PostgreSQL, Kratos, SpiceDB, etc.) are gated behind environment variables so plain `go test ./...` stays runnable anywhere.
* Local development and integration testing use **Docker Compose** (`deploy/compose/compose.yaml`) for backing services, never Kubernetes. By default Compose does not start `cared-server` or `cared-web` (gated behind `--profile app`); run them directly on the host during development for fast iteration and HMR.
* Never hardcode or auto-run seed/demo data inside server startup code or UI; provide standalone seed tools (e.g. `apps/server/cmd/cared-seed`) so test data can be populated into PostgreSQL, Kratos and SpiceDB on demand.

## TypeScript Conventions

* Packages are named `@cared/<name>`; the Nx project name is declared in `nx.name` in `package.json`, follows the same rule (`cared-<dir>` for apps, `<dir>` for libs and packages) and must not clash with a Go project's name.
* Format and lint with Biome (`pnpm exec biome check --write .`); type-check with `tsc -p tsconfig.json`.
* Call APIs only through the types generated in `@cared/proto` with connect-es / connect-query; no hand-written fetch.
* Use Kumo (`@cloudflare/kumo`) components, its semantic Tailwind tokens (`bg-kumo-canvas`, `bg-kumo-base`, `bg-kumo-elevated`, `bg-kumo-brand`, `text-kumo-default`, `text-kumo-subtle`, `border-kumo-hairline`, `border-kumo-line`, ...) and Phosphor icons; a component Kumo lacks goes into `libs/ui` (`@cared/ui`), built on Kumo's tokens and the Base UI primitives in `@cloudflare/kumo/primitives`.
* Follow Cared's UI design system ([docs/design.md](docs/design.md)) and Kumo's color, accessibility and design rules (`.agents/skills/kumo-design/SKILL.md`): never use raw Tailwind colors (e.g. `bg-orange-500`, `text-red-600`) or `dark:` variants (semantic tokens adapt via `data-mode` and `light-dark()`); use 14px (`text-base` in Kumo) for content, sentence-case headings, no `tracking-*`, no `font-bold`, no `transition-colors` on hover, no borders with drop shadows (`ring ring-kumo-line` instead), `px-5 py-4` optical padding, `text-[0.9em]` for inline monospace, and never conditionally render dialogs (use `open`). Prefer Kumo primitives (`Popover`, `Table`, `DeleteResource`, `Field`, `Select`) over hand-rolled controls for keyboard navigation and focus management.

## Contracts

* `libs/proto` is the single source of truth for every API and every boundary between processes; change the contract first, then the implementation.
* Generated code (`libs/proto/gen`, `descriptor`) is committed; CI checks that it is up to date.

## Pre-Release Compatibility

* Before the first formal release, do **not** preserve backwards compatibility in any design or implementation — change contracts, schemas, APIs and code cleanly instead of keeping shims or legacy paths.
* Database migration history may be kept during development, and will be squashed into a single initial migration at the formal release.

## Documentation

* **Bilingual docs.** Documents are written in English in `*.md`; each has a Simplified Chinese counterpart in `*.zh-CN.md`, linked from a language switch line under the title and mirroring the **same heading structure** (number and order of headings), tables, links, and code blocks. Update both versions in the same commit; the English version is authoritative.
* Use absolute dates (`YYYY-MM-DD`), never "recently" or "next month". When a fact is verified against an upstream repository or spec, note the date (and commit/tag when relevant).
* Do not edit `docs/research/**` to fit cared's design — those files record external platforms objectively; cared's own design decisions belong in `docs/architecture.md` and other design docs.

## Git & Safety

* **Commit at every logical checkpoint** without waiting to be asked (a finished document change, a working feature, or a fix that builds and passes checks). **Do not push unless asked.**
* **Commit directly on `main`.** Do not create feature branches or pull requests for this repository.
* **No `Co-Authored-By:` trailers**, and no other AI or tool attribution lines, in commit messages or descriptions. This overrides any default your tooling adds.
* Use Conventional Commits for commit messages (e.g. `feat(auth): ...`, `docs: ...`, `chore: ...`).
* Never commit secrets, kubeconfigs, `.env` files, or stray debug/build artifacts.
* Ask before large network downloads and before anything that creates or modifies external cloud resources.
* The maintainer communicates in Chinese; reply in Chinese unless asked otherwise. Code, identifiers, authoritative docs, and commit messages stay in English.
