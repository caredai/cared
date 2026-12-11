# Cared 架构蓝图

> [English](architecture.md) | 简体中文

> Cared 是对标 Cloudflare / Vercel 的应用托管平台（PaaS）：从 git 推送到全球可访问的部署——构建、静态资源与边缘缓存、Serverless / Edge 函数、自定义域名与自动 TLS、预览部署、日志与分析。服务端以 Go 实现，Web 端以 TypeScript 实现。

---

## 1. 原则

1. **控制面 / 数据面分离**：控制面（`server`、`builder`）持有状态与数据库；数据面（`edge`、`agent`）只消费下发的配置，**从不读写控制面数据库**。控制面宕机时，已部署的站点照常服务。
2. **契约先行**：`libs/proto` 是所有 API 与进程间边界的唯一事实来源（Protobuf + Connect）；Web 控制台、CLI、SDK 与公开 REST API 使用同一份契约。
3. **部署不可变、内容寻址**：每次部署产出一份不可变的 Build Output（静态文件 + 函数包 + 路由清单），文件以 SHA-256 寻址；回滚 = 把域名指回旧部署，瞬时完成。
4. **库可独立使用**：每个 Go 库是独立模块，可脱离 Nx 直接 `go test`；Nx 只负责编排与缓存。
5. **端口与适配器**：`libs/core` 定义领域与端口；`libs/` 中的基础设施库与集成库实现端口；只有 `apps/*` 负责装配。
6. **处处按租户隔离**：每行业务数据带 `account_id`（§3.1）；每次权限检查都经过 SpiceDB；用户代码只在沙箱中运行：Cloudflare 的 isolate、gVisor 沙箱化的容器，以及运行在这些容器中的 Rivet runner。
7. **自托管与云同一份代码**：最小安装为 PostgreSQL + NATS + S3 兼容存储（RustFS 或 R2）+ Ory Kratos 与 Hydra + SpiceDB + 各进程；规模化组件（ClickHouse、多 region 边缘）以及部署未用到的产品（Cloudflare 上的 Edge 函数、Rivet）均可选。
8. **难的部分用现成的，接缝自己掌握**：凡有成熟开源项目或平台（Ory、SpiceDB、Rivet、Workers for Platforms），cared 都通过 `libs/core` 的端口集成，而不重新实现；只使用 Apache-2.0（或同等宽松许可）的版本，其缺失的部分在 cared 中自行开发。

---

## 2. 技术选型

### 2.1 服务端（Go）

