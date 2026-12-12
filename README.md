# Cared

> English | [简体中文](README.zh-CN.md)

Cared is an application hosting platform (PaaS) in the vein of Cloudflare and Vercel: deploy on git push, a global edge network, static assets with caching, edge and serverless functions, custom domains with automatic TLS, preview deployments, logs and analytics. The server side is written in Go and the web side in TypeScript.

## Documentation

| Document | Contents |
| :--- | :--- |
| [Architecture](docs/architecture.md) | Principles, technology choices, system components, repository structure, dependency direction, contract conventions |
| [Design System](docs/design.md) | Visual identity, monochrome color tokens, typography, layout, component conventions, accessibility |
| [AGENTS.md](AGENTS.md) | Working rules for AI coding agents and contributors |

## Quick Start

```bash
mise install
pnpm install
pnpm nx run-many -t build test lint
```

Local backing services (PostgreSQL, NATS, ClickHouse, RustFS, BuildKit, Ory Kratos and Hydra, SpiceDB, Rivet Engine):

```bash
docker compose -f deploy/compose/compose.yaml up -d
```
