# Cloudflare 的账号、授权与 API 模型

> [English](cloudflare.md) | 简体中文

> 供 cared 设计参考：Cloudflare 如何建模账号、成员、权限、凭证与公开 API，调查于 2026-12-09。cared 沿用 Cloudflare 的账号模型（架构 §3.1），因此本文记录 Cloudflare 的做法及其不一致之处；cared 采纳什么，在 [architecture.zh-CN.md](../architecture.zh-CN.md) 中决定，不在本文。[vercel.zh-CN.md](vercel.zh-CN.md) 与 [supabase.zh-CN.md](supabase.zh-CN.md) 以同样方式调查了 Vercel 与 Supabase，并与本文对照。

---

## 1. 来源与约定

* **OpenAPI 规范**：[cloudflare/api-schemas](https://github.com/cloudflare/api-schemas)（`openapi.json`，2026-12-09 的 main 分支），下文记为 **[spec]**。标 [spec] 的数量均统计自该文件。
* **文档**：[developers.cloudflare.com](https://developers.cloudflare.com)、[changelog](https://developers.cloudflare.com/changelog/) 与 [blog.cloudflare.com](https://blog.cloudflare.com)。
* API 路径均相对于 `https://api.cloudflare.com/client/v4`。
* **未证实** 表示没有一手来源确认；**矛盾** 表示两个官方来源说法不一。两者汇总于 §9。

## 2. 身份

### 2.1 用户与账号

* **用户是登录身份**：一个邮箱，加上密码、2FA 与个人偏好（`GET`/`PATCH /user`）。用户本身不持有资源，只通过账号成员关系访问资源。字段包括 `id`、`email`、姓名、`two_factor_authentication_enabled`、`two_factor_authentication_locked`（所属某个账号要求 2FA）与 `suspended` [spec]。
* **账号是租户**：拥有 zone 与所有账号级产品、成员、账单资料、订阅、账号所有的 API token 与审计日志（[Accounts and zones](https://developers.cloudflare.com/fundamentals/setup/accounts-and-zones/)）。账号对象 [spec]：

  | 字段 | 说明 |
  | :--- | :--- |
  | `id` | 32 位十六进制 |
  | `name` | 最多 65 个 UTF-8 字节 |
  | `type` | `standard` 或 `enterprise`，只读 |
  | `created_on` | 只读 |
  | `settings` | `enforce_twofactor`、`abuse_contact_email` |
  | `managed_by` | 所属的上级与根 Organization（若有，§3） |

* **一个用户可属于多个账号**，每个账号一条成员关系；登录后控制台列出全部账号。`GET /accounts` 列出调用者能访问的账号。

### 2.2 账号的生命周期

* **创建。** 注册会同时创建用户及其第一个账号，以邮箱命名（[Create account](https://developers.cloudflare.com/fundamentals/account/create-account/)）。用户注册满七天、且是某个已有账号的 Super Administrator 时，最多可再建五个账号，只能是 Free 套餐。经 API 创建用 `POST /accounts`，需用户所有的 token；账号所有的 token 不能创建账号。请求体为 `name`，加上 `standalone: true`（自助账号）或 `unit: {id}`（建在某个 Organization 或 tenant 之下）二选一；`type` 已弃用；创建 Free 账号可能要求 `Idempotency-Key` 请求头 [spec]。
* **删除。** `DELETE /accounts/{account_id}` 仅限 tenant 管理员 [spec]。自助用户不能直接删除账号：删除用户时，会一并删除该用户是最后一名成员或主要所有者的账号，前提是先取消订阅、移除域名（[Delete account](https://developers.cloudflare.com/fundamentals/user-profiles/delete-account/)）。

### 2.3 成员与邀请

* **账号侧** 是 `/accounts/{account_id}/members`（列表、创建、读取、替换、删除）[spec]。成员有 `id`、`email`、`status`、`user {id, email, 姓名, 2FA}` 及其授权。授权有两种形态：
  * **旧式角色**：`roles: [role_id]`，每个角色带一张按领域划分的粗粒度 `permissions` 表，形如 `{read, write}`（`dns`、`billing`、`zones` 等）；
  * **策略**：`policies: [{access, permission_groups, resource_groups}]`（§5.3）。

  `POST` 接受任一形态，另有 `status`：默认 `pending` 会发出邀请，`accepted` 直接加入。
* **用户侧** 是 `/memberships` [spec]：列出用户的成员关系（`status` 为 `accepted`、`pending` 或 `rejected`），用 `PUT /memberships/{id}` 接受或拒绝邀请，用 `DELETE` 退出。`/user/invites` 展示邀请，包含 `expires_on`、`status`（`pending`、`accepted`、`rejected`、`expired`），账号则沿用旧名 `organization_id`。
* **谁能邀请。** 邮箱已验证的 Super Administrator；每份邀请至少带一条策略，被邀请者接受前显示为 Pending（[Manage members](https://developers.cloudflare.com/fundamentals/manage-members/manage/)）。Enterprise 账号可以跳过邮件确认。
* **Super Administrator。** 只有 Super Administrator 角色能管理成员与账单资料，且 Super Administrator 之间可以互相撤销。Cloudflare 建议设置多名；没有文档说明最后一名不能移除（未证实），SCIM 排障文档还描述了把他们全部移除后如何恢复（[Roles](https://developers.cloudflare.com/fundamentals/manage-members/roles/)、[SCIM troubleshooting](https://developers.cloudflare.com/fundamentals/account/account-security/scim-setup/troubleshooting/)）。

### 2.4 用户组

* 用户组是一个账号内的成员分组，持有策略。成员的实际权限是自身策略与所在全部用户组策略的并集（[User groups](https://developers.cloudflare.com/fundamentals/manage-members/user-groups/)；2025-06-23 GA）。
* 接口为 `/accounts/{account_id}/iam/user_groups` 与 `.../user_groups/{id}/members` [spec]。用户组可经 SCIM 从身份提供方同步；同步来的组不能在 Cloudflare 中修改。

## 3. 账号之上：Organization 与 Tenant

* **Organization**（2026-04-06 起公开测试，未见 GA 公告）把账号组织起来：被邀请进 Organization 的成员可以访问其下每个账号（[Organizations](https://developers.cloudflare.com/fundamentals/organizations/)）。
  * 创建需要 Enterprise 账号的 Super Administrator；之后任何套餐的账号都可以由它自己的 Super Administrator 加入，一个账号只能属于一个 Organization。
  * 两种类型，创建时确定：**Enterprise**（扁平，用标签分组账号）与 **MSSP/Distributor**（由 Cloudflare 创建，最多五级子 Organization）。
  * 目前唯一的角色是 **Organization Super Administrator**：它隐式地是每个子账号的 Super Administrator，无需在那里拥有成员关系；只读、账单与审计角色尚在计划中（[For enterprise](https://developers.cloudflare.com/fundamentals/organizations/for-enterprise/)）。
  * 限制：多数 Organization 操作需要 Global API Key，因为用户 token 不能持有 Organization 权限；移出账号要找支持团队（[Limitations](https://developers.cloudflare.com/fundamentals/organizations/limitations/)）。
  * 接口 [spec]：
    * `/organizations`，支持 `containing.account`、`parent.id` 等过滤，用 `page_token`/`page_size` 分页；
    * `/organizations/{id}/accounts`、`/profile`、`/members`（含 `members:batchCreate`）、`/invites/{code}`、`/logs/audit`；
    * `POST /accounts/{account_id}/move`。

    其风格与 API 其余部分不同：用 `create_time` 而不是 `created_on`，用类似 Google AIP 的自定义方法（`:batchCreate`），邀请状态用动词 `accept`/`reject` 而不是 `accepted`/`rejected`。
* **Tenant** 是较早的合作伙伴与经销商计划：tenant 是一种特殊账号，容纳客户账号；其管理员默认是其中一切的 Super Administrator（[Tenant structure](https://developers.cloudflare.com/tenant/structure/)）。合作伙伴用 `POST /accounts` 加 `unit.id` 创建客户账号。规范现在把 `/tenants/...` 与 `/user/tenants` 的响应称为旧形态，并指向 `/organizations` [spec]：Organization 是同一层级换了新面孔。

## 4. 账号之下：Zone 与产品

* **两级资源。** 账号级产品位于 `/accounts/{account_id}/...` 下：Workers 脚本、Pages、R2、D1、KV、Queues、Vectorize、Hyperdrive、IAM、账单。zone 级配置位于 `/zones/{zone_id}/...` 下：DNS 记录、防火墙规则、自定义主机名、Worker 的 *路由*（而 Worker *脚本* 是账号级的）（[Accounts and zones](https://developers.cloudflare.com/fundamentals/setup/accounts-and-zones/)）。
* **多态归属。** 有些资源既可属于账号也可属于 zone，路径为 `/{account_or_zone}/{account_or_zone_id}/...`，如 rulesets 与 Access 应用（78 条路径 [spec]）。
* **zone 终身属于一个账号。** `POST /zones` 需要 `account.id`，`PATCH /zones/{id}` 不能更改它 [spec]。迁移域名就是在新账号中重新添加并切换 nameserver；旧 zone 14 天后清除，其记录、证书与设置都不会迁移（[Move a domain](https://developers.cloudflare.com/fundamentals/manage-domains/move-domain/)）。只有 Organization 能整体迁移账号。
* **账号与产品之间没有容器。** 每个产品按自身语义命名资源：zone、Worker 脚本、R2 bucket、D1 数据库、KV 命名空间、Pages 项目。

## 5. 授权

### 5.1 概念

Cloudflare 的模型有四层，成员、用户组与 token 共用（[Policies](https://developers.cloudflare.com/fundamentals/manage-members/policies/)、[Scope](https://developers.cloudflare.com/fundamentals/manage-members/scope/)）：

| 层 | 含义 | 示例 |
| :--- | :--- | :--- |
| 权限（permission） | 对一种资源的一个动作；只出现在规范的 `x-cfPermissionsRequired` 中 | `#dns_records:edit`、`com.cloudflare.edge.r2.bucket.read` |
| 权限组（permission group） | 一个产品的一组命名权限，分读与写 | `Workers Scripts Write`、`DNS Read` |
| 资源组（resource group，即 scope） | 授权作用于哪些资源 | 一个账号、若干 zone、一个域名组、单个资源 |
| 策略（policy） | 主体 + 权限组 + 资源组 + `allow`/`deny` | 一名成员的一项授权 |

控制台里显示的"角色"，就是面向成员的权限组。规范中每个 API 操作都注明了授予它的 token 权限组（`x-api-token-group`），约 760 个操作还注明了底层权限 [spec]：控制台、成员角色与 token 背后是同一份权限目录。授权只做叠加，默认拒绝（[Permissions best practices](https://blog.cloudflare.com/permissions-best-practices/)）。

### 5.2 角色

角色列在 `GET /accounts/{account_id}/roles` [spec] 与 [Roles](https://developers.cloudflare.com/fundamentals/manage-members/roles/) 页面。共三类，必须与所用的 scope 相匹配：

* **账号级角色**（约 90 个）：
  * 通用角色：Super Administrator - All Privileges；Administrator（除成员与账单外的一切）；Administrator Read Only；Minimal Account Access；API Token Provisioning。
  * 产品角色：Billing、Analytics、Audit Logs Viewer、DNS、Firewall、Cloudflare R2 Admin/Read、Workers Platform Admin/Read-only、Hyperdrive、Vectorize、Secrets Store 等。
* **域名级角色**：Domain Administrator、Domain Administrator Read Only、Domain DNS、Bot Management、Cache Domain Purge 等，作用于指定 zone 或域名组。
* **资源级角色**：作用于单个 Access 应用、身份提供方、策略与服务 token，以及 Gateway 列表与策略、Tunnel。Roles 页面称其为 beta，博客则说已于 2026 年 4 月 GA（矛盾）。
* **细粒度开发者平台角色**（[Workers authorization](https://developers.cloudflare.com/workers/authorization/)、[博客，2026-09-15](https://blog.cloudflare.com/workers-granular-authorization/)）：
  * 四级：Metadata Read-Only < Content Read-Only < Editor < Admin。
  * 三种 scope：整个平台、单个产品、单个资源（一个 Worker）。
  * Editor 可以部署，但不能创建或删除；部署带绑定的 Worker 只需该 Worker 的 Editor。
  * D1、R2、KV 将随后支持。旧权限组如 Workers Scripts Write 继续可用。

### 5.3 成员的策略

* 成员策略形如 `{id, access: allow|deny, permission_groups: [{id}], resource_groups: [{id}]}` [spec]。每条策略恰好一个 scope；成员可持有任意多条策略，权限取其并集，也包括所在用户组的策略。
* **成员的权限组** 列在 `/accounts/{account_id}/iam/permission_groups`，每项为 `{id, name, meta {label, scopes, category, ...}}` [spec]。
* **资源组** 在 `/accounts/{account_id}/iam/resource_groups` 创建，形如 `{name, scope: {key, objects: [{key}]}}` [spec]。key 如 `com.cloudflare.api.account.<account_id>` 与 `com.cloudflare.api.account.zone.<zone_id>`，`*` 表示整个账号。域名组由 Super Administrator 在控制台创建。
* 成员策略中 `deny` 的作用没有文档说明（未证实）；token 的则有（§6.1）。

## 6. 凭证

### 6.1 API Token

| | 用户所有 | 账号所有 |
| :--- | :--- | :--- |
| 接口 | `/user/tokens`、`/user/tokens/verify` | `/accounts/{account_id}/tokens`、`.../tokens/verify` |
| 谁能创建 | 任何用户，权限不超过自身访问范围 | Super Administrator 或 API Token Provisioning 角色，权限不超过创建者 |
| 生命周期 | 随用户的访问权结束 | 服务主体：创建者离开后仍然有效 |
| 数量上限 | 每用户 50 个 | 每账号 500 个 |
| 可见性 | 用户本人 | Super Administrator 可见全部；其他人只见自己创建的 |

来源：[Account-owned tokens](https://developers.cloudflare.com/fundamentals/api/get-started/account-owned-tokens/)、[Limits](https://developers.cloudflare.com/fundamentals/api/reference/limits/)。

* **字段** [spec]：
  * 可设置：`name`、`policies`、`condition.request_ip {in, not_in}`（CIDR）、`not_before`、`expires_on`、`status`（`active`、`disabled`、`expired`）。
  * 只读：`issued_on`、`modified_on`、`last_used_on`、`token_prefix`、`token_suffix`（末四位）。
  * 账号 token 另有 `creator_email_at_creation`，以及 `provisioner_type`/`provisioner_id`（由 OAuth 客户端签发时设置）。
* **token 策略** 的字段名与成员策略不同：`{effect: allow|deny, permission_groups, resources}`，其中 `resources` 是资源 key 的映射，而不是资源组。例如某一账号下的全部 zone 写作 `{"com.cloudflare.api.account.<id>": {"com.cloudflare.api.account.zone.*": "*"}}`。求值顺序为：显式拒绝，然后显式允许，其余一律拒绝（[Create via API](https://developers.cloudflare.com/fundamentals/api/how-to/create-via-api/)）。
* **token 的权限组** 是另一份目录：`/user/tokens/permission_groups` 与 `/accounts/{account_id}/tokens/permission_groups`，每项为 `{id, name, category, is_selectable, scopes}` [spec]。
  * `scopes` 取值为 `com.cloudflare.api.user`、`com.cloudflare.api.account`、`com.cloudflare.api.account.zone`、`com.cloudflare.edge.r2.bucket` 之一；`is_selectable` 表示调用者能否授予该组。
  * 名称为 `<Product> Read` 与 `<Product> Write`，控制台里则叫 Edit（[Permissions](https://developers.cloudflare.com/fundamentals/api/reference/permissions/)）。
  * 平台级 scope 只对成员开放；token 只能选产品级的权限组。
* **密钥** 只显示一次，在创建与轮换时（`PUT .../tokens/{id}/value`，保留权限、更换密钥）（[Roll a token](https://developers.cloudflare.com/fundamentals/api/how-to/roll-token/)）。
* **用 token 创建 token** 需要 "API Tokens Write" 权限，它只通过 "Create Additional Tokens" 模板提供，Cloudflare 建议不要与其他权限组合。控制台模板与预填参数的模板 URL 覆盖常见的授权组合（[Templates](https://developers.cloudflare.com/fundamentals/api/reference/template/)）。
* **格式**（[Token formats](https://developers.cloudflare.com/fundamentals/api/get-started/token-formats/)，2026 年）：前缀 + 40 个字符 + 校验和。
  * 前缀：`cfut_` 用户 token，`cfat_` 账号 token，`cfk_` Global API Key，`cfoat_` Wrangler OAuth 访问令牌，`cfast_` Access 服务 token 的密钥。
  * 前缀让密钥扫描器（包括 GitHub Secret Scanning）能发现泄露；泄露的 token 会被自动吊销并标为 Exposed。
  * 旧的无前缀 token 继续可用。

### 6.2 旧式密钥

* **Global API Key**（`X-Auth-Email` + `X-Auth-Key`）：每个用户一把，拥有用户的全部权限，没有过期或 IP 限制；仍保留但不推荐（[API keys](https://developers.cloudflare.com/fundamentals/api/get-started/keys/)）。Organization 仍依赖它（§3）。
* **Origin CA key**（`X-Auth-User-Service-Key`，前缀 `v1.0-`）：2026-03-19 弃用，2026-09-30 终止，由带 SSL and Certificates Edit 的 token 替代（[Deprecations](https://developers.cloudflare.com/fundamentals/api/reference/deprecations/)）。规范中仍列着该请求头。
* **关闭 API 访问。** Enterprise 的 Super Administrator 可以为整个账号或单个成员禁用 API 访问（[Control API access](https://developers.cloudflare.com/fundamentals/api/how-to/control-api-access/)）；成员关系上显示为 `api_access_enabled`。

### 6.3 OAuth

* **第三方 OAuth 客户端** 于 2026-06-03 起对所有套餐自助开放，基于 Ory Hydra 构建（[OAuth](https://developers.cloudflare.com/fundamentals/oauth/)、[博客](https://blog.cloudflare.com/oauth-for-all/)）。客户端在 `/accounts/{account_id}/oauth_clients` 管理（含 `rotate_secret`）[spec]。
* **流程。** 仅授权码流程，使用客户端密钥或 PKCE（S256）；Cloudflare 自己的客户端（Wrangler、cf CLI）可用其他流程。端点位于 `https://dash.cloudflare.com/oauth2/`，支持 OpenID 发现。
* **可见性。** 新客户端是私有的，只有所属账号的成员能授权它。转为公开不可撤回，且需要经验证的客户端 URL（DNS TXT 记录）、名称、logo 与 scope。
* **Scope**：
  * 以点分隔，沿用 token 的权限名（`account.read`、`workers-platform.write`）；`GET /oauth/scopes` 列出全部 [spec]。
  * 可选 scope 允许用户拒绝其中一部分，2026-08-20 起 GA。
  * 授权时，用户选择应用可以访问哪些账号。
  * Wrangler 自己的登录仍用旧的冒号分隔 scope（`workers_scripts:write`、`d1:write` 等）。
* **账号侧控制。** 用户在个人资料中撤销应用；管理员可以禁止向公开应用授权。经 OAuth 签发的 token 以 `provisioner_type` 标记。

### 6.4 绑定

运行在 Cloudflare 上的代码不持有凭证：Worker 绑定把权限与 API 合为一体，在部署时检查，而不是每次调用时检查（[Bindings](https://developers.cloudflare.com/workers/runtime-apis/bindings/)）。部署绑定了 KV、R2 或 D1 的 Worker，只需该 Worker 的 Editor。

## 7. 账号安全

* **控制台 SSO**：
  * 所有套餐免费，按邮箱域名强制，对该域名的所有用户跨账号生效。
  * 用 DNS TXT 记录证明域名所有权，身份提供方在 Zero Trust 中配置。
  * 接口为 `/accounts/{account_id}/sso_connectors`（[Dashboard SSO](https://developers.cloudflare.com/fundamentals/manage-members/dashboard-sso/)）。
* **2FA。** 用户可用 WebAuthn、TOTP 或邮件验证码；Super Administrator 可要求所有成员启用 2FA（`settings.enforce_twofactor`），被邀请者须先启用才能接受邀请（[2FA](https://developers.cloudflare.com/fundamentals/user-profiles/2fa/)）。
* **审计日志**（[Audit logs](https://developers.cloudflare.com/fundamentals/account/account-security/audit-logs/)）：
  * v2：
    * 接口为 `/accounts/{account_id}/logs/audit`、`/organizations/{id}/logs/audit`，覆盖约 95% 的产品，同时记录控制台与 API 的操作。
    * 条目记录：
      * 操作者（`user`、`account` token、`cloudflare_admin`、`delegated_service`、`system`，附 `token_id`）；
      * 入口（`dash`、`api`、`api_token`、`oauth` 等）；
      * 操作及结果、资源，以及原始请求（`cf_ray_id`、方法、状态码）。
    * 读操作也会记录，只是控制台不显示。
    * `since` 与 `before` 必填，按游标分页。
    * 保留 18 个月，控制台显示 90 天；Logpush 数据集为 `audit_logs_v2`。
  * v1（`/accounts/{account_id}/audit_logs`、`/user/audit_logs`）仍在，退役时间待公布。
* **账单** 属于账号：`/accounts/{account_id}/billing/profile`、`/subscriptions`、`/billing/usage` [spec]。

## 8. 公开 API

### 8.1 版本

* 约十年只有一个主版本：`https://api.cloudflare.com/client/v4`。Cloudflare 表示，让客户端掉队的 v5 不可取，正在设计一种不破坏旧客户端的主版本发布方式，尚未公布（[Forge，2026-09-28](https://blog.cloudflare.com/forge-open-source-generation-pipeline/)）。
* 各产品改在 v4 路径内为资源加版本，如 `/accounts/{id}/vectorize/v2/indexes`。
* **弃用**：
  * 每条列出弃用日期、终止日期与替代方案，近期条目两者相隔约三到七个月，并提供 RSS（[Deprecations](https://developers.cloudflare.com/fundamentals/api/reference/deprecations/)）。
  * 已弃用的路由返回 `Deprecation` 头和 `Link: <...>; rel="successor-version"`；未提及 `Sunset` 头。

### 8.2 路径与 ID

* 规范共 2,487 条路径、约 4,000 个操作：`/accounts` 下 1,669 条，`/zones` 下 362 条，`/user` 下 35 条，`/organizations` 下 12 条 [spec]。
* **ID** 多为 32 位小写十六进制（`identifier` schema）。有的产品用 UUID（D1 数据库），有的直接用用户起的名字作 key（R2 bucket、Worker 脚本、Workflows）。
* 示例 [spec]：
  * `PUT /accounts/{account_id}/workers/scripts/{script_name}`（上传 Worker，按名创建或替换）
  * `GET /accounts/{account_id}/r2/buckets/{bucket_name}`
  * `POST /accounts/{account_id}/d1/database/{database_id}/query`（动作作为子路径）
  * `/accounts/{account_id}/storage/kv/namespaces/{namespace_id}/values/{key_name}`
  * `/zones/{zone_id}/dns_records/{dns_record_id}`
* **命名因团队而异**：
  * 路径段有 snake_case（`dns_records`），也有 kebab-case（`ai-search`）；
  * 集合有单数（`d1/database`），也有复数；
  * 只有部分产品带分组前缀（`storage/kv`）。

  Cloudflare 在 [cf CLI 发布文](https://blog.cloudflare.com/cloudflare-cf-cli-launch/) 中承认了这种漂移。

### 8.3 响应与错误

* **所有响应使用同一个信封** [spec]：

  ```json
  {
    "success": false,
    "errors": [{ "code": 7003, "message": "No route for the URI", "documentation_url": "...", "source": { "pointer": "/name" } }],
    "messages": [],
    "result": null,
    "result_info": { "page": 1, "per_page": 20, "count": 20, "total_count": 120, "total_pages": 6 }
  }
  ```

* **HTTP 状态码很粗**：许多操作只声明 `200` 与笼统的 `4XX`，细节由数字的 `errors[].code`（1000 以上，按产品划分）承载。没有公开的错误码目录。`429` 表示限流。
* 列表结构不统一：R2 返回 `result: {buckets: [...]}`，而不是数组。

### 8.4 列表

* **两种分页方式** [spec]：
  * 按页，用于较早的资源（zone、D1）：请求带 `page` 与 `per_page`，响应为 `result_info {page, per_page, count, total_count, total_pages}`；
  * 按游标，用于较新、较大的资源（KV key、R2 bucket、Durable Objects、Workflows、审计日志 v2）：请求带 `cursor`，响应返回 `result_info.cursor`。
  * 例外：DNS 记录两种都接受，并可用 `prev_cursor` 回退；Radar 用 `limit`/`offset`；Organization 用 `page_token`/`page_size`。
* **排序与过滤**：
  * 排序用 `order`（字段）与 `direction`（`asc`/`desc`）。
  * DNS 记录另有字段运算符（`name.exact`、`name.contains`、`content.startswith` 等）、`comment.present`、全文 `search`，以及组合过滤条件的 `match=all|any`。
* **PATCH 与 PUT**：DNS 记录上 PATCH 更新字段，PUT 替换整条记录；PUT 也用作按名创建或替换（Worker 脚本、KV 值）。这是各产品的做法，并非成文规则。

### 8.5 限流

（[Limits](https://developers.cloudflare.com/fundamentals/api/reference/limits/)、[GraphQL limits](https://developers.cloudflare.com/analytics/graphql-api/limits/)）

* **额度**：每个用户或账号 token 每五分钟 1,200 次请求，控制台、API key 与 token 合并计数；每个 IP 每秒 200 次。
* **超限**：所有调用被封五分钟，返回 `429`。
* **例外**：部分接口（缓存清除、rulesets、列表）另有限额；Enterprise 客户可申请提高。
* **响应头**：遵循 IETF RateLimit 草案，即 `Ratelimit: "default";r=50;t=30`、`Ratelimit-Policy: "burst";q=100;w=60`，限流时另有 `retry-after`。SDK 会自动退避。

### 8.6 GraphQL 分析

* 单一端点 `POST /graphql`，只用于分析（[GraphQL API](https://developers.cloudflare.com/analytics/graphql-api/)）。查询从 `viewer { zones(filter: {zoneTag}) | accounts(filter: {accountTag}) }` 开始，选择数据集：`...Adaptive` 为采样明细，`...Groups` 为聚合。
* 按成本限流，约每五分钟 300 次查询，一次请求按 scope 数 × 节点数计；各数据集在回溯期、时间范围与字段上的限制，可从 `settings` 节点查询。分析数据不用于计费。

### 8.7 规范、SDK 与 CLI

* **每个产品团队维护自己的 schema**：中心团队合并成一份规范，在 CI 中 lint（Redocly），并由它生成产物（[SDK pipeline](https://blog.cloudflare.com/lessons-from-building-an-automated-sdk-pipeline/)）。组件名带产品前缀（`workers_`、`r2_`），由厂商扩展驱动生成：`x-stainless-*`、`x-api-token-group`、`x-cfPermissionsRequired`、`x-auditable`、`x-forge-commands`。
* **SDK**：Go、TypeScript、Python SDK 由 Stainless 生成（2026 年 12 月为 cloudflare-go v7、cloudflare-typescript v7、cloudflare-python v5），其主版本比 API 迭代得快。**Terraform provider** 自 v5 起由同一份规范生成（[博客](https://blog.cloudflare.com/automatically-generating-cloudflares-terraform-provider/)）。
* **Forge**（2026-09-28，Apache-2.0）是 Cloudflare 自己的生成流水线，在 schema 变更合并前于 CI 中预览 CLI、SDK 与文档的变化；计划支持更多 SDK 语言、Terraform 与 MCP。
* **cf CLI**（2026-09-28 公开测试）由 Forge 生成：
  * 覆盖 3,000 多个操作，Wrangler 约 280 个；
  * 默认输出 JSON，支持自然语言搜索命令；
  * 测试结束后，Wrangler 还会维护 18 个月（[cf CLI](https://developers.cloudflare.com/cf/)）。
* **控制台使用同一套 API**：Cloudflare 2016 年这样说过（[博客](https://blog.cloudflare.com/cloudflares-json-powered-documentation-generator/)）。如今共享的限流额度与审计日志中的 `dash` 入口都印证了这一点，但近年没有再次声明。

## 9. 不一致与待解问题

* **两种策略形态。** 成员与用户组用 `access` + `resource_groups`；token 用 `effect` + `resources`（key 映射）。成员与 token 的权限组是两份字段不同的目录。
* **两代成员授权。** 带粗粒度读写表的旧式角色与策略在同一组接口中并存。
* **命名**：
  * 同一权限组，控制台叫 Edit，API 叫 Write；
  * IP 条件在规范中是 `condition.request_ip`，文档中是 `request.ip`；
  * "organization" 原是账号的旧名，仍见于邀请与 `/user/organizations`，如今又被用来指账号之上的层级。
* **同一 API 内多种风格。**
  * 信封式接口与类 AIP 的 Organization 接口（`create_time`、`page_token`、`:batchCreate`）并存；
  * 分页有页码、游标、offset、page token 四种；
  * 路径有 snake_case 与 kebab-case 两种。
* **未证实或矛盾**：
  * 成员策略中 `deny` 的含义；
  * 是否必须保留至少一名 Super Administrator；
  * 资源级角色是 beta（Roles 页面）还是 GA（2026 年 4 月博客）；
  * Organization 是否已结束测试，及其规模上限（4 月 changelog 为 500 个账号、5,000 个 zone，当前页面为 20,000 与 200,000）；
  * 自助用户能否调用 `POST /accounts`（文档说可以，规范却标为所有套餐都不可用）；
  * token 策略中单个 Worker 或 R2 bucket 的资源 key；
  * 完整的 OAuth scope 列表（需要带认证的调用）；
  * Origin CA key 的请求头在终止日期后是否已移除。

## 10. 对 cared 的提示

以下是决定 cared 的账号与 API 设计时值得权衡的观察，均非决定。

* **可以直接对应的**：
  * 用户与账号的区分，每个账号一条成员关系，带 pending 状态的邀请；
  * 账号所有的 token 作为服务主体；
  * 资源按产品挂在账号之下；
  * 审计日志记录操作者、入口与 token；
  * ID 不等于名称。
* **Cloudflare 正在转向的**：
  * 以策略（权限组 × scope）取代固定角色，加上用户组与 SCIM、资源级 scope；
  * 带前缀与校验和的密钥；
  * 带可选 scope 与按账号授权的 OAuth；
  * 游标分页；
  * 从一份带注解的规范生成 SDK、CLI 与 Terraform。
* **它摆脱不掉的**：单一 URL 版本、两种策略形态、两份权限组目录、粗粒度的 HTTP 状态码与私有错误码、混杂的分页与命名。cared 在 `libs/proto` 中的 AIP 风格契约（架构 §4.3）从一开始就避开了其中大部分。
* **账号之上的层级** 在 Cloudflare 来得很晚，至今仍依赖 Global API Key；若 cared 将来也需要，现在把账号设计成日后可以嵌套，代价很小。
