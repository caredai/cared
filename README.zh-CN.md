# Cared

> [English](README.md) | 简体中文

Cared 是对标 Cloudflare / Vercel 的应用托管平台：git 推送即部署、全球边缘网络、静态资源与缓存、Edge / Serverless 函数、自定义域名与自动 TLS、预览部署、日志与分析。服务端使用 Go，Web 端使用 TypeScript。

## 文档

| 文档 | 内容 |
| :--- | :--- |
| [架构](docs/architecture.zh-CN.md) | 原则、技术选型、系统组成、仓库结构、依赖方向、契约约定 |
| [Cloudflare 模型](docs/cloudflare.zh-CN.md) | 调研：Cloudflare 的账号、成员、权限、凭证与公开 API，供参考 |
| [Vercel 模型](docs/vercel.zh-CN.md) | 调研：Vercel 的团队、角色、token、部署保护与公开 API，并与 Cloudflare 对照 |
| [Supabase 模型](docs/supabase.zh-CN.md) | 调研：Supabase 的组织、角色、token、数据平面 key 与行级安全，以及 Management API，并与 Cloudflare、Vercel 对照 |
| [AGENTS.zh-CN.md](AGENTS.zh-CN.md) | AI 编码代理与贡献者的工作规则 |

## 快速开始

```bash
mise install
pnpm install
pnpm nx run-many -t build test lint
```

本地依赖服务（PostgreSQL、NATS、ClickHouse、RustFS、BuildKit、Ory Kratos 与 Hydra、SpiceDB、Rivet Engine）：

```bash
docker compose -f deploy/compose/compose.yaml up -d
```