| 维度 | 选型 | 理由 |
| :--- | :--- | :--- |
| 语言 | **Go 1.27**（跟随最新稳定版） | 云原生基础设施的事实标准（Kubernetes、Docker、Caddy、NATS 均为 Go）；单一静态二进制、优秀的网络栈 |
| 契约与 RPC | **Protobuf（edition 2023）+ buf + Connect**（`connect-go` v2 / `connect-es` v2） | 一份 `.proto` 生成 Go 服务端、TS 客户端与 OpenAPI；`buf lint` + `buf breaking` 守护兼容性 |
| REST | **Vanguard**（`google.api.http` 注解转码） | 同一实现同时提供 Connect、gRPC、gRPC-Web 与 REST/JSON；公开 API 遵循 Google AIP 资源风格 |
| 请求校验 | **protovalidate** | 校验规则写在契约里，Go 与 TS 两端共用 |
| HTTP | 标准库 `net/http`（1.22+ 路由模式，`http.Protocols` 支持 h2c） | 无框架依赖；webhook、健康检查是普通 handler |
| 数据库 | **PostgreSQL 18**，驱动 `pgx/v5` | 最成熟的关系库；控制面数据量不大，事务一致性优先 |
| 查询 / 迁移 | **sqlc** + **Atlas**（声明式 schema → 版本化迁移，迁移 lint） | 显式 SQL、类型安全，不用 ORM |
| 后台任务 | **River**（基于 PostgreSQL） | 事务内入队（创建部署与入队构建原子提交）、唯一任务、周期任务，无需额外中间件 |
| 消息与配置分发 | **NATS JetStream**（KV + Stream） | 向全球边缘节点推送路由表 / 证书 / 部署映射（KV watch），构建事件、实时日志流；单二进制、支持超级集群与 leaf node，天然适合多 region |
| 对象存储 | **S3 API**（`aws-sdk-go-v2`）；端点由配置决定：云上用 **Cloudflare R2**，本地与自托管用 **RustFS** | 所有用途使用同一种协议：平台自身的数据（构建产物、静态资源、Rivet 的 actor 数据）以及用户创建的 bucket。cared 把 R2 当作 S3 端点使用，不使用任何 R2 专有 API，因此可以换成任意 S3 兼容存储。R2 不收出流量费，适合多 region 的边缘；RustFS 采用 Apache-2.0，已发布 1.0 GA，取代社区版已停止维护的 MinIO（§3.4） |
| 构建 | **BuildKit**（`moby/buildkit` 客户端）+ **Railpack**（零配置框架检测，生成 BuildKit LLB） | BuildKit 是容器构建的事实标准（缓存、并行、rootless）；Railpack 是 Railway 出品、Nixpacks 的继任者，Go 实现可直接作为库使用 |
| 边缘网关 | 自研 Go 网关：`net/http` + **quic-go**（HTTP/3）+ `httputil.ReverseProxy` | 完全掌控路由、缓存与函数调用路径；与 Caddy 同源的成熟组件 |
| TLS / ACME | **certmagic**（Caddy 的 ACME 库） | 最成熟的 Go ACME 实现：自动签发续期、按需 TLS、HTTP-01 / DNS-01 / TLS-ALPN-01 |
| Edge 函数 | **Cloudflare Workers for Platforms**（dispatch namespace + 动态分发 Worker + outbound Worker + 自定义限额），通过 Cloudflare API（`cloudflare-go`）驱动 | 300+ 节点上的 V8 isolate，无需自行运维运行时；按客户的 CPU / 子请求限额与出站控制开箱即用。以后可在同一端口后选择自建运行时（workerd）（§3.2） |
| 无状态函数 | **容器**，参照 Appwrite Functions（Open Runtimes）：按语言的运行时镜像，每个节点一个执行器（`cared-agent`），基于 **containerd**，以 **gVisor**（`runsc`）沙箱隔离 | 任意语言与原生依赖，本地与生产使用同一镜像；执行器模式已由 Appwrite 验证；gVisor 无需嵌套虚拟化即可提供多租户隔离（§3.2） |
| 有状态函数 | **Rivet** 3.x（自托管 Rivet Engine，Apache-2.0；actor 以 RivetKit 编写） | 长生命周期 actor：内存状态、持久化、调度、WebSocket、休眠/唤醒，cared 无需自建 Durable Objects 的等价物。自 3.0 起 engine 是单个无状态二进制，唯一依赖是 S3（§3.2） |
| 分析与日志 | **ClickHouse**（`clickhouse-go/v2`） | 请求日志、Web Analytics、函数日志；列存、高压缩、亚秒级聚合 |
| 缓存 | 进程内 LRU（`hashicorp/golang-lru/v2`）+ 边缘磁盘缓存；可选 **Valkey**（`valkey-go`） | 边缘以本地缓存为主，避免中心化依赖 |
| 标识符 | **UUIDv7**（`google/uuid`） | 时间有序、索引友好 |
| 认证 | **Ory** 全家桶，仅使用 Apache-2.0 版本：**Kratos**（身份、登录、MFA、passkey、社交登录、找回、验证）、**Hydra**（OAuth 2.0 / OIDC 提供方：CLI 的设备授权流程、第三方 OAuth 应用）、**Polis**（企业 SAML / OIDC SSO、SCIM 目录同步）；Go 客户端 `ory/client-go` | 久经考验、符合标准的身份系统，无需自建；开源版缺失的部分（B2B 组织与多租户仅在 Enterprise License 中提供）在 `libs/auth` 中自行开发（§3.3） |
| 授权 | **SpiceDB**（Zanzibar 风格、基于关系的访问控制，Apache-2.0），`authzed-go`；schema 位于 `libs/authz/schema.zed` | 预定义、可继承的角色（可选组织 → 账号 → project、bucket 等，授予用户与 group）与一致的检查；API token 与 OAuth 授权通过资源范围与权限 scope 进一步裁剪权限（§3.3） |
| Git 集成 | **GitHub App**（`google/go-github`）、GitLab、Bitbucket（`libs/github` 等） | 推送即部署、PR 预览、commit status / check |
| 可观测性 | **OpenTelemetry**（trace / metrics / logs，OTLP 导出），`log/slog` 桥接 | 厂商中立；库只依赖 OTel API，SDK 由 app 安装 |
| 命令行与配置 | **Cobra** + **koanf**（flag / `CARED_*` 环境变量 / TOML） | 服务端与 CLI 一致 |
| 测试 | 标准库 `testing`（`synctest`）、**testcontainers-go**（PostgreSQL / NATS / ClickHouse / SpiceDB / Kratos 集成测试） | |

### 2.2 Web 端（TypeScript）

