# Cared Architecture

> English | [简体中文](architecture.zh-CN.md)

> Cared is an application hosting platform (PaaS) in the vein of Cloudflare and Vercel: from a git push to a globally reachable deployment — builds, static assets and edge caching, serverless and edge functions, custom domains with automatic TLS, preview deployments, logs and analytics. The server side is written in Go and the web side in TypeScript.

---

## 1. Principles

1. **Control plane / data plane separation**: the control plane (`server`, `builder`) owns state and the database; the data plane (`edge`, `agent`) only consumes the configuration pushed to it and **never reads or writes the control plane's database**. When the control plane is down, deployed sites keep serving.
2. **Contracts first**: `libs/proto` is the single source of truth for every API and every boundary between processes (Protobuf + Connect); the web console, the CLI, the SDK and the public REST API all use the same contracts.
3. **Immutable, content-addressed deployments**: every deployment produces an immutable Build Output (static files + function bundles + route manifest), with files addressed by SHA-256; a rollback points the domains back at an older deployment and is instant.
4. **Libraries stand alone**: every Go library is its own module that `go test` runs without Nx; Nx only orchestrates and caches.
5. **Ports and adapters**: `libs/core` defines the domain and its ports; infrastructure and integration libraries in `libs/` implement the ports; only `apps/*` wire them together.
6. **Tenant isolation everywhere**: every business row carries `account_id` (§3.1); every permission check goes through SpiceDB; user code runs only in sandboxes: Cloudflare's isolates, gVisor-sandboxed containers, Rivet runners in those containers.
7. **One codebase for self-hosting and the cloud**: the minimal installation is PostgreSQL + NATS + S3-compatible storage (RustFS or R2) + Ory Kratos and Hydra + SpiceDB + the processes; the components for scale (ClickHouse, multi-region edges) and the products a deployment does not use (edge functions on Cloudflare, Rivet) are optional.
8. **Buy the hard parts, own the seams**: where a mature open-source project or platform exists (Ory, SpiceDB, Rivet, Workers for Platforms) cared integrates it behind a port of `libs/core` instead of rebuilding it; only Apache-2.0 (or similarly permissive) builds are used, and what they lack is built in cared.

---

## 2. Technology Choices

### 2.1 Server (Go)

