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
* Wrap errors with `%w`; log with `log/slog`; libraries depend on the OpenTelemetry API only.

## TypeScript Conventions

* Packages are named `@cared/<name>`; the Nx project name is declared in `nx.name` in `package.json`, follows the same rule (`cared-<dir>` for apps, `<dir>` for libs and packages) and must not clash with a Go project's name.
* Format and lint with Biome (`pnpm exec biome check --write .`); type-check with `tsc -p tsconfig.json`.
* Call APIs only through the types generated in `@cared/proto` with connect-es / connect-query; no hand-written fetch.
* Use Kumo (`@cloudflare/kumo`) components and its semantic Tailwind classes (`bg-kumo-base`, `text-kumo-subtle`, ...) and Phosphor icons; a component Kumo lacks goes into `libs/ui` (`@cared/ui`), built on Kumo's tokens and the Base UI primitives in `@cloudflare/kumo/primitives`.

## Contracts

* `libs/proto` is the single source of truth for every API and every boundary between processes; change the contract first, then the implementation.
* Generated code (`libs/proto/gen`, `descriptor`) is committed; CI checks that it is up to date.

## Pre-Release Compatibility

* Before the first formal release, do **not** preserve backwards compatibility in any design or implementation — change contracts, schemas, APIs and code cleanly instead of keeping shims or legacy paths.
* Database migration history may be kept during development, and will be squashed into a single initial migration at the formal release.

## Documentation

* Documents are written in English in `*.md`; each has a Simplified Chinese counterpart in `*.zh-CN.md` for reference, linked from a language switch line under the title.
* A change to a document updates both versions in the same commit; the English version is authoritative.