| 维度 | 选型 | 理由 |
| :--- | :--- | :--- |
| 运行时 / 包管理 | **Node.js 26** + **pnpm 12** workspace | |
| 语言 | **TypeScript 7**（原生 Go 实现的 `tsc`） | 类型检查速度约 10× |
| 框架 | **TanStack Start**（Router + Query + Form + Table），React 19 | 全栈类型安全路由、SSR / 流式渲染；部署目标不绑定厂商，可将控制台部署在 cared 自身之上（dogfooding） |
| 构建 | **Vite 8**（Rolldown） | |
| API 调用 | **connect-es** + **connect-query**（TanStack Query 集成） | 与服务端同一份契约，零手写 fetch |
| 组件 | **[Kumo](https://kumo-ui.com)**（`@cloudflare/kumo`，基于 Base UI 与 Tailwind）+ `libs/ui` 补充 Kumo 缺少的组件 | 现成、可访问的控制台组件集；Kumo 缺少的组件加入 `libs/ui`，基于 Kumo 的 token 与 Base UI 原语实现 |
| 样式 | **Tailwind CSS v4**，使用 Kumo 的主题；暗色模式经 `data-mode` 跟随系统 | |
| 表单校验 | **Zod 4** | |
| 文档站点 | **Fumadocs**（`apps/docs`，含 OpenAPI 参考） | |
| Lint / 格式化 | **Biome 2** | 单工具替代 ESLint + Prettier |
| 登录界面 | 由控制台渲染 Ory Kratos 的自助流程（`@ory/client-fetch`，可选 Ory Elements） | 自有外观，流程由 Ory 提供 |
| 测试 | **Vitest 5** + Testing Library；**Playwright** 端到端 | |

### 2.3 工程工具

| 维度 | 选型 |
| :--- | :--- |
| Monorepo 编排 | **Nx 23**（任务缓存、affected），本地插件 `tools/nx-go` 把每个 `go.mod` 识别为 Nx 项目并从 `require` 推导依赖图 |
| Go 多模块 | **go.work** |
| 工具链版本 | **mise**（`mise.toml` 锁定 go、node、pnpm、buf、golangci-lint、sqlc） |
| Go 质量 | **golangci-lint v2**（`depguard` 强制 §4.2 依赖方向，gofumpt + goimports） |
| Protobuf | **buf**（lint、format、breaking、generate） |
| CI | GitHub Actions：`nx affected -t buf-lint lint tidy-check build test`，并校验生成代码已提交 |
| 部署 | Docker 镜像（distroless）、Helm chart（Kubernetes）、Docker Compose（本地 / 单机） |

---

## 3. 系统组成

```text
                 ┌─────────────────────────── 控制面 ───────────────────────────┐
  git push ──▶   │ cared-server ──River──▶ cared-builder ──▶ S3（R2 / RustFS）  │
  CLI / Web ──▶  │  │  (API, webhooks)      (BuildKit)  └──▶ Cloudflare API     │
                 │  ├─ PostgreSQL                          （用户 Worker）      │
                 │  ├─ Ory Kratos / Hydra / Polis（身份、OAuth2、SSO）          │
                 │  └─ SpiceDB（权限）                                          │
                 └──┼───────────────────────────────────────────────────────────┘
                    │ NATS JetStream KV（路由表、证书、部署映射）
                 ┌──▼────────────────── 数据面（每个 region） ──────────────────┐
  用户请求 ──▶   │ cared-edge ──▶ 静态资源（S3 + 边缘缓存）                     │
                 │     ├────────▶ 分发 Worker ──▶ 用户 Worker                   │  Cloudflare Workers for Platforms
                 │     ├────────▶ cared-agent ──▶ 运行时容器（gVisor）          │
                 │     └────────▶ Rivet Engine ──▶ runner ──▶ actor             │
                 └──────────────────────────────────────────────────────────────┘
                    └──▶ ClickHouse（请求 / 函数日志、分析）
```

一次部署的流程：
1. GitHub webhook / `cared deploy` → `server` 创建 Deployment 行，并在同一事务中通过 River 入队构建任务。
2. `builder` 取任务：拉源码 → Railpack 检测框架 → BuildKit 构建 → 产出 Build Output → 内容寻址上传到 S3；把 Edge 函数以按部署命名的用户 Worker 上传到 dispatch namespace；回报结果。
3. `server` 用 `libs/routing` 编译路由表，写入 NATS KV；域名别名（project 在 `cared.app` 下的默认主机名、自定义域名、预览域名）指向该部署。
4. 各 region 的 `edge` watch KV、热更新路由。静态请求走 S3 + 本地缓存；Edge 函数请求转发给分发 Worker；无状态函数请求转发给 `agent`，由它按需启动运行时容器、空闲缩容到零；actor 请求转发给 Rivet Engine 的网关。

### 3.1 账号、组织与资源

* **独立账号，可选组织。** **账号（account）** 是核心、自包含的一等租户——对标 Cloudflare account 或 Vercel team。**组织（organization）** 是账号之上可选的多账号治理与合并计费层——对标 Cloudflare 或 Vercel 的 organization（三家平台的模型见 [cloudflare.zh-CN.md](research/cloudflare.zh-CN.md)、[vercel.zh-CN.md](research/vercel.zh-CN.md)、[supabase.zh-CN.md](research/supabase.zh-CN.md)）。与 Cloudflare 和 Vercel 后期才在租户之上外挂组织不同，cared 从一开始就把两层设计清楚，同时不强制每个用户都套一层组织：

  | 层级 | 负责 |
  | :--- | :--- |
  | 账号（可独立存在，也可归属组织） | 各产品的资源及其隔离；自身的成员、邀请与账号级 group；独立时的套餐、计费档案与发票；账号级 API token、OAuth client、webhook、配额与限流；自身安全配置（2FA、独立时的 SSO）与审计日志 |
  | 组织（可选，单层扁平 + 标签） | 多账号目录与生命周期（创建、纳管、迁移与解绑子账号，以标签组织）；合并计费、企业合同与按账号的用量明细；组织级成员、角色与 group；集中管理的已验证域名、SSO / SCIM 目录同步与安全基线；跨子账号的聚合审计日志；组织级 API token |

* **生命周期与计费。**
  * 注册时创建一个用户（纯登录身份，本身不拥有任何业务资源）和一个独立的**账号**（`organization_id` 为空），不创建组织。一个用户可以属于并创建多个独立账号，各自拥有独立的套餐、计费与成员。
  * 只有当客户需要统一管理多个账号时（例如生产与测试环境、多部门，或多租户平台为每个终端客户建一个账号），才显式创建**组织**。组织保持单层扁平，不设多层嵌套子组织，通过标签（tags）组织和筛选子账号。
  * 一个账号最多属于一个组织（`0..1`）。已有的独立账号可以纳管进组织，也可以在组织间迁移（调用者同时是两个组织的 owner），或解绑恢复为独立账号；其 ID 与资源路径始终不变。
  * **合并计费**：账号归属组织后，账单统一汇总到组织的合并发票与企业合同（按账号出具用量明细），套餐与权益由组织统一授予。组织本身直接持有计费档案，不会像 Vercel 那样把某个子账号特殊化为不可删除的计费根账号。账号从组织解绑恢复独立前，须绑定独立计费方式或降级到免费套餐。
* **成员、group 与角色。**
  * **账号角色**包括 `owner`、`admin`、`billing`、`auditor` 与 `member`。`owner` 与 `admin` 管理账号及其全部资源；`billing` 管理计费与用量；`auditor` 只读审计日志；`member` 是基础成员角色，默认对资源无写权限，需按需授予资源级角色（直接授予或经由 group）。任何用户（含外部协作者）都可直接受邀加入账号。独立账号始终至少保留一名直接 `owner`。
  * **组织角色**包括 `owner`、`admin`、`billing`、`auditor` 与 `member`。组织的 `owner` 与 `admin` 隐式继承所有子账号的管理权；`billing` 与 `auditor` 隐式继承跨子账号的计费与审计权限；`member` 仅在组织目录内，在通过 group 或直接账号授权之前不具备子账号访问权。组织始终至少保留一名 `owner`；归属组织的账号允许没有直接 `owner`（由组织 `owner`/`admin` 兜底），但解绑独立前必须指定至少一名直接 `owner`。
  * **group** 可建在任一层级：**账号级 group** 定义在账号内，仅作用于本账号及其资源；**组织级 group** 在组织中定义一次（手动维护或由 SCIM 同步），可被授予任意多个子账号与资源的角色。
  * **安全基线**：独立账号可自行配置强制 2FA 与 SSO/SCIM；进入组织后，组织级的 SSO/SCIM 与安全策略构成下限，子账号不可削弱。
* **没有大一统的容器。** 不存在所有产品共用的 project、workspace 之类的层级。每个产品直接在账号下拥有自己的资源，并按其语义命名：托管产品的 **project**（一个可部署的应用，含部署、环境、域名、环境变量与函数），对象存储的 **bucket**，以后的产品用合适的词，例如数据库的 **instance**。不同产品的资源之间显式引用，例如某个 project 绑定某个 bucket，而不是放在同一个容器里。每个产品定义自己的资源级角色（例如 project 上的 `admin`、`developer`、`viewer`；bucket 上的 `admin`、`writer`、`reader`），可授予用户或 group。
* **API token 与 OAuth scope。** 三类 API token 覆盖个人与服务主体自动化，避免遗留的全局密钥：
  * **用户级 token**（`/v1/users/me/tokens`）：代表用户操作，实际权限取用户在 SpiceDB 中的实时权限与 token 自身 `(resource scope, permission scopes)` 的交集；用户失去权限时随之失效。
  * **账号级 token**（`/v1/accounts/{account_id}/tokens`）：归属账号的服务主体，不随成员离职失效，限定在该账号（或其中指定资源）与声明的权限 scope 内。
  * **组织级 token**（`/v1/organizations/{organization_id}/tokens`）：归属组织的服务主体，用于跨账号自动化（创建子账号、同步策略、拉取聚合审计日志），限定在组织及其子账号与声明的权限 scope 内。
* **由此带来的约定。**
  * 每行业务数据带 `account_id`；账号这一行带可空的 `organization_id`。
  * 资源路径只以账号为范围（`/v1/accounts/{account_id}/projects/{project_id}`）：账号 ID 全局唯一，因此组织永远不出现在资源路径中，账号纳管、迁移或解绑后路径与 ID 均不变。账号自身管理位于 `/v1/accounts/{account_id}/...`，组织自身管理位于 `/v1/organizations/{organization_id}/...`。
  * 名称在同一账号、同一资源类型内唯一，因此凡是全局的东西，例如 project 的默认主机名、Edge 函数的脚本名，都由 ID 派生或在账号之间另行保证唯一。
  * SpiceDB schema（`libs/authz/schema.zed`）包含 `organization`、`group`、`account` 及每种资源类型的定义；`account#organization` 为可选关系，独立账号不从组织继承任何权限，归属组织的账号自动继承组织的 `manage`、`manage_billing` 与 `audit` 权限（§3.3）。

### 3.2 函数运行时

| 类型 | 运行时 | 代码 | 隔离 | 伸缩 |
| :--- | :--- | :--- | :--- | :--- |
| Edge 函数 | Cloudflare Workers for Platforms | 基于 Web 标准 API 的 JS/TS/WASM | V8 isolate（Cloudflare） | 按请求，全球 |
| 无状态函数 | `cared-agent` 上的容器 | 任何有运行时镜像的语言（Node.js、Bun、Python、Go……） | 每个容器一个 gVisor（`runsc`） | 按需冷启动、回收空闲、缩容到零 |
| 有状态函数 | Rivet | 以 RivetKit 编写的 actor | 运行在 gVisor 容器中的 runner | actor 空闲时休眠，请求到来时唤醒；runner 将缩容到零（待定，见下文） |

* **Edge 函数。** 每次部署的 Worker 都以独立脚本上传，脚本以部署的 ID 命名，因此部署保持不可变，回滚只是改变路由表指向的脚本名。`cared-edge` 把请求连同脚本名、套餐限额和共享密钥转发给分发 Worker（`apps/dispatcher`）；分发 Worker 应用自定义限额（CPU 时间、子请求数），outbound Worker 控制出站流量。周期任务删除过期部署的脚本。`libs/edge` 基于 Workers for Platforms 实现 `libs/core` 的 `EdgeRuntime` 端口，经 `libs/cloudflare` 访问 Cloudflare；以后的自建运行时（workerd）可以是同一端口的另一个实现，届时 Build Output 与边缘均无需改动。
* **无状态函数。** 与 Appwrite Functions / Open Runtimes 相同：builder 在按语言的运行时镜像之上把函数一次性编译为代码包；首个请求到来时，节点上的执行器（`cared-agent`）以该镜像启动容器并挂载代码包，把请求路由到容器内运行时的 HTTP 服务，执行超时与并发限制，并回收空闲容器。容器经 containerd 以 gVisor 运行时启动；边缘的路由表指明部署，`agent` 的放置信息（哪个节点持有热容器）通过 NATS 上报。
* **有状态函数。** cared 在每个 region 运行一个 Rivet Engine（3.x），每个 project 的每个环境一个 Rivet namespace。engine 不需要数据库：actor 状态存放在内部对象存储（R2 或 RustFS）的一个 bucket 中，最近的写入落在每个 engine 实例的本地磁盘上（`storage.log_directory`，须为块存储，不支持 NFS）。Rivet 3.x 暂不支持多 region 与 ACL；cared 每个 region 运行一个 engine、自己做访问检查，因此起初都用不到。带 actor 的部署在同样的 gVisor 容器中运行 RivetKit runner；runner 连接 engine，由 engine 放置 actor 并经其网关路由流量，`cared-edge` 把 actor 请求转发到该网关。
* **serverless runner（待定）。** Rivet 有两种 runner。普通 runner 是常驻进程，连上 engine 后承载分配给它的 actor。serverless runner 由 engine 自己启动：需要容量时，engine 调用一个 HTTP 端点。Rivet 3.x 只支持普通 runner，会拒绝 serverless pool。只用普通 runner 时，每个带 actor 的部署即使所有 actor 都在休眠，也至少要常驻一个 runner 容器，因为 engine 需要有地方唤醒它们。这与缩容到零相矛盾，空闲成本也随部署数量增长。因此 cared 要自己把 runner 改造成 serverless。有两种做法，尚未决定：
  * *在 cared 侧实现，engine 不改。* `cared-agent` 像对待无状态函数一样启动和回收 runner 容器。请求到达某个还没有 runner 的部署的 actor 时，`cared-edge` 让 agent 冷启动一个 runner，等它连上 engine 后再转发请求。不经过边缘的唤醒，例如 alarm 和 actor 之间的调用，需要 agent 从 engine 得知哪些 actor 在等待分配、alarm 何时到期，并提前启动 runner；engine 的 API 是否提供这些信息尚未核实。部署的所有 actor 都休眠且近期没有 alarm 时，agent 停掉它的 runner。
  * *在 engine 中实现。* 给 Rivet 3.x 补上 serverless pool，在 fork 中或贡献给上游：engine 需要 runner 时调用 `cared-agent` 的端点，与 Rivet 2.x 的做法相同。alarm 与 actor 之间的调用由 engine 自身的逻辑覆盖。代价是要维护一个 Rust engine 的 fork，或等待上游；上游称 serverless 只是 3.0 暂不支持，以后可能自行加入。

  无论哪种做法，启停 runner 的决策都由 `libs/core` 中的一个端口负责，这样一种做法可以替换另一种，上游支持到来时也可以替换两者，平台其余部分无需改动。

### 3.3 身份与访问

* **Ory Kratos** 负责身份与凭据：密码、免密验证码、passkey / WebAuthn、TOTP、社交登录（GitHub、Google、GitLab）、找回与验证。控制台渲染 Kratos 的自助流程；`cared-server` 向 Kratos 解析会话（`whoami`，短暂缓存），并把身份映射为 cared 用户。
* **Ory Hydra** 是 cared 的 OAuth 2.0 / OpenID Connect 提供方：`cared login` 使用设备授权流程，集成与第三方应用使用带 PKCE 的授权码流程，“使用 cared 登录”即 OIDC。控制台基于 Kratos 会话实现 Hydra 的登录、授权同意与设备验证页面。
* **Ory Polis** 为需要的账号与组织提供企业 SAML / OIDC SSO 与 SCIM 目录同步，作为 OIDC 提供方桥接到 Kratos。这些功能在 Polis 的 Apache-2.0 代码中；只有 `ee/` 受 Ory Enterprise License 约束（身份联合，即 Polis 充当 IdP；品牌定制；products），cared 都不使用。
* **cared 自行开发**（`libs/auth`），因为 Apache-2.0 版本不包含或属于 cared 自身领域：账号、可选组织、group、成员身份与邀请（Kratos 中最接近的 B2B organization 仅在 Enterprise License 中提供）、API token（用户级、账号级与组织级；哈希存储、限定范围、可过期）、控制台的登录页面，以及审计日志。
* **SpiceDB**（`libs/authz`）决定每一项人工与继承权限。schema（`schema.zed`）以继承关系建模用户、可选组织、group（组织级或账号级）、账号以及各产品的资源（project、bucket）上的预定义角色；每个 RPC 声明所需权限，由拦截器检查。关系写入经 River 跟随 PostgreSQL 事务（事务性 outbox），需要读到某次写入的读取会携带其 ZedToken。API token 与 OAuth 授权在其上叠加细粒度的 `(resource scope, permission scopes)` 裁剪：用户级 token 与 OAuth 授权按“用户实时 SpiceDB 权限 ∩ 令牌 scope”校验；账号级与组织级 token 作为服务主体，在其所属租户边界与声明的 scope 内校验。


### 3.4 对象存储

对象存储只通过 S3 API 使用，端点由配置指定：云上用 R2，本地开发及自托管默认用 RustFS。没有任何地方依赖 R2 的专有功能，因此一个安装可以指向任意 S3 兼容存储。

* **平台自身的数据。** 构建产物与静态资源（按 SHA-256 内容寻址）以及 Rivet Engine 的 actor 数据各用各的 bucket。用到它们的 app（`builder` 写入、`edge` 读取）直接使用 S3 客户端；等出现真正需要共享的逻辑时再抽出共享库。
* **用户 bucket。** 作为产品的存储：账号的 bucket（§3.1）建在同类端点上，使用单独的凭证，以 ID 命名，永远不与平台数据共用命名空间。cared 通过 S3 API 创建和删除 bucket，并签发预签名 URL，客户端凭它直接对端点上传和下载。还剩两件事未定：只限单个 bucket 的长期 S3 凭证（S3 API 本身不签发凭证），以及公开 bucket 的对外服务。
* **出流量与用户流量的路径。** R2 对流出的数据不收费，无论流向哪里。如果用户流量经 cared 自己的服务器（`cared-edge`）中转，这笔费用就会按 GB 转到 cared 的云厂商账单上。预签名 URL 能保住免费出流量，因为客户端直接与 R2 通信。
* **基于 Cloudflare Worker 的 S3 网关（待定）。** 在 cared 自己的账号下部署一个 Worker，作为与 `apps/dispatcher` 并列的 TypeScript app，放在用户 bucket 前面。它用 cared 签发和吊销的 access key 校验 SigV4 签名，核对该 key 限定的 bucket，再经 S3 API 把请求转发给 R2。这样剩下的两个问题都有了答案：凭证由 cared 自己掌握，不需要 R2 的 token API；同一个 Worker 还能在 Cloudflare 缓存之后提供公开 bucket。
  * *费用。* 出流量仍然免费，因为 Workers 不按带宽计费。每次请求与直连一样付 R2 的操作费（Class B 读取每百万次 $0.36，Class A 写入每百万次 $4.50），另加 Worker 自身的费用：超出付费套餐额度后每百万次请求 $0.30、每百万 CPU 毫秒 $0.02，每月最低 $5。等待 R2 返回的时间不算 CPU 时间。因此小对象读取的单次请求费用接近直连的两倍；大对象的新增费用与省下的出流量相比可以忽略。
  * *缓解办法。* 公开读取经过 Cache API，命中缓存时只付 Worker 请求费，不读 R2。私有下载仍可签发预签名 URL，绕过 Worker；只有使用 cared 凭证的 S3 API、上传与管理操作经过它。
  * *尚未核实。* 网关在哪种套餐下运行（普通 Workers 套餐，还是放进计费方式不同的 Workers for Platforms namespace），以及随套餐而定的请求体大小上限，这意味着大文件上传要用 multipart upload。
  * *自托管。* 网关运行在 Cloudflare 上。使用 RustFS、没有 Cloudflare 账号的安装需要在别处运行同样的网关逻辑，或者只提供预签名 URL。

### 3.5 拓扑架构：Global、Region、Cell 与 Zone

结合 Cloudflare 边缘、Kubernetes 集群、开源 Neon（Serverless PostgreSQL）、无状态函数与有状态 Actor，cared 采用四层 **Global → Region → Cell (K8s) → Zone（机房）** 的 Cell-based 架构：

```text
[ 全球用户 ]
      │
      ▼
┌──────────────────────────────────────────────────────────┐
│  Cloudflare 边缘层 (CDN / R2 / Web 前端 Workers / 橙云代理) │
└─────────────────────┬────────────────────┬───────────────┘
                      │ (管理/调度)         │ (业务流量/路由)
                      ▼                    ▼
          [ Global Control Plane ]    ┌───┴───────────────────────────────┐
          (账号/账单/项目元数据/        │  Region: eu-central-1 (对外暴露)  │
           Cell 注册表与路由表)        │                                   │
                                      │  ┌─────────────────────────────┐  │
                                      │  │ Cell: eu-central-1-c01 (K8s)│  │
                                      │  │  ├─ Neon (Storage/Compute)  │  │
                                      │  │  ├─ Stateless Functions     │  │
                                      │  │  ├─ Stateful Actors         │  │
                                      │  │  └─ Cell Ingress / Proxy    │  │
                                      │  │  [Zone: eu-central-1a]      │  │
                                      │  └─────────────────────────────┘  │
                                      │  ┌─────────────────────────────┐  │
                                      │  │ Cell: eu-central-1-c02 (K8s)│  │
                                      │  │  (扩容/灰度/大版本升级新集群) │  │
                                      │  └─────────────────────────────┘  │
                                      └───────────────────────────────────┘
```

* **L0 — Global Control Plane（全局控制面）。** 管理账号与组织体系、计费与消费封顶、资源元数据、全局 `regions` / `cells` 注册表与路由表同步（推送至 Cloudflare KV / DNS）。**不承载任何业务数据面流量**：即便全局控制面短暂维护，各 Cell 内的用户数据库、函数与 Actor 依然正常运行。
* **L1 — Region（地理区域，对外唯一暴露的地理概念）。** 面向用户的延迟边界与数据合规边界（如 `eu-central-1`、`us-east-1`、`ap-southeast-1`）。用户创建资源时只选择 `Region`，看不到 `Cell` 与 `Zone`。同一 Region 下的所有 Cell 共享对外域名体系与 R2 存储区域策略（如 `WEUR` / `ENAM` / `APAC`，就近存放该区 Neon 冷数据层与 WAL 归档）。
* **L2 — Cell（独立 K8s 集群，容量单元与故障爆炸半径）。** 1 个 Cell = 1 套完全独立的 K8s 集群与完整运行栈（Neon Storage Controller / Pageserver / Safekeeper / Proxy + 无状态函数运行时 + 有状态 Actor 运行时 + 独立 Ingress）。Cell 用于锁定单 K8s 集群规模上限（保持 `etcd` 与 API Server 处于舒适区）、隔离故障爆炸半径（`c01` 故障不影响 `c02`），并通过拉起新 Cell 实现 K8s / Neon 大版本无痛灰度升级。
  * **Cell 状态机**：`provisioning`（初始化中，不接流量）、`active`（正常运行并承接新调度）、`full` / `sealed`（不再分配新租户，已有业务正常运行）、`draining`（平滑迁移租户准备下线）。
* **L3 — Zone（物理机房 / 可用区，底层物理故障域）。** 供电、制冷与物理网络独立的机房，通过 K8s 标准标签 `topology.kubernetes.io/zone` 服务于调度器与云盘挂载。
  * *初期单机房（如 Hetzner `fsn1`）*：1 个 Cell 落在 1 个 Zone 内，通过 Placement Group 与 `kubernetes.io/hostname` 反亲和性将 3 个 Neon Safekeeper 打散到不同物理宿主机。
  * *未来多 AZ 云（AWS / GCP）*：1 个 Cell 横跨同 Region 下 `a / b / c` 三个 Zone，通过 `topologySpreadConstraints` 将 Safekeeper 打散到 3 个机房。
* **元数据与调度。** 全局控制面通过三张核心表驱动调度与路由：
  * `regions`：`id`、`display_name`、`r2_jurisdiction`、`status`；
  * `cells`：`id`、`region_id`、`provider`、`ingress_host`、`pg_proxy_host`、`capacity_score`、`accepting_new_projects`、`status`；
  * 租户资源（`projects`、数据库等）：`id`、`account_id`、`region_id`、`cell_id`、`r2_bucket_prefix`。
  用户在某 Region 创建资源时，控制面选取该 Region 下 `status = 'active'` 且 `accepting_new_projects = true`、水位最低的 Cell 并绑定。
* **流量路由与无感迁移。**
  * *HTTP / WebSocket（Function & Actor）*：对外提供统一域名，Cloudflare 边缘极薄的 Routing Worker 读取同步的 Cloudflare KV 路由表（`<app> -> <cell-origin>`），橙云回源至目标 Cell 的 Ingress。跨 Cell 迁移租户只需更新 KV 指向，用户域名与客户端无需改动。
  * *PostgreSQL TCP（Neon Proxy）*：通过 TLS SNI（`ep-<id>.<region>.db.<domain>`）或指向目标 Cell Neon Proxy 的 DNS CNAME 路由，同样支持跨 Cell 迁移而不改连接串。
* **容灾与重建。** Neon 的持久化层（Layer files）与 WAL 归档均落在 Cloudflare R2 上，Cell 内的本地 SSD 实质上是热缓存与实时写缓冲。即使整个机房遭遇极端灾难，也可在同 Region 的另一 Zone 拉起新 Cell，挂载同一 R2 Bucket 恢复所有租户数据库。
* **本地开发与测试。** 本地开发与集成测试统一使用 **Docker Compose**（`deploy/compose/compose.yaml`），不使用 Kubernetes。

---

## 4. 仓库结构

### 4.1 目录

```text
cared/
├── go.work                     # 汇总所有 Go 模块
├── nx.json  package.json  pnpm-workspace.yaml  mise.toml  biome.json  .golangci.yml
│
├── apps/                       # 可部署单元；只做装配
│   ├── server/                 # [Go] cared-server：控制面 API（Connect/gRPC/REST）、认证、账号与各产品资源（project、部署、域名、环境变量、bucket）、git webhook、River 任务
│   ├── builder/                # [Go] cared-builder：构建 worker（BuildKit + Railpack），上传 Build Output
│   ├── edge/                   # [Go] cared-edge：边缘网关（TLS、HTTP/1.1/2/3、路由、静态资源与缓存、转发到函数运行时）
│   ├── agent/                  # [Go] cared-agent：计算节点代理（Linux），无状态函数容器的执行器
│   ├── cli/                    # [Go] cared：命令行（login / link / deploy / dev / env / domains / logs）
│   ├── web/                    # [TS] 控制台（TanStack Start），含登录、OAuth 授权同意与设备验证页面
│   ├── dispatcher/             # [TS] Workers for Platforms 的动态分发 Worker（及 outbound Worker）
│   └── docs/                   # [TS] 文档与官网（Fumadocs）—— 待创建
│
├── libs/
│   ├── proto/                  # [Go + TS] 契约：cared/<domain>/v1/*.proto、buf 配置、生成代码（gen/go、gen/ts、gen/openapi）
│   ├── core/                   # [Go] 领域模型与端口；不依赖基础设施
│   ├── store/                  # [Go] PostgreSQL：Atlas schema、sqlc 查询、仓储实现
│   ├── auth/                   # [Go] Ory Kratos / Hydra / Polis 集成；组织、账号、group、成员身份、邀请、API token
│   ├── authz/                  # [Go] SpiceDB：schema（schema.zed）、关系写入、权限检查
│   ├── jobs/                   # [Go] River 配置、任务类型、周期调度
│   ├── bus/                    # [Go] NATS JetStream：配置 KV、事件流
│   ├── buildplan/              # [Go] 框架检测与构建计划（Railpack）、Build Output 规范校验
│   ├── routing/                # [Go] 路由表编译与匹配（纯库，server 与 edge 共用）
│   ├── certs/                  # [Go] ACME 证书（certmagic）签发、续期与分发
│   ├── runtime/                # [Go] 无状态函数运行时：运行时镜像、containerd + gVisor 执行器
│   ├── logs/                   # [Go] 请求 / 构建 / 函数日志写入 ClickHouse、查询、实时 tail
│   ├── telemetry/              # [Go] OpenTelemetry 初始化（仅 apps 使用）
│   ├── actors/                 # [Go] 基于 Rivet Engine 的有状态函数：namespace、runner 配置
│   ├── cloudflare/             # [Go] Cloudflare API 访问：账号与 token 配置、API 客户端、错误处理、重试与限流
│   ├── edge/                   # [Go] Edge 函数：基于 Workers for Platforms 的 EdgeRuntime 端口，Worker 上传与清理
│   ├── github/                 # [Go] GitHub App
│   │                           # 以后：gitlab/ bitbucket/（git）、stripe/（计费）等集成库
│   └── ui/                     # [TS] Kumo 接入（样式、颜色模式）与 Kumo 缺少的组件
│
├── packages/                   # [TS] 发布到 npm 的包
│   └── sdk/                    # @cared/sdk：API 客户端；以后：@cared/runtime（函数类型与绑定）、框架适配器
│
├── deploy/
│   ├── compose/                # 本地开发依赖：PostgreSQL、NATS、ClickHouse、RustFS、BuildKit、Kratos、Hydra、SpiceDB、Rivet Engine
│   └── helm/                   # Kubernetes chart —— 待创建
│
├── tools/
│   └── nx-go/                  # 本地 Nx 插件：Go 模块 → Nx 项目
│
└── docs/
```

标注“待创建”的目录在开始相应工作时才创建；其余目录都已有骨架。

### 4.2 依赖方向

```text
apps/server  ──▶ store / auth / authz / jobs / bus / certs / logs / routing / buildplan ──▶ core
apps/server  ──▶ actors / edge / github ──▶ core
apps/builder ──▶ buildplan / jobs / edge ──▶ core
libs/edge    ──▶ cloudflare / core
apps/edge    ──▶ routing / bus / certs(读取) / logs ──▶ core              （禁止 store、jobs、auth）
apps/agent   ──▶ runtime / bus / logs ──▶ core                             （禁止 store、jobs、auth）
apps/cli     ──▶ proto / buildplan                                        （只是公开 API 的客户端）
所有 apps   ──▶ proto、telemetry
```

* `core` 不导入任何仓库内模块；`routing` 只依赖 `proto`（纯库）；`authz` 与集成库（`actors`、`cloudflare`、`github`）只依赖 `core`；`edge` 只依赖 `core` 与 `cloudflare`，这样 Cloudflare 凭证与 API 处理集中在一处，产品逻辑不进入其中。
* 基础设施库依赖 `core` / `proto`，彼此之间不互相依赖；需要组合时由 app 装配。
* 数据面（`edge`、`agent`）不得导入 `store`、`jobs` 与 `auth`——它们只从 `bus` 获取配置，只校验控制面签发的令牌。
* 库只依赖 OpenTelemetry API；SDK 由 app 通过 `libs/telemetry` 安装。
* 以上规则由 `.golangci.yml` 的 depguard 强制；修改规则前先修改本节。

### 4.3 契约约定

* 源文件位于 `libs/proto/cared/<domain>/v1/`，`edition = "2023"`，包名 `cared.<domain>.v1`。
* Go 使用 Opaque API；每个公开 RPC 有 `google.api.http` 注解（AIP 资源风格：`GET /v1/accounts/{account_id}/projects/{project_id}`、`POST /v1/accounts/{account_id}/projects/{project_id}/deployments/{deployment_id}:promote`）。
* 只读 RPC 标注 `idempotency_level = NO_SIDE_EFFECTS`；列表使用游标分页（`page_size` / `page_token`）。
* 修改 `.proto` 后运行 `pnpm nx run proto:generate`，生成代码随提交一起入库。
