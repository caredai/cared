# Cared

> [English](README.md) | 简体中文

Cared 是对标 Cloudflare / Vercel 的应用托管平台：git 推送即部署、全球边缘网络、静态资源与缓存、Edge / Serverless 函数、自定义域名与自动 TLS、预览部署、日志与分析。服务端使用 Go，Web 端使用 TypeScript。

## 文档

| 文档 | 内容 |
| :--- | :--- |
| [架构](docs/architecture.zh-CN.md) | 原则、技术选型、系统组成、仓库结构、依赖方向、契约约定 |
| [设计规范](docs/design.zh-CN.md) | 视觉风格、单色语义 Token、排版、布局、组件约定、无障碍标准 |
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
