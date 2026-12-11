# Supabase 的组织、授权与 API 模型

> [English](supabase.md) | 简体中文

> 供 cared 设计参考：托管版 Supabase 平台如何建模组织、成员、权限、凭证、项目数据的访问控制与公开 API，调查于 2026-12-09。本文与 [cloudflare.zh-CN.md](cloudflare.zh-CN.md)、[vercel.zh-CN.md](vercel.zh-CN.md) 配套；cared 采纳哪一方的做法，在 [architecture.zh-CN.md](../architecture.zh-CN.md) 中决定，不在本文。Supabase Auth 作为面向终端用户的产品，只在它授权访问项目数据时出现。

---

## 1. 来源与约定

* **Management API 的三份 OpenAPI 规范**，均下载于 2026-12-09：
  * [v1](https://api.supabase.com/api/v1-json)："Supabase API (v1)"，116 条路径、174 个操作，记为 **[spec-v1]**；
  * [v2](https://api.supabase.com/api/v2-json)："Supabase API (v2)"，65 条路径、85 个操作，记为 **[spec-v2]**；
  * [v0](https://api.supabase.com/api/v0-json)："Supabase API (Experimental)"，其中的接口随时可能变化，记为 **[spec-v0]**。

  标注了规范的数量均统计自这些文件。
* **文档与源码**：
  * [supabase.com/docs](https://supabase.com/docs)、[changelog](https://supabase.com/changelog) 与 [价格页](https://supabase.com/pricing)；
  * CLI（[supabase/cli](https://github.com/supabase/cli)）、客户端库（[supabase/supabase-js](https://github.com/supabase/supabase-js)）、Terraform provider（[supabase/terraform-provider-supabase](https://github.com/supabase/terraform-provider-supabase)）与 MCP 服务器（[supabase-community/supabase-mcp](https://github.com/supabase-community/supabase-mcp)）的源码。
* **[probe]** 表示对 `api.supabase.com` 发出未认证请求所观察到的行为。
* Management API 的路径均相对于 `https://api.supabase.com`。**未证实** 表示没有一手来源确认；**矛盾** 表示两个官方来源说法不一。两者汇总于 §10。

## 2. 身份

### 2.1 用户与组织

* **用户是登录身份。** `GET /v1/profile` 返回 `gotrue_id`、`primary_email` 与 `username` [spec-v1]；成员以 UUID 形式的 `user_id` 标识。经 SAML SSO 登录的账号，与同一邮箱的密码或 GitHub 账号是两个不同的账号（[SSO](https://supabase.com/docs/guides/platform/sso)）。
* **组织是租户**：项目属于组织，而不属于用户（[Transfer ownership](https://supabase.com/docs/guides/platform/project-transfer/transfer-ownership)）。组织承载套餐、账单、成员与安全设置。
  * `GET /v1/organizations` 以 `{id, slug, name}` 列出调用者所在的组织；`id` 已弃用，改用 `slug` [spec-v1]。
  * **slug** 是不透明的 20 字符字符串（示例 `tsrqponmlkjihgfedcba`），不是可读名称，也是路径中唯一使用的标识 [spec-v1]。
  * `GET /v1/organizations/{slug}` 另返回 `plan`（`free`、`pro`、`team`、`enterprise`、`platform`，最后一个没有文档）与发布通道。
  * `GET /v1/organizations/{slug}/entitlements` 返回功能开关，如 `project_scoped_roles`、`security.enforce_mfa`、`security.audit_logs_days`、`branching_limit`、`custom_domain` [spec-v1]。
* **没有个人范围。**
  * 每个用户注册时都会得到一个普通组织（[SSO](https://supabase.com/docs/guides/platform/sso)），它没有特殊的个人类型。
  * API 调用也没有默认组织，因为每个调用都会写明自己的项目或组织。
* **生命周期。** `POST /v1/organizations` 只接受 `name` [spec-v1]。删除只有 `DELETE /v0/organizations/{slug}` [spec-v0]，且须先删除所有项目（哪些角色可以删除，未证实）。

### 2.2 套餐与账单

* **套餐、付款方式与发票都属于组织**：同一组织内不能混用套餐，配额按其下所有项目合计（[Billing](https://supabase.com/docs/guides/platform/billing-on-supabase)）。创建项目时按项目指定的 `plan` 字段已弃用 [spec-v1]。
* **套餐**（[价格页](https://supabase.com/pricing)）：Free；Pro 每月 $25 起；Team 每月 $599 起；Enterprise 按合同。
* **计算资源按项目计费**（[Compute](https://supabase.com/docs/guides/platform/manage-your-usage/compute)）：
  * 按小时计费，按实例规格从 Nano、Micro 直到 16XL 及以上。
  * 付费套餐每月含 $10 计算额度，约够一个 Micro 项目。
  * 每个项目的附加项（`compute_instance`、`pitr`、`custom_domain`、`ipv4`、`log_drain`、MFA 方式等）在 `/v1/projects/{ref}/billing/addons` 管理 [spec-v1]。
* **免费套餐的限制**（[价格页](https://supabase.com/pricing)、[Billing FAQ](https://supabase.com/docs/guides/platform/billing-faq)）：
  * 最多两个活跃项目，按每个 Owner 或 Administrator 在其所有免费组织中合计；
  * 不活跃的项目一周后暂停。
* **消费上限**：Pro 套餐默认开启，覆盖用量，但不覆盖计算资源、分支、只读副本与附加项（[Cost control](https://supabase.com/docs/guides/platform/cost-control)）。

### 2.3 成员与邀请

* **邀请**（[Access control](https://supabase.com/docs/guides/platform/access-control)）：
  * 在组织设置中发出，有效期 24 小时。
  * 带项目级角色的邀请只能指定一个项目，接受后再添加更多。
  * 由 SSO 账号发出的邀请，只能由同一身份提供方的账号接受。
* **SSO 自动加入**：已验证邮箱域名的用户以默认角色加入（[SSO](https://supabase.com/docs/guides/platform/sso)）。
* **至少保留一名所有者**：最后一名 Owner 须先提拔或邀请另一名 Owner 才能离开（[Access control](https://supabase.com/docs/guides/platform/access-control)）。
* **接口**：
  * v1 只能读取成员（`GET /v1/organizations/{slug}/members`：`user_id`、`email`、`role_name`、`mfa_enabled`）[spec-v1]。
  * v2 可以管理成员，仅限 Team 与 Enterprise [spec-v2]：
    * `GET /v2/organizations/{slug}/members` 按游标分页，每个成员带 `roles[]`，元素为 `{name, scope: organization | project, projects}`；另有 `GET /v2/organizations/{slug}/roles`。
    * `GET|POST|DELETE /v2/organizations/{slug}/members/invitations`，每次请求最多 50 个邀请，含 `email`、`role`、`projects` 与 `require_sso`。
    * `PATCH /v2/organizations/{slug}/members/{user_id}/roles`：省略 `projects` 时设置组织角色，否则设置项目角色。
    * `DELETE /v2/organizations/{slug}/members/{user_id}`。

  没有接受邀请的 API。

## 3. 组织之上

* **组织之上没有更高的层**，文档和三份规范中都没有出现。一家公司若有多个组织，就有多份账单和多份成员名单。Cloudflare 与 Vercel 都为此加了 Organization 层，Supabase 没有。
* **Supabase for Platforms** 转而服务多租户产品（[blog](https://supabase.com/blog/supabase-for-platforms)、[guide](https://supabase.com/docs/guides/integrations/supabase-for-platforms)）：
  * 平台在自己拥有的组织里为每个客户创建一个项目（`POST /v1/projects`）。
  * 客户之后可以把项目 **认领** 到自己的组织（`GET /v1/oauth/authorize/project-claim`），平台保留 OAuth 访问权。
  * 认领 token 的接口标为内部接口 [spec-v1]。
  * `platform` 套餐值是否属于这项服务，未证实。

## 4. 组织之下：项目与分支

### 4.1 项目即数据库

* **项目是运行在独立服务器上的专属 Postgres 实例**，连同周围的服务：Data API（PostgREST）、Auth、Storage、Realtime、Edge Functions 与 GraphQL（[Compute](https://supabase.com/docs/guides/platform/manage-your-usage/compute)）。
  * 一切都按项目配置（`/v1/projects/{ref}/config/auth`、`/postgrest`、`/config/storage`、`/functions` 等）[spec-v1]。
  * 与 Vercel 的项目一样，它几乎容纳一切；不同的是，这个容器是有状态的数据库实例，而不是一组部署。
* **`ref`**：恰好 20 个小写字母，永不改变，用于每条路径和主机名 `<ref>.supabase.co`；旧的数字 `id` 已弃用 [spec-v1]。
* **创建**：`POST /v1/projects` [spec-v1]：
  * 必填：`organization_slug`、`name`、`db_pass`；
  * 可选：`region_selection`（具体区域代码，或 `americas`、`emea`、`apac` 之一的 `smartGroup`）、`desired_instance_size` 与 GitHub 仓库。
* **状态** 是 17 个值的枚举（`ACTIVE_HEALTHY`、表示暂停的 `INACTIVE`、`COMING_UP`、`RESTORING`、`RESIZING` 等）[spec-v1]。
  * 暂停与恢复：`POST /v1/projects/{ref}/pause` 与 `/restore` [spec-v1]。
  * 暂停的项目可恢复多久，文档有两种说法（矛盾，§10）。
* **删除**（`DELETE /v1/projects/{ref}`）是永久的，备份一并删除（[Delete project](https://supabase.com/docs/guides/platform/delete-project)）。
* **附加项**（[Read replicas](https://supabase.com/docs/guides/platform/read-replicas)、[Custom domains](https://supabase.com/docs/guides/platform/custom-domains)）：
  * 只读副本，按主库规格按小时计费；
  * 每个项目 **一个自定义域名或一个 vanity 子域名**，均为付费附加项。
* **在组织间转移**（[Project transfer](https://supabase.com/docs/guides/platform/project-transfer)）：
  * 先用 `POST /v2/projects/{ref}/transfers/previews` 预检，再用 `POST /v2/projects/{ref}/transfers` 带 `target_organization_slug` 转移 [spec-v2]。
  * 调用者必须是来源组织的 Owner，并在目标组织持有组织级角色。
  * 项目级角色、GitHub 连接或未付发票都会阻止转移。
  * 项目保留数据、URL 与 key，转移不可撤销（[Requirements](https://supabase.com/docs/guides/platform/project-transfer/requirements)）。

### 4.2 分支

* **分支就是项目**：有自己的实例、`ref`、凭证与 URL，通过 `parent_project_ref` 关联到父项目（[Branching](https://supabase.com/docs/guides/deployment/branching)）。因此每个 `/v1/projects/{ref}/...` 接口都适用于分支。
* **两类分支**：
  * **预览分支** 跟随 pull request，合并或关闭时删除；
  * **持久分支** 用作预发布环境。

  分支默认不带数据，除非设置 `with_data`。2026 年 5 月起，分支可以连接 Git，也可以不连接（[changelog](https://supabase.com/changelog/45702-developer-update-may-2026)）。
* **接口** [spec-v1]：
  * 在父项目下列出与创建（`/v1/projects/{ref}/branches`）；
  * 对分支本身操作（`/v1/branches/{branch_id_or_ref}`，下设 `/push`、`/merge`、`/reset`、`/restore`、`/diff`）。

  2026-11-16 起，合并到生产需要生产分支的写权限（[changelog](https://supabase.com/changelog/branch-merge-requires-production-write)）。
* 分支像项目一样按小时计费，不在消费上限与计算额度之内（[Branching usage](https://supabase.com/docs/guides/platform/manage-your-usage/branching)）。

## 5. 授权

### 5.1 两个平面

Supabase 以两种不同方式授权两类不同的事：

| 平面 | 主体 | 机制 |
| :--- | :--- | :--- |
| 控制平面 | 管理平台的成员、token 与 OAuth 应用 | 固定的组织角色，可按项目授予（§5.2），再由 token 权限收窄（§6） |
| 数据平面 | 读写项目数据的应用与终端用户 | API key 选择 Postgres 角色，JWT 标明用户，再由 Postgres 授权与行级安全决定（§7） |

Cloudflare 与 Vercel 在平台内部授权各自产品的数据；Supabase 则把这件事交给数据库。

### 5.2 组织角色

五个固定角色，没有自定义角色（[Access control](https://supabase.com/docs/guides/platform/access-control)）：

| 角色 | 套餐 | 能做什么 |
| :--- | :--- | :--- |
| Owner | 全部 | 一切，包括组织设置、添加 Owner 与转移项目 |
| Administrator | 全部 | Owner 以外的成员、账单、集成、OAuth 应用；创建、暂停与删除项目；项目设置与密钥 |
| Developer | 全部 | 项目内容：数据、Auth 用户、存储对象、函数、备份、开发分支；读取 key；不能改项目设置 |
| Read-only | Team、Enterprise | 查看；SQL 只能 `SELECT`，以带 `pg_read_all_data` 的角色执行 |
| No-access | Team、Enterprise | 什么都不能做，作为项目级角色的基底；只能在组织层授予（2026-10-05 起，[changelog](https://supabase.com/changelog/no-access-org-role)） |

* 所有角色都能列出成员、查看账单与审计日志。
* Owner 与 Administrator 管理网络限制、SSL 强制、API 设置与 secret key。
* Developer 管理数据，但不能改配置。

### 5.3 项目级角色

* 成员的角色可以按项目授予，而不是整个组织（[changelog](https://supabase.com/changelog/35172-project-scoped-roles-now-available-in-team-plans)、[价格页](https://supabase.com/pricing)）：
  * Team：预定义角色，2025-04-21 起；
  * Enterprise：价格页称支持自定义角色。
* 最小权限的做法是：组织层给 No-access，再在选定项目上授予角色；这样的成员看不到其他项目。
* 组织级角色覆盖现有与将来的项目。有项目级成员的项目不能转移（§4.1）。
* 与 Vercel 对照：
  * 思路相同，类似 Contributor 加项目角色。
  * 不同在于 Supabase 两层用同一套角色名，并提供授予角色的 API（§2.3）。

## 6. 控制平面的凭证

### 6.1 个人访问 Token

* **每个 token 都属于某个用户**，权限不超过所有者当前的角色，每次请求都会重新检查；没有组织所有的 token，也没有服务账号（[Personal access tokens](https://supabase.com/docs/guides/platform/personal-access-tokens)）。token 以 `Authorization: Bearer sbp_...` 发送。
* **限定范围的 token**（2026-10-06 正式可用，[changelog](https://supabase.com/changelog/scoped-personal-access-tokens-ga)）像 Cloudflare 的 token 一样收窄权限：
  * **资源**：一个组织中选定的项目，或选定组织中的全部项目；
  * **权限**：约 45 项命名权限，各分只读与读写，分为项目、数据库、应用服务、基础设施、账号与组织几类（如 Database config、API key secrets、Edge Functions、Production branches、Organization members）；
  * **过期**：预设选项，或一年内的任意日期；
  * **不可修改**：权限不能编辑，只能换一个新 token。

  * 被拒绝时返回 `403`，并列出 `missing_permissions`。
  * 这类 token 可用于 v1、v2、CLI 与 MCP 服务器。
* **旧式 token**：
  * 拥有用户在每个组织中的全部权限，包括之后才加入的组织。
  * 仍然有效，没有公布停用日期；在浏览器中执行 `supabase login` 仍会创建这种 token。
* **管理方式**：API 中没有管理 token 的接口；token 只能在控制台创建，若账号开启了 MFA，还须处于 MFA 会话中（[Org MFA](https://supabase.com/docs/guides/platform/mfa/org-mfa-enforcement)）。
* **泄露检测**：
  * Supabase 是 GitHub 密钥扫描的合作方，覆盖个人 token、限定范围的 token、OAuth token 与 secret key（[GitHub patterns](https://docs.github.com/en/code-security/reference/secret-security/supported-secret-scanning-patterns)）。
  * Supabase 收到报告后如何处理，未证实。

### 6.2 OAuth 应用

* **Owner 与 Administrator 在组织设置中发布 OAuth 应用**；用户为一个组织授权应用，该组织在授权页面上选择（[Build an integration](https://supabase.com/docs/guides/integrations/build-a-supabase-integration)、[OAuth flow](https://supabase.com/docs/guides/integrations/build-a-supabase-oauth-integration)）。
* **端点**（测试中）[spec-v1]：
  * `GET /v1/oauth/authorize`：可用 `organization_slug` 与 `project_ref` 预选组织和项目，MCP 客户端可带 `resource`。
  * `POST /v1/oauth/token`：支持授权码、刷新与 JWT bearer 三种授权方式；响应含 `project_refs`，`null` 表示全部项目。
  * `POST /v1/oauth/revoke`。

  PKCE 是推荐而非必需。访问令牌有效一天，刷新令牌每次轮换（[Database token access](https://supabase.com/docs/guides/integrations/build-a-supabase-oauth-integration/database-token-access-for-trusted-partners)）。
* **Scope** 共 13 个领域，各分 `:read` 与 `:write`：`analytics`、`analytics_config`、`auth`、`database`、`database_token_access`、`domains`、`edge_functions`、`environment`、`organizations`、`projects`、`rest`、`secrets`、`storage`。每个操作在 `x-oauth-scope` 中写明所需 scope（[OAuth scopes](https://supabase.com/docs/guides/integrations/build-a-supabase-oauth-integration/oauth-scopes)、[spec-v1]）。
* **限定访问**（2026-12-08 起公开 alpha，[changelog](https://supabase.com/changelog/scoped-access-oauth-apps-public-alpha)）：
  * 此前，一次授权覆盖整个组织，包括将来的项目。
  * 现在应用可以：
    * 以授权成员自己的角色行事，因此 Developer 无法授予 `projects:write`；
    * 让用户最多选择十个项目。
  * 两项设置一旦开启都不可撤回。
* **企业托管授权**（测试中，Team 与 Enterprise）：身份提供方签发的 ID-JAG 断言可直接换取 token，无需授权页面，但仅限 Owner 预先授权过的客户端（[Enterprise MCP authorization](https://supabase.com/docs/guides/platform/sso/enterprise-mcp-authorization)）。
* **数据库 token 访问**（私有 alpha，仅限受信任合作方）：OAuth token 直接用作 Postgres 密码，对应每个应用一个角色（[Database token access](https://supabase.com/docs/guides/integrations/build-a-supabase-oauth-integration/database-token-access-for-trusted-partners)）。
* **授权成员离开组织时**：授权仍保留，但失去对该组织的访问；Vercel 则在 30 天后移除集成。

## 7. 数据平面

### 7.1 API Key

* **Key 决定请求 `<ref>.supabase.co` 时使用的 Postgres 角色**（[API keys](https://supabase.com/docs/guides/api/api-keys)）：

  | Key | 角色 | 用途 |
  | :--- | :--- | :--- |
  | publishable `sb_publishable_...` | `anon`，带用户 JWT 时为 `authenticated` | 浏览器与应用；可以公开 |
  | secret `sb_secret_...` | `service_role`，绕过 RLS | 服务器；按 user agent 拒绝来自浏览器的请求 |
  | 旧式 `anon`、`service_role` | 同上 | 有效期十年的 HS256 JWT；将被淘汰 |

* Key 放在 `apikey` 请求头，用户 JWT 放在 `Authorization`。新的 key 是不透明字符串，由网关换成短期 JWT（[JWTs](https://supabase.com/docs/guides/auth/jwts)）。
* **可以有多个 secret key**：每个后端组件一个，各自可立即删除；每次查看 secret key 都会记入审计日志（[discussion](https://github.com/orgs/supabase/discussions/29260)）。
* **接口** [spec-v1]：
  * `/v1/projects/{ref}/api-keys`：用 `type` 与 `name` 创建，用 `?reveal=` 读取密钥值，`DELETE` 时可带 `was_compromised`；
  * `/api-keys/legacy`：关闭旧式 key。
* **旧式 key 的淘汰**：2025-11-01 之后创建的项目没有旧式 key；其淘汰日期有两种说法（矛盾，§10）。

### 7.2 JWT 签名密钥与第三方认证

* **非对称签名密钥**：2025-10-01 起成为默认（[Signing keys](https://supabase.com/docs/guides/auth/signing-keys)、[blog](https://supabase.com/blog/jwt-signing-keys)）。
  * 推荐 ES256，支持 RS256，不建议 HS256。
  * 公钥发布在 `https://<ref>.supabase.co/auth/v1/.well-known/jwks.json`。
* **轮换** 让密钥依次经过 `standby`、`in_use`、`previously_used` 与 `revoked`；私钥不能导出。在 `/v1/projects/{ref}/config/auth/signing-keys` 管理 [spec-v1]。
* **第三方认证**：
  * 来自 Clerk、Firebase Auth、Auth0、Cognito、WorkOS 或任意 OIDC 签发者的 JWT 都可作为用户 token，数据平面因而直接信任另一个身份提供方（[Third-party auth](https://supabase.com/docs/guides/auth/third-party/overview)）。
  * 在 `/v1/projects/{ref}/config/auth/third-party-auth` 管理 [spec-v1]。

### 7.3 行级安全

* **由 Postgres 决定**（[RLS](https://supabase.com/docs/guides/database/postgres/row-level-security)）：
  * 公开 schema 中的表都启用 RLS。
  * 每种操作一条策略，用 `auth.uid()` 与 `auth.jwt()` 判断；应依据 `app_metadata`，绝不能依据用户可改的 `user_metadata`。
  * 先检查授权（grant），再检查策略。
  * 对 `aal` 声明设限制性策略，可以要求 MFA。
* **其他服务沿用同一模型**：
  * Storage：在 `storage.objects` 上设策略（[Storage access](https://supabase.com/docs/guides/storage/security/access-control)）；
  * Realtime 的广播与在线状态：在 `realtime.messages` 上设策略（[Realtime authorization](https://supabase.com/docs/guides/realtime/authorization)）；
  * Edge Functions：校验 JWT（`verify_jwt`，默认开启）（[Functions auth](https://supabase.com/docs/guides/functions/auth)）。
* **后果**：一条策略写错，就会让数据经由由 schema 生成的每一个 API 暴露出去；Supabase 的 advisor 会标出没有启用 RLS 的表。

### 7.4 网络控制

* **网络限制**：CIDR 白名单只作用于 Postgres 与连接池，不作用于 HTTP API（[Network restrictions](https://supabase.com/docs/guides/platform/network-restrictions)）；接口为 `/v1/projects/{ref}/network-restrictions`，部分处于 alpha [spec-v1]。
* **其他控制**：
  * 数据库连接的 **SSL 强制**，默认关闭（[SSL enforcement](https://supabase.com/docs/guides/platform/ssl-enforcement)）；
  * 专属 **IPv4 地址** 附加项（[IPv4](https://supabase.com/docs/guides/platform/ipv4-address)）；
  * 供 CLI 使用的临时数据库角色，以及即时访问（测试中）[spec-v1]。

## 8. 组织安全

* **控制台的 SAML SSO**（Team 与 Enterprise）：按邮箱域名以默认角色自动加入；没有文档说明组映射或 SCIM（[SSO](https://supabase.com/docs/guides/platform/sso)）。
* **MFA 强制**（Pro 及以上，[Org MFA](https://supabase.com/docs/guides/platform/mfa/org-mfa-enforcement)）：
  * 按组织由 Owner 开启。
  * 未启用 MFA 的成员失去访问权，但仍是成员。
  * 个人访问 token 不受影响。
* **平台审计日志**（Team 与 Enterprise，[Platform audit logs](https://supabase.com/docs/guides/security/platform-audit-logs)）：
  * 记录控制台与 Management API 的操作，含操作者、token 类型、操作与对象。
  * 保留期按套餐而定；支持审计日志 drain；没有查询 API。
* **Auth 审计日志** 与平台审计日志分开，按项目记录终端用户的登录（[Auth audit logs](https://supabase.com/docs/guides/auth/audit-logs)）。

## 9. 公开 API

### 9.1 版本

* **一个主机，两种风格**：
  * `https://api.supabase.com/v1` 是主 API。
  * `/v2` 是第二份规范，主要增加新领域（平台 webhook、warehouse、compute、environments、log drain、成员），并重做了少数 v1 资源；对应的 v1 资源并未弃用 [spec-v1, spec-v2]。
  * 参考文档把两者混在一起，也没有成文的版本策略（[API reference](https://supabase.com/docs/reference/api/introduction)）。
* **稳定性按接口标注**：v1 中有 40 个操作标为实验性，带"Beta"或"Alpha"徽章，其中包括 SQL 接口与网络限制；套餐限制也以徽章标注 [spec-v1]。
* **弃用方式**：
  * 在操作与字段上标 `deprecated: true`，并在 changelog 中公告；没有 `Sunset` 响应头。
  * 例如 `logs.all` 接口：2026-07-23 公告，2026-09-23 起返回 `410`（[changelog](https://supabase.com/changelog/48235-migration-of-supabase-management-api-logs-all-analytics-endpoint-to-logs-endpoint)）。

### 9.2 路径与 ID

* **项目位于顶层**，不在组织之下：
  * `/v1/projects/{ref}/...` 占 v1 全部 174 个操作中的 151 个 [spec-v1]。
  * 组织只在创建项目时（请求体中的 `organization_slug`）和 `/v1/organizations/{slug}/...` 下出现。
  * 因为 `ref` 全局唯一，项目的路径无需包含上级。
* **分支** 既是项目（`/v1/projects/{branch_ref}/...`），又有自己的命名空间（`/v1/branches/{branch_id_or_ref}`，其中 UUID 形式已弃用）[spec-v1]。
* **ID** 都是不带前缀的不透明字符串：项目 `ref`、组织 `slug`、分支 UUID；函数、密钥与迁移按名称或版本寻址 [spec-v1]。只有凭证带前缀（`sbp_`、`sb_publishable_`、`sb_secret_`）。
* **路径示例** [spec-v1]：
  * `POST /v1/projects/{ref}/database/query`；
  * `POST /v1/projects/{ref}/functions/deploy?slug=`；
  * `POST /v1/projects/{ref}/secrets`（批量数组）；
  * `PATCH /v1/projects/{ref}/config/auth`；
  * `POST /v1/projects/{ref}/network-restrictions/apply`。

### 9.3 响应与错误

* **v1 没有信封** [spec-v1]、[probe]：
  * 直接返回资源或裸数组；错误为 `{"message": "..."}`，配合 HTTP 状态码。
  * 套餐不含某功能时，`402` 返回 `{message, error: {code: "entitlement_required", feature}}`。
* **v2 类似 JSON:API** [spec-v2]、[probe]：
  * 资源为 `{data: {id, type, attributes}}`，列表带 `links`，请求体也同样包装。
  * 错误为 `{error: {code, message, description, issues}}`，共 57 个字符串错误码（`validation_failed`、`project_not_found`、`rate_limit_exceeded` 等）。
  * 异步操作返回 `202`。

### 9.4 列表与写操作

* **分页因版本而异**：
  * v1 的多数列表是不分页的数组，少数用 offset 与 limit 或游标 [spec-v1]。
  * v2 用 `page[size]`（最大 100）、`page[after]` 与 `page[before]`，并给出现成的 `links`；排序用 `sort=-field`；过滤用 `filter[field]=op(value)`，支持 `eq`、`in`、`lt`、`and`、`or` 等运算符 [spec-v2]。
* **配置作为文档**：每个服务的设置是一个对象，整体读取、整体 patch（`/config/auth` 有 236 个字段）；`GET /v2/projects/{ref}/config` 一次返回全部配置 [spec-v1, spec-v2]。字段命名混用 snake_case 与 camelCase。
* **写操作**：
  * PATCH 用于部分更新，PUT 用于部分替换。
  * 动作作为子资源（`/pause`、`/restore`、`/apply`）。
  * `Idempotency-Key` 请求头只出现在迁移接口上 [spec-v1]。
* **通过 HTTP 执行 SQL**：
  * `POST /v1/projects/{ref}/database/query` 可执行任意语句；用 `read_only` 或 `/read-only` 变体则只读。
  * TypeScript 类型与 PostgREST 的 OpenAPI 文档都由 schema 生成 [spec-v1]。

### 9.5 限流

* **每分钟 120 次**：
  * 按调用者、按项目或组织、按接口计算。
  * 调用者依次按 OAuth 应用、用户（同一用户的所有 token 共用一份额度）、IP 地址识别（[API reference](https://supabase.com/docs/reference/api/introduction)）。
  * 部分接口更严格：日志与用量每分钟 30 次，自定义域名操作每分钟 10 次。
* **响应头与计数范围**：
  * 响应头为 `X-RateLimit-Limit`、`X-RateLimit-Remaining`、`X-RateLimit-Reset`，超限返回 `429`。
  * 对项目自身 API 的请求不计入。

### 9.6 数据平面 API

* **每个项目在 `https://<ref>.supabase.co` 下经同一网关提供自己的 API**（[API](https://supabase.com/docs/guides/api)、[supabase-js](https://github.com/supabase/supabase-js/blob/master/packages/core/supabase-js/src/SupabaseClient.ts)、[S3](https://supabase.com/docs/guides/storage/s3/authentication)）：
  * `/rest/v1`：PostgREST，由 schema 生成；
  * `/graphql/v1`：pg_graphql；
  * `/auth/v1`；
  * `/storage/v1`：另在 `<ref>.storage.supabase.co` 提供 S3 兼容端点；
  * `/realtime/v1` 与 `/functions/v1`。
* 各服务沿用其上游项目的约定（PostgREST 的请求头与错误，Auth 带日期的 `X-Supabase-Api-Version` 请求头）；路径中的 `/v1` 只是前缀，不是共同的契约。网关是 Envoy（[Architecture](https://supabase.com/docs/guides/getting-started/architecture)）。

### 9.7 规范、SDK、CLI 与 MCP

* **CLI 由规范生成**（[ADR 0031](https://github.com/supabase/cli/blob/develop/docs/adr/0031-go-cli-removal.md)、[ADR 0005](https://github.com/supabase/cli/blob/develop/docs/adr/0005-openapi-driven-code-generation.md)）：
  * 已用 TypeScript 重写，Go 版 CLI 于 2026-09-14 移除。
  * 客户端由 v1 与 v2 两份规范生成，并有定时任务检查漂移。
* **Terraform provider** 封装的是旧 CLI 生成、现已冻结的 Go 客户端，覆盖项目、分支、key、函数、密钥，以及以 JSON 文档表示的设置（[terraform-provider-supabase](https://github.com/supabase/terraform-provider-supabase)）。
* **supabase-js** 是数据平面 SDK；Management API 由一个社区包封装（[supabase-management-js](https://github.com/supabase-community/supabase-management-js)）。
* **MCP 服务器** 位于 `https://mcp.supabase.com/mcp`（[Supabase MCP](https://supabase.com/mcp)）：
  * 认证用 OAuth 动态客户端注册，或用 token。
  * 工具分组覆盖数据库、日志、函数、分支、项目与文档。
  * `read_only=true` 以只读用户执行 SQL，`project_ref=` 把它限定到一个项目。

### 9.8 Webhook 与日志

* **平台 webhook**（v2）[spec-v2]：
  * 按项目或组织配置端点。
  * 22 种事件类型，命名为 `v1.<resource>.<action>`（`v1.project.paused`、`v1.organization.member.role.updated` 等）。
  * 按 Standard Webhooks 签名，可列出投递记录并重试。
  * 目前还没有指南文档。
* **数据库 webhook** 是在 Postgres 内部调用 `pg_net` 的触发器（[Database webhooks](https://supabase.com/docs/guides/database/webhooks)）。
* **日志与 log drain**：
  * 日志用 SQL 在 `/v1/projects/{ref}/analytics/endpoints/logs` 查询，时间范围最多一天；另有 Prometheus 指标端点 [spec-v1]。
  * **log drain**（Pro 及以上）可发往 HTTP、OTLP、Datadog、S3 等，经 v2 管理（[Log drains](https://supabase.com/docs/guides/telemetry/log-drains)）。

## 10. 不一致与待解问题

* **两种 API 风格。** v1 与 v2 的信封、错误、分页与过滤各不相同；部分资源（成员、组织下的项目、分支创建）两边都有，且都未弃用。
* **命名与方法。**
  * 同一个 API 中混用 snake_case 与 camelCase。
  * 有的读取用 `POST`（`network-bans/retrieve`）。
  * 同一个资源同时有 `PUT` 与 `PATCH`。
* **套餐限制。** v2 的邀请 schema 说 Read-only 与 No-access 需要 Enterprise；角色更新 schema 与访问控制文档则说 Team 或 Enterprise。
* **日期**：
  * 暂停的免费项目可恢复 90 天（2024 年 changelog）还是一年（升级指南）；
  * 旧式 API key 于"2027 年初"（API keys 页面）还是"2026 年底"（较早的博客与讨论）淘汰；
  * 分支功能在其控制台指南中既被称为 alpha，又被称为 beta。
* **未证实**：
  * 谁可以删除组织（只有实验性的 v0 API 提供此操作）；
  * `platform` 套餐的含义；
  * v2 的 `environments` 接口，只见于规范；
  * 密钥扫描报告之后会发生什么；
  * secret key 上 `secret_jwt_template` 的用途；
  * 限定范围的 token 有哪些过期预设。

## 11. 与 Cloudflare、Vercel 对照，及对 cared 的提示

| | Cloudflare | Vercel | Supabase |
| :--- | :--- | :--- | :--- |
| 租户 | 账号 | 团队 | 组织 |
| 租户之上 | Organization（测试中） | Organization（私有测试） | 无 |
| 租户之下 | 各产品自己的资源 | 项目（部署） | 项目（数据库实例及其服务） |
| 控制平面授权 | 策略：权限组 × scope | 固定角色、项目角色、附加权限 | 固定角色，组织级或按项目 |
| 数据平面授权 | 同一套策略、绑定 | 部署保护 | Postgres 角色与行级安全 |
| Token | 用户或账号所有，携带策略 | 用户所有，只有 scope | 用户所有，资源 × 只读或读写权限 |
| URL 中的租户 | 路径 | 查询参数 | 无：项目凭全局唯一的 `ref` 位于顶层 |
| 版本 | 单一版本 | 每个操作各有版本 | v1 与 v2 并存，稳定性按接口标注 |
| 信封 | `{success, errors, result}` | 无 | v1 无，v2 类似 JSON:API |
| 限流 | 每个主体一份额度 | 按接口的命名限额 | 每个接口与范围每分钟 120 次 |
| 生成的客户端 | SDK、Terraform、CLI | SDK | CLI（Terraform 经由旧客户端） |

以下是决定 cared 设计时值得权衡的观察，均非决定：

* **Supabase 给出了容器问题的第三种答案。**
  * 它的项目是带服务的数据库实例，在 cared 的模型里更接近一种产品资源（数据库），而不是大一统容器。
  * 分支说明，环境可以就是关联到父项目的更多实例。
* **控制平面与数据平面分离**，在 Supabase 上最清楚：
  * 平台角色永远不会触及行级数据；数据平面信任 JWT，包括外部身份提供方签发的 JWT。
  * cared 自己的数据产品可能也需要同样区分"谁管理资源"与"谁使用资源"。
* **值得借鉴的**：
  * 限定范围的 token：资源 × 带只读或读写的命名权限，受所有者当前角色约束，并返回 `missing_permissions`；
  * 按项目授予角色，以 No-access 作为基底；
  * 多个命名、可单独吊销的 secret key，查看密钥值要留审计记录；
  * 非对称签名密钥，有明确的轮换状态并发布 JWKS；
  * 按 Standard Webhooks 签名的 webhook；
  * 由规范生成、并检查漂移的 CLI。
* **应当避免的**：
  * 两种 API 风格并存；
  * 项目不在租户的路径下，使租户成为隐含的；
  * 把配置做成巨大的扁平对象；
  * 字段命名随接口而变；
  * 旧式 token 悄悄获得之后加入的组织的访问权。