| Area | Choice | Rationale |
| :--- | :--- | :--- |
| Language | **Go 1.27** (tracking the latest stable release) | The de facto standard of cloud-native infrastructure (Kubernetes, Docker, Caddy and NATS are all Go); single static binaries, an excellent network stack |
| Contracts and RPC | **Protobuf (edition 2023) + buf + Connect** (`connect-go` v2 / `connect-es` v2) | One `.proto` generates the Go server, the TS client and OpenAPI; `buf lint` + `buf breaking` guard compatibility |
| REST | **Vanguard** (transcoding from `google.api.http` annotations) | One implementation serves Connect, gRPC, gRPC-Web and REST/JSON; the public API follows the Google AIP resource style |
| Request validation | **protovalidate** | Validation rules live in the contracts and are shared by Go and TS |
| HTTP | Standard library `net/http` (1.22+ routing patterns, h2c via `http.Protocols`) | No framework dependency; webhooks and health checks are plain handlers |
| Database | **PostgreSQL 18**, driver `pgx/v5` | The most mature relational database; control-plane data is modest in size and transactional consistency comes first |
| Queries and migrations | **sqlc** + **Atlas** (declarative schema → versioned migrations, migration lint) | Explicit SQL, type-safe, no ORM |
| Background jobs | **River** (on PostgreSQL) | Enqueue inside the transaction (creating a deployment and enqueuing its build commit atomically), unique and periodic jobs, no extra middleware |
| Messaging and config distribution | **NATS JetStream** (KV + streams) | Pushes route tables, certificates and deployment mappings to edges worldwide (KV watch), carries build events and live log streams; a single binary with superclusters and leaf nodes, a natural fit for multiple regions |
| Object storage | **S3 API** through `aws-sdk-go-v2`; the endpoint is configuration: **Cloudflare R2** in the cloud, **RustFS** locally and when self-hosting | One protocol for every use: the platform's own data (build artifacts, static assets, Rivet's actor data) and the buckets users create. cared treats R2 as an S3 endpoint and uses no R2-specific API, so any S3-compatible store can take its place. R2 charges no egress, which suits edges in many regions; RustFS is Apache-2.0, reached 1.0 GA, and replaces MinIO, whose community edition is no longer maintained (§3.4) |
| Builds | **BuildKit** (`moby/buildkit` client) + **Railpack** (zero-config framework detection that emits BuildKit LLB) | BuildKit is the de facto standard for container builds (caching, parallelism, rootless); Railpack, from Railway and the successor of Nixpacks, is written in Go and usable as a library |
| Edge gateway | Our own Go gateway: `net/http` + **quic-go** (HTTP/3) + `httputil.ReverseProxy` | Full control over routing, caching and the function invocation path; built from the same mature components as Caddy |
| TLS / ACME | **certmagic** (Caddy's ACME library) | The most mature ACME implementation in Go: automatic issuance and renewal, on-demand TLS, HTTP-01 / DNS-01 / TLS-ALPN-01 |
| Edge functions | **Cloudflare Workers for Platforms** (dispatch namespace + dynamic dispatch Worker + outbound Worker + custom limits), driven through the Cloudflare API (`cloudflare-go`) | V8 isolates in 300+ locations with no runtime to operate; per-customer CPU and subrequest limits and egress control are built in. A self-hosted runtime (workerd) may come later behind the same port (§3.2) |
| Stateless functions | **Containers**, modeled on Appwrite Functions (Open Runtimes): per-language runtime images, an executor per node (`cared-agent`) on **containerd**, sandboxed by **gVisor** (`runsc`) | Any language and native dependency, the same images locally and in production; the executor design is proven by Appwrite; gVisor gives multi-tenant isolation without nested virtualization (§3.2) |
| Stateful functions | **Rivet** 3.x (Rivet Engine, self-hosted, Apache-2.0; actors written with RivetKit) | Long-lived actors with in-memory state, persistence, scheduling, WebSockets and sleep/wake, without cared building a Durable Objects equivalent. Since 3.0 the engine is a single stateless binary whose only dependency is S3 (§3.2) |
| Analytics and logs | **ClickHouse** (`clickhouse-go/v2`) | Request logs, web analytics, function logs; columnar storage, high compression, sub-second aggregation |
| Caching | In-process LRU (`hashicorp/golang-lru/v2`) + edge disk cache; optional **Valkey** (`valkey-go`) | Edges rely mainly on local caches to avoid a central dependency |
| Identifiers | **UUIDv7** (`google/uuid`) | Time-ordered, index-friendly |
| Authentication | The **Ory** stack, Apache-2.0 builds only: **Kratos** (identities, sign-in, MFA, passkeys, social sign-in, recovery, verification), **Hydra** (OAuth 2.0 / OIDC provider: the CLI's device authorization grant, third-party OAuth apps), **Polis** (enterprise SAML / OIDC SSO, SCIM directory sync); Go clients `ory/client-go` | Battle-tested, standards-compliant identity without building it; what the open-source builds lack (B2B organizations and multi-tenancy are Enterprise-License only) is built in `libs/auth` (§3.3) |
| Authorization | **SpiceDB** (Zanzibar-style relationship-based access control, Apache-2.0), `authzed-go`; schema in `libs/authz/schema.zed` | Predefined, inheritable roles (optional organization → account → project, bucket, …, granted to users and groups) with consistent checks; API tokens and OAuth grants narrow access by resource and permission scopes (§3.3) |
| Git integrations | **GitHub App** (`google/go-github`), GitLab, Bitbucket (`libs/github`, …) | Deploy on push, PR previews, commit statuses and checks |
| Observability | **OpenTelemetry** (traces, metrics, logs; OTLP export), `log/slog` bridged | Vendor-neutral; libraries depend on the OTel API only and the apps install the SDK |
| CLI and settings | **Cobra** + **koanf** (flags / `CARED_*` environment variables / TOML) | The same on the servers and in the CLI |
| Testing | Standard library `testing` (`synctest`), **testcontainers-go** (integration tests against PostgreSQL, NATS, ClickHouse, SpiceDB, Kratos) | |

### 2.2 Web (TypeScript)

| Area | Choice | Rationale |
| :--- | :--- | :--- |
| Runtime / package manager | **Node.js 26** + **pnpm 12** workspaces | |
| Language | **TypeScript 7** (the native `tsc` written in Go) | About 10× faster type checking |
| Framework | **TanStack Start** (Router + Query + Form + Table), React 19 | End-to-end type-safe routing, SSR and streaming; not tied to a vendor's deployment target, so the console can be deployed on cared itself (dogfooding) |
| Build | **Vite 8** (Rolldown) | |
| API calls | **connect-es** + **connect-query** (TanStack Query integration) | The same contracts as the server, no hand-written fetch |
| Components | **[Kumo](https://kumo-ui.com)** (`@cloudflare/kumo`, built on Base UI and Tailwind) + `libs/ui` for what Kumo lacks | A ready-made, accessible dashboard component set; a component Kumo lacks is added to `libs/ui`, built on Kumo's tokens and Base UI primitives |
| Styling | **Tailwind CSS v4** with Kumo's theme; dark mode follows the system through `data-mode` | |
| Form validation | **Zod 4** | |
| Documentation site | **Fumadocs** (`apps/docs`, with the OpenAPI reference) | |
| Lint / format | **Biome 2** | One tool in place of ESLint + Prettier |
| Sign-in UI | Self-service flows of Ory Kratos rendered by the console (`@ory/client-fetch`, optionally Ory Elements) | Our own look, Ory's flows |
| Testing | **Vitest 5** + Testing Library; **Playwright** end to end | |

### 2.3 Engineering Tools

| Area | Choice |
| :--- | :--- |
| Monorepo orchestration | **Nx 23** (task caching, affected); the local plugin `tools/nx-go` turns every `go.mod` into an Nx project and derives the dependency graph from its `require` directives |
| Go multi-module | **go.work** |
| Toolchain versions | **mise** (`mise.toml` pins go, node, pnpm, buf, golangci-lint, sqlc) |
| Go quality | **golangci-lint v2** (`depguard` enforces the dependency direction in §4.2; gofumpt + goimports) |
| Protobuf | **buf** (lint, format, breaking, generate) |
| CI | GitHub Actions: `nx affected -t buf-lint lint tidy-check build test`, and a check that generated code is committed |
| Deployment | Docker images (distroless), a Helm chart (Kubernetes), Docker Compose (local / single host) |

---

## 3. System Components

```text
                 ┌─────────────────────── Control plane ────────────────────────┐
  git push ──▶   │ cared-server ──River──▶ cared-builder ──▶ S3 (R2 / RustFS)   │
  CLI / Web ──▶  │  │  (API, webhooks)      (BuildKit)  └──▶ Cloudflare API     │
                 │  ├─ PostgreSQL                          (user Workers)       │
                 │  ├─ Ory Kratos / Hydra / Polis (identity, OAuth2, SSO)       │
                 │  └─ SpiceDB (permissions)                                    │
                 └──┼───────────────────────────────────────────────────────────┘
                    │ NATS JetStream KV (route tables, certificates, deployment mappings)
                 ┌──▼───────────────── Data plane (per region) ─────────────────┐
  requests ──▶   │ cared-edge ──▶ static assets (S3 + edge cache)               │
                 │     ├────────▶ dispatch Worker ──▶ user Worker               │  Cloudflare Workers for Platforms
                 │     ├────────▶ cared-agent ──▶ runtime containers (gVisor)   │
                 │     └────────▶ Rivet Engine ──▶ runners ──▶ actors           │
                 └──────────────────────────────────────────────────────────────┘
                    └──▶ ClickHouse (request and function logs, analytics)
```

The life of a deployment:
1. A GitHub webhook or `cared deploy` → `server` creates the Deployment row and, in the same transaction, enqueues its build job through River.
2. `builder` takes the job: fetches the source → Railpack detects the framework → BuildKit builds → produces the Build Output → uploads it, content-addressed, to S3; uploads the edge functions as user Workers named after the deployment into the dispatch namespace; reports the result.
3. `server` compiles the route table with `libs/routing` and writes it to NATS KV; the domain aliases (the project's default hostname under `cared.app`, custom domains, preview domains) point at the deployment.
4. The `edge` in every region watches the KV and hot-reloads its routes. Static requests are served from S3 through the local cache; edge-function requests go to the dispatch Worker; stateless-function requests go to an `agent`, which starts runtime containers on demand and scales them to zero when idle; actor requests go to the Rivet Engine's gateway.

### 3.1 Accounts, Organizations and Resources

* **Standalone accounts, optional organizations.** The **account** is the primary, self-contained tenant — the counterpart of a Cloudflare account or a Vercel team. The **organization** is an optional multi-account governance and consolidated-billing layer above accounts — the counterpart of a Cloudflare or Vercel organization ([cloudflare.md](research/cloudflare.md), [vercel.md](research/vercel.md), [supabase.md](research/supabase.md) record their models). Unlike Cloudflare and Vercel, which bolted organizations onto existing tenants late, cared designs both cleanly from the start without forcing an organization on every user:

  | Level | Owns |
  | :--- | :--- |
  | Account (standalone or in an organization) | every product's resources and their isolation; its own members, invitations and account-level groups; its own plan, billing profile and invoices when standalone; account-owned API tokens, OAuth clients, webhooks, quotas and rate limits; account security settings (2FA, SSO when standalone) and audit log |
  | Organization (optional, flat with account tags) | multi-account directory and lifecycle (creating, linking, moving and unlinking child accounts, organized with tags); consolidated billing, enterprise contract and per-account usage breakdown; organization-level members, roles and groups; centralized verified domains, SSO / SCIM directory sync and security guardrails; aggregated audit log across child accounts; organization-owned API tokens |

* **Lifecycle and billing.**
  * Signing up creates a user (a pure login identity with no resources of its own) and one standalone **account** (`organization_id` is null). No organization is created. A user may belong to and create multiple standalone accounts, each with its own plan, billing and members.
  * An **organization** is created explicitly when a customer needs to manage multiple accounts (production and staging, departments, or one account per customer of a multi-tenant platform). Organizations are single-level (flat) and organize child accounts with tags rather than nested sub-organizations.
  * An account belongs to at most one organization (`0..1`). Existing standalone accounts can be linked into an organization, moved between organizations (when the caller is an owner of both), or unlinked back to standalone; IDs and resource paths never change.
  * **Consolidated billing:** when an account belongs to an organization, its billing rolls up to the organization's consolidated invoice and contract (with per-account usage breakdown), and its plan and entitlements are governed by the organization. The organization itself holds the billing profile — no child account is special-cased as an undeletable root billing account. Unlinking an account back to standalone requires attaching a standalone billing profile or downgrading to the free plan.
* **Members, groups and roles.**
  * **Account roles** are `owner`, `admin`, `billing`, `auditor` and `member`. Owners and admins manage the account and all of its resources; `billing` manages billing and usage; `auditor` reads audit logs; `member` is a base membership with no default write access to resources until granted resource-level roles (directly or via a group). Any user, including external collaborators, can be invited directly to an account. A standalone account always keeps at least one direct owner.
  * **Organization roles** are `owner`, `admin`, `billing`, `auditor` and `member`. Organization owners and admins implicitly inherit management over every child account; `billing` and `auditor` inherit billing and audit access across child accounts; `member` belongs to the organization directory and receives no access to child accounts until granted via groups or direct account memberships. An organization always keeps at least one owner; an account inside an organization may have zero direct owners (covered by organization owners/admins), but must designate one before unlinking.
  * **Groups** exist at either level: **account-level groups** are defined inside an account and scoped to that account and its resources; **organization-level groups** are defined once in the organization (by hand or synced via SCIM) and can be granted roles across any number of child accounts and resources.
  * **Security guardrails:** standalone accounts may configure their own 2FA enforcement and SSO/SCIM; when inside an organization, organization-level SSO/SCIM and security policies set a floor that child accounts cannot weaken.
* **No universal container.** There is no project, workspace or similar layer that every product shares. Each product owns its resources directly under the account and names them after what they are: the hosting product's **project** (one deployable application, with its deployments, environments, domains, environment variables and functions), object storage's **bucket**, and, for products to come, whatever word fits, such as a database **instance**. Resources of different products refer to each other explicitly, for example a project bound to a bucket, rather than living in the same container. Each product defines its own resource-level roles (such as `admin`, `developer`, `viewer` on a project; `admin`, `writer`, `reader` on a bucket), granted to users or groups.
* **API tokens and OAuth scopes.** Three kinds of API tokens cover personal and service-principal automation without a legacy global key:
  * **User-owned tokens** (`/v1/users/me/tokens`): act on behalf of a user, bounded by the user's live permissions in SpiceDB intersected with the token's `(resource scope, permission scopes)`; revoked when the user loses access.
  * **Account-owned tokens** (`/v1/accounts/{account_id}/tokens`): service principals owned by an account, surviving individual members leaving, scoped to that account (or chosen resources in it) and a set of permission scopes.
  * **Organization-owned tokens** (`/v1/organizations/{organization_id}/tokens`): service principals owned by an organization for cross-account automation (provisioning child accounts, syncing policies, reading aggregated audit logs), scoped to the organization and its accounts.
* **What follows from it.**
  * Every business row carries `account_id`; the account row carries a nullable `organization_id`.
  * Resource paths are scoped to the account only (`/v1/accounts/{account_id}/projects/{project_id}`): account IDs are globally unique, so the organization never appears in resource paths and linking, moving or unlinking an account never breaks paths or IDs. Account administration lives under `/v1/accounts/{account_id}/...`; organization administration lives under `/v1/organizations/{organization_id}/...`.
  * Names are unique within an account and the resource type, so anything global, such as a project's default hostname or an edge function's script name, is derived from IDs or made unique across accounts.
  * The SpiceDB schema (`libs/authz/schema.zed`) has `organization`, `group`, `account` and one definition per resource type; `account#organization` is optional, so standalone accounts inherit nothing from an organization while linked accounts inherit organization `manage`, `manage_billing` and `audit` permissions automatically (§3.3).

### 3.2 Function Runtimes

| Kind | Runtime | Code | Isolation | Scaling |
| :--- | :--- | :--- | :--- | :--- |
| Edge functions | Cloudflare Workers for Platforms | JS/TS/WASM against web-standard APIs | V8 isolates (Cloudflare) | Per request, global |
| Stateless functions | Containers on `cared-agent` | Any language with a runtime image (Node.js, Bun, Python, Go, …) | gVisor (`runsc`) per container | Cold start on demand, idle reaping, scale to zero |
| Stateful functions | Rivet | Actors written with RivetKit | Runners in gVisor containers | Actors sleep when idle and wake on request; runners are to scale to zero (open, see below) |

* **Edge functions.** Every deployment's Workers are uploaded as distinct scripts named by the deployment's ID, so deployments stay immutable and a rollback only changes which script the route table names. `cared-edge` forwards the request to the dispatch Worker (`apps/dispatcher`) with the script name, the plan's limits and a shared secret; the dispatcher applies the custom limits (CPU time, subrequests) and the outbound Worker controls egress. A periodic job deletes the scripts of expired deployments. `libs/edge` implements the `EdgeRuntime` port of `libs/core` on Workers for Platforms, reaching Cloudflare through `libs/cloudflare`; a self-hosted runtime (workerd) can later be another implementation of the same port, without changing the Build Output or the edge.
* **Stateless functions.** As in Appwrite Functions / Open Runtimes: the builder compiles the function once into a code bundle on top of a per-language runtime image; on the first request a node's executor (`cared-agent`) starts a container from the image with the bundle mounted, routes requests to the runtime's HTTP server inside it, enforces timeouts and concurrency, and reaps idle containers. Containers run through containerd with the gVisor runtime; the edge's route table names the deployment, and `agent` placement (which node holds a warm container) is reported through NATS.
* **Stateful functions.** cared runs a Rivet Engine (3.x) per region with one Rivet namespace per project environment. The engine needs no database: actor state lives in a bucket of the internal object storage (R2 or RustFS), with recent writes on a local disk of each engine instance (`storage.log_directory`, block storage, not NFS). Rivet 3.x does not yet cover multi-region or ACLs; cared runs one engine per region and does its own access checks, so neither is needed at first. A deployment with actors runs RivetKit runners in the same gVisor containers; they connect to the engine, which places actors and routes their traffic through its gateway, to which `cared-edge` forwards actor requests.
* **Serverless runners (open).** Rivet has two kinds of runner. An ordinary runner is a long-running process that connects to the engine and hosts the actors placed on it. A serverless runner is started by the engine itself, which calls an HTTP endpoint when it needs capacity. Rivet 3.x supports only ordinary runners and rejects serverless pools. With ordinary runners alone, every deployment with actors keeps at least one runner container running even while all its actors sleep, because the engine needs somewhere to wake them. That contradicts scale-to-zero, and the idle cost grows with the number of deployments. cared will therefore make runners serverless itself. Two approaches are open and not yet decided:
  * *In cared, engine unchanged.* `cared-agent` starts and reaps runner containers as it does for stateless functions. A request to an actor of a deployment with no runner makes `cared-edge` ask the agent to cold-start one, then forwards the request once the runner has connected. Wake-ups that do not pass through the edge, such as alarms and calls from one actor to another, need the agent to learn from the engine which actors wait for placement and when alarms fall due, and to start a runner ahead of them. Whether the engine's API exposes this is unverified. The agent stops a deployment's runners when all of its actors sleep and no alarm is near.
  * *In the engine.* Serverless pools are added to Rivet 3.x, in a fork or upstream: the engine calls an endpoint of `cared-agent` when it needs a runner, as Rivet 2.x does. Alarms and actor-to-actor calls are covered by the engine's own logic. The cost is maintaining a fork of a Rust engine, or waiting on upstream, which describes serverless as not yet in 3.0 and may add it on its own.

  Either way, a port in `libs/core` owns the decision to start and stop runners, so that one approach can replace the other, or upstream support can replace both, without changing the rest of the platform.

### 3.3 Identity and Access

* **Ory Kratos** owns identities and credentials: password, passwordless code, passkeys/WebAuthn, TOTP, social sign-in (GitHub, Google, GitLab), recovery and verification. The console renders Kratos's self-service flows; `cared-server` resolves a session with Kratos (`whoami`, cached briefly) and maps the identity to a cared user.
* **Ory Hydra** is cared's OAuth 2.0 / OpenID Connect provider: `cared login` uses the device authorization grant, integrations and third-party apps use the authorization code flow with PKCE, and "Sign in with cared" is OIDC. The console implements Hydra's login, consent and device-verification screens on top of Kratos sessions.
* **Ory Polis** brings enterprise SAML / OIDC SSO and SCIM directory sync to accounts and organizations that need them, bridged to Kratos as an OIDC provider. These features are in Polis's Apache-2.0 code; only `ee/` is under the Ory Enterprise License (identity federation, i.e. Polis acting as an IdP, branding, and products), and cared uses none of it.
* **Built in cared** (`libs/auth`), because the Apache-2.0 builds do not include it or it is cared's domain: accounts, optional organizations, groups, memberships and invitations (Kratos's B2B organizations, the nearest equivalent, are Enterprise-License only), API tokens (user-, account- and organization-owned; stored hashed, scoped, expiring), the console's sign-in screens, and the audit log.
* **SpiceDB** (`libs/authz`) decides every human and inherited permission. The schema (`schema.zed`) models predefined roles across users, optional organizations, groups (organization- or account-scoped), accounts and each product's resources (projects, buckets) with inheritance; every RPC declares the permission it needs and an interceptor checks it. Relationship writes follow the PostgreSQL transaction through River (transactional outbox), and reads that must observe a write pass its ZedToken. API tokens and OAuth grants layer fine-grained `(resource scope, permission scopes)` on top: a user-owned token or OAuth grant is checked as the intersection of its scopes with the user's live SpiceDB permissions, while account-owned and organization-owned tokens act as service principals within their owning tenant's boundary and declared scopes.


### 3.4 Object Storage

Object storage is used only through the S3 API, against an endpoint set in configuration: R2 in the cloud, RustFS locally and by default when self-hosting. Nothing depends on R2-specific features, so an installation can point at any S3-compatible store.

* **The platform's own data.** Build artifacts and static assets, content-addressed by SHA-256, and the Rivet Engine's actor data each live in their own bucket. The apps that touch them (`builder` writes, `edge` reads) use the S3 client directly; a shared library is extracted only when real shared logic appears.
* **User buckets.** Storage as a product: an account's buckets (§3.1) are buckets on the same kind of endpoint, under separate credentials and named by ID so they never share a namespace with the platform's data. cared creates and deletes them through the S3 API and hands out presigned URLs, with which clients upload and download directly against the endpoint. Two things remain: long-lived S3 credentials scoped to one bucket, which the S3 API itself does not issue, and serving public buckets.
* **Egress and the path of user traffic.** R2 charges nothing for data leaving it, wherever it goes. Relaying user traffic through cared's own servers (`cared-edge`) would move that cost onto cared's provider bill, priced per GB. Presigned URLs keep the free egress because clients talk to R2 directly.
* **S3 gateway on a Cloudflare Worker (open).** A Worker in cared's account, a TypeScript app beside `apps/dispatcher`, would sit in front of user buckets. It verifies SigV4 signatures made with access keys that cared issues and revokes, checks them against the bucket they are scoped to, and forwards the request to R2 over the S3 API. This answers both remaining questions: credentials stay cared's own and need no R2 token API, and the same Worker can serve public buckets with the Cloudflare cache in front.
  * *Cost.* Egress stays free, since Workers do not charge for bandwidth. Each request pays R2's operation fee as a direct request would (Class B reads $0.36 and Class A writes $4.50 per million) plus the Worker's own: $0.30 per million requests and $0.02 per million CPU milliseconds beyond the paid plan's allowance, with a $5 monthly minimum. Time spent waiting on R2 is not CPU time. Reads of small objects therefore cost nearly twice as much per request as direct access; for large objects the added cost is negligible next to the egress saved.
  * *Mitigations.* Public reads go through the Cache API, so a cache hit pays only the Worker request and no R2 read. Private downloads can still use presigned URLs and bypass the Worker; only the S3 API with cared credentials, uploads and management go through it.
  * *Unverified.* The plan the gateway runs under (an ordinary Workers plan, or inside the Workers for Platforms namespace, which is priced differently), and the request body limit, which depends on the plan and means large uploads use multipart upload.
  * *Self-hosting.* The gateway runs on Cloudflare. An installation on RustFS without a Cloudflare account would need the same gateway logic elsewhere, or would offer presigned URLs only.

### 3.5 Topology: Global, Region, Cell and Zone

Across Cloudflare's edge, Kubernetes clusters, open-source Neon (serverless PostgreSQL), stateless functions and stateful actors, cared follows a four-layer **Global → Region → Cell (K8s) → Zone** cell-based architecture:

```text
[ Global Users ]
       │
       ▼
┌──────────────────────────────────────────────────────────┐
│  Cloudflare Edge (CDN / R2 / Workers / Orange-Cloud Proxy)│
└─────────────────────┬────────────────────┬───────────────┘
                      │ (control/routing)  │ (data traffic)
                      ▼                    ▼
         [ Global Control Plane ]    ┌─────┴─────────────────────────────┐
         (accounts, billing,         │  Region: eu-central-1 (public)    │
          metadata, region & cell    │                                   │
          registry, route sync)      │  ┌─────────────────────────────┐  │
                                     │  │ Cell: eu-central-1-c01 (K8s)│  │
                                     │  │  ├─ Neon (Storage/Compute)  │  │
                                     │  │  ├─ Stateless Functions     │  │
                                     │  │  ├─ Stateful Actors         │  │
                                     │  │  └─ Cell Ingress / Proxy    │  │
                                     │  │  [Zone: eu-central-1a]      │  │
                                     │  └─────────────────────────────┘  │
                                     │  ┌─────────────────────────────┐  │
                                     │  │ Cell: eu-central-1-c02 (K8s)│  │
                                     │  │  (scale-out / canary / new) │  │
                                     │  └─────────────────────────────┘  │
                                     └───────────────────────────────────┘
```

* **L0 — Global Control Plane.** Owns accounts, organizations, billing and spend caps, resource metadata, the global `regions` and `cells` registry, and route-table synchronization (pushed to Cloudflare KV / DNS). It **never sits on the data plane**: even during control-plane maintenance, every cell's databases, functions and actors continue serving normally.
* **L1 — Region (the only public geographic concept).** Represents the user-facing latency and data-residency boundary (e.g. `eu-central-1`, `us-east-1`, `ap-southeast-1`). Users select a `Region` when creating resources and never see `Cell` or `Zone`. All cells within a region share the region's public domain namespace and R2 storage jurisdiction (`WEUR`, `ENAM`, `APAC`) for cold Neon storage layers and WAL archives.
* **L2 — Cell (an independent Kubernetes cluster; capacity unit and blast radius).** One cell is one self-contained Kubernetes cluster running the full runtime stack (Neon Storage Controller / Pageserver / Safekeeper / Proxy, stateless function runtime, stateful actor runtime and dedicated Ingress). Cells cap single-cluster size (keeping `etcd` and the Kubernetes API server in their comfort zone), isolate failure blast radius (`c01` incidents do not affect `c02`), and enable zero-downtime Kubernetes/Neon major upgrades by standing up a new cell instead of upgrading in place.
  * **Cell lifecycle states:** `provisioning` (initializing, no traffic), `active` (serving and accepting new placements), `full` / `sealed` (existing tenants keep running, no new placements), `draining` (migrating tenants to another cell prior to decommissioning).
* **L3 — Zone (physical datacenter / availability zone).** The underlying power, cooling and network fault domain exposed to the Kubernetes scheduler via `topology.kubernetes.io/zone`.
  * *Single-DC start (e.g. Hetzner `fsn1`):* a cell lives in one zone and uses Placement Groups + `kubernetes.io/hostname` anti-affinity to spread the three Neon Safekeepers across distinct physical hosts.
  * *Multi-AZ cloud (AWS / GCP):* a cell spans `a / b / c` zones within the region and spreads Safekeepers across zones via `topologySpreadConstraints`.
* **Metadata and placement.** Three global control-plane tables drive placement and routing:
  * `regions`: `id`, `display_name`, `r2_jurisdiction`, `status`;
  * `cells`: `id`, `region_id`, `provider`, `ingress_host`, `pg_proxy_host`, `capacity_score`, `accepting_new_projects`, `status`;
  * tenant resources (`projects`, databases, …): `id`, `account_id`, `region_id`, `cell_id`, `r2_bucket_prefix`.
  When a user creates a resource in a region, the control plane picks the lowest-utilization `active` cell with `accepting_new_projects = true` and binds the resource to it.
* **Traffic routing and cell migration.**
  * *HTTP / WebSocket (Functions & Actors):* public hostnames sit behind a thin Cloudflare Routing Worker that looks up `<app> -> <cell-origin>` in synced Cloudflare KV and proxies to the target cell's Ingress. Migrating a tenant from `c01` to `c02` updates only the KV entry — no user DNS or client changes.
  * *PostgreSQL TCP (Neon Proxy):* routed by TLS SNI (`ep-<id>.<region>.db.<domain>`) or per-endpoint DNS CNAME to the cell's Neon Proxy, likewise allowing cross-cell migration without changing user connection strings.
* **Disaster recovery.** Because Neon's durable layer files and WAL archives live in Cloudflare R2, local SSDs inside a cell act as a hot cache and write buffer. If a cell's datacenter is lost, a fresh cell in another zone of the same region can mount the same R2 bucket and rebuild Neon Pageservers to recover tenant databases.
* **Local development and testing.** Local development and integration testing use **Docker Compose** (`deploy/compose/compose.yaml`), never Kubernetes.

---

## 4. Repository Structure

### 4.1 Layout

```text
cared/
├── go.work                     # every Go module
├── nx.json  package.json  pnpm-workspace.yaml  mise.toml  biome.json  .golangci.yml
│
├── apps/                       # deployable units; wiring only
│   ├── server/                 # [Go] cared-server: control-plane API (Connect/gRPC/REST), auth, accounts and product resources (projects, deployments, domains, env vars, buckets), git webhooks, River jobs
│   ├── builder/                # [Go] cared-builder: build workers (BuildKit + Railpack), uploads the Build Output
│   ├── edge/                   # [Go] cared-edge: edge gateway (TLS, HTTP/1.1/2/3, routing, static assets and caching, forwarding to function runtimes)
│   ├── agent/                  # [Go] cared-agent: compute node agent (Linux), the executor of stateless-function containers
│   ├── cli/                    # [Go] cared: command line (login / link / deploy / dev / env / domains / logs)
│   ├── web/                    # [TS] console (TanStack Start), including the sign-in, OAuth consent and device-verification screens
│   ├── dispatcher/             # [TS] the dynamic dispatch Worker (and outbound Worker) of Workers for Platforms
│   └── docs/                   # [TS] documentation and website (Fumadocs) — not created yet
│
├── libs/
│   ├── proto/                  # [Go + TS] contracts: cared/<domain>/v1/*.proto, buf configuration, generated code (gen/go, gen/ts, gen/openapi)
│   ├── core/                   # [Go] domain model and ports; no infrastructure dependencies
│   ├── store/                  # [Go] PostgreSQL: Atlas schema, sqlc queries, repository implementations
│   ├── auth/                   # [Go] Ory Kratos / Hydra / Polis integration; organizations, accounts, groups, memberships, invitations, API tokens
│   ├── authz/                  # [Go] SpiceDB: schema (schema.zed), relationship writes, permission checks
│   ├── jobs/                   # [Go] River configuration, job kinds, periodic schedules
│   ├── bus/                    # [Go] NATS JetStream: configuration KV, event streams
│   ├── buildplan/              # [Go] framework detection and build plans (Railpack), Build Output validation
│   ├── routing/                # [Go] route table compilation and matching (pure library shared by server and edge)
│   ├── certs/                  # [Go] ACME certificates (certmagic): issuance, renewal, distribution
│   ├── runtime/                # [Go] stateless function runtime: runtime images, containerd + gVisor executor
│   ├── logs/                   # [Go] request, build and function logs into ClickHouse; queries; live tails
│   ├── telemetry/              # [Go] OpenTelemetry setup (apps only)
│   ├── actors/                 # [Go] stateful functions on Rivet Engine: namespaces, runner configuration
│   ├── cloudflare/             # [Go] Cloudflare API access: account and token configuration, the API client, errors, retries and rate limits
│   ├── edge/                   # [Go] edge functions: the EdgeRuntime port on Workers for Platforms, Worker uploads and cleanup
│   ├── github/                 # [Go] GitHub App
│   │                           # later: gitlab/ bitbucket/ (git), stripe/ (billing) as further integration libraries
│   └── ui/                     # [TS] Kumo setup (styles, color mode) and the components Kumo lacks
│
├── packages/                   # [TS] packages published to npm
│   └── sdk/                    # @cared/sdk: API client; later: @cared/runtime (function types and bindings), framework adapters
│
├── deploy/
│   ├── compose/                # local backing services: PostgreSQL, NATS, ClickHouse, RustFS, BuildKit, Kratos, Hydra, SpiceDB, Rivet Engine
│   └── helm/                   # Kubernetes chart — not created yet
│
├── tools/
│   └── nx-go/                  # local Nx plugin: Go modules → Nx projects
│
└── docs/
```

Directories marked "not created yet" are created when the work on them starts; every other directory already has a skeleton.

### 4.2 Dependency Direction

```text
apps/server  ──▶ store / auth / authz / jobs / bus / certs / logs / routing / buildplan ──▶ core
apps/server  ──▶ actors / edge / github ──▶ core
apps/builder ──▶ buildplan / jobs / edge ──▶ core
libs/edge    ──▶ cloudflare / core
apps/edge    ──▶ routing / bus / certs (read) / logs ──▶ core            (no store, jobs or auth)
apps/agent   ──▶ runtime / bus / logs ──▶ core                           (no store, jobs or auth)
apps/cli     ──▶ proto / buildplan                                       (a client of the public API only)
every app    ──▶ proto, telemetry
```

* `core` imports no in-repo module; `routing` depends only on `proto` (a pure library); `authz` and the integration libraries (`actors`, `cloudflare`, `github`) depend only on `core`; `edge` depends only on `core` and `cloudflare`, so Cloudflare credentials and API handling stay in one place and product logic stays out of it.
* Infrastructure libraries depend on `core` / `proto` and not on each other; an app wires them together where they combine.
* The data plane (`edge`, `agent`) must not import `store`, `jobs` or `auth`; it gets its configuration only from `bus`, and checks only tokens the control plane signed.
* Libraries depend on the OpenTelemetry API only; the apps install the SDK through `libs/telemetry`.
* These rules are enforced by depguard in `.golangci.yml`; to change them, change this section first.

### 4.3 Contract Conventions

* Sources live in `libs/proto/cared/<domain>/v1/`, use `edition = "2023"`, and are in package `cared.<domain>.v1`.
* Go uses the Opaque API; every public RPC has a `google.api.http` annotation in the AIP resource style (`GET /v1/accounts/{account_id}/projects/{project_id}`, `POST /v1/accounts/{account_id}/projects/{project_id}/deployments/{deployment_id}:promote`).
* Read-only RPCs are marked `idempotency_level = NO_SIDE_EFFECTS`; lists use cursor pagination (`page_size` / `page_token`).
* After changing a `.proto`, run `pnpm nx run proto:generate`; the generated code is committed with the change.
