# Cared

> English | [简体中文](README.zh-CN.md)

Cared is an application hosting platform (PaaS) in the vein of Cloudflare and Vercel: deploy on git push, a global edge network, static assets with caching, edge and serverless functions, custom domains with automatic TLS, preview deployments, logs and analytics. The server side is written in Go and the web side in TypeScript.

## Documentation

| Document | Contents |
| :--- | :--- |
| [Architecture](docs/architecture.md) | Principles, technology choices, system components, repository structure, dependency direction, contract conventions |
| [Cloudflare model](docs/cloudflare.md) | Research: Cloudflare's accounts, members, permissions, credentials and public API, for reference |
| [Vercel model](docs/vercel.md) | Research: Vercel's teams, roles, tokens, deployment protection and public API, compared with Cloudflare |
| [Supabase model](docs/supabase.md) | Research: Supabase's organizations, roles, tokens, data-plane keys and Row Level Security, and its Management API, compared with Cloudflare and Vercel |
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
