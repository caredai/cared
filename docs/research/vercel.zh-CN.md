# Vercel 的团队、授权与 API 模型

> [English](vercel.md) | 简体中文

> 供 cared 设计参考：Vercel 如何建模团队、成员、权限、凭证、部署访问控制与公开 API，调查于 2026-12-09。本文与 [cloudflare.zh-CN.md](cloudflare.zh-CN.md)、[supabase.zh-CN.md](supabase.zh-CN.md) 配套，在两者不同之处加以对照；cared 采纳哪一方的做法，在 [architecture.zh-CN.md](../architecture.zh-CN.md) 中决定，不在本文。

---

## 1. 来源与约定

* **OpenAPI 规范**：[openapi.vercel.sh](https://openapi.vercel.sh/)（与 `https://vercel.com/openapi.json` 相同，`info.version` 0.0.1，截至 2026-12-09），下文记为 **[spec]**。标 [spec] 的数量均统计自该文件。
* **文档与源码**：
  * [vercel.com/docs](https://vercel.com/docs) 与 [changelog](https://vercel.com/changelog)；
  * CLI（[vercel/vercel](https://github.com/vercel/vercel)）、SDK（[vercel/sdk](https://github.com/vercel/sdk)）与 Terraform provider（[vercel/terraform-provider-vercel](https://github.com/vercel/terraform-provider-vercel)）的源码。
* **[probe]** 表示对 `api.vercel.com` 发出未认证请求所观察到的行为。
* API 路径均相对于 `https://api.vercel.com`。**未证实** 表示没有一手来源确认；**矛盾** 表示两个官方来源说法不一。两者汇总于 §10。

## 2. 身份

### 2.1 用户与团队

* **用户是登录身份**：有用户名、邮箱与登录连接（GitHub、GitLab、Bitbucket、邮箱、passkey、SAML）。
  * `GET /v2/user` 返回 `id`、`email`、`name`、`username`、`avatar`、`defaultTeamId`、`createdAt`；受管用户另有 `isEnterpriseManaged` [spec]。
  * 无权读取完整用户信息的 token 只拿到精简的 `AuthUserLimited`（`limited: true`）。
* **团队是租户**，相当于 Cloudflare 的账号：拥有项目、域名、存储、集成、drain、账单与审计日志。字段 [spec]：

  | 字段 | 说明 |
  | :--- | :--- |
  | `id` | `team_` 加约 24 个字符；永不改变 |
  | `slug` | 全 Vercel 唯一，可改名；用作控制台 URL（`vercel.com/<slug>/<project>`）与生成的部署 URL 的后缀 |
  | `name`、`avatar`、`description` | |
  | `billing.plan` | `hobby`、`pro` 或 `enterprise` |
  | `saml`、`emailDomain`、`defaultDeploymentProtection` | 团队级设置，另有许多策略默认值（`sensitiveEnvironmentVariablePolicy`、`requireVerifiedCommits` 等） |
  | `parentId`、`orgRootTeamId` | 所属 Organization（若有，§3） |

  当 token 缺少 scope，或会话不满足团队的 MFA 或 SAML 要求时，返回精简的 `TeamLimited`（`limited: true`、`limitedBy`）。
* **个人账号不再拥有资源。**
  * 2024-01-11，每个个人账号的项目都迁入一个免费团队，slug 为 `<username>s-projects`，如今称为 **Hobby 团队**；注册时会创建一个（[changelog](https://vercel.com/changelog/2024-01-account-changes)、[Hobby](https://vercel.com/docs/plans/hobby)）。
  * 用户名和"Delete Personal Account"操作作为遗留保留下来（[Accounts](https://vercel.com/docs/accounts)）。
* **默认团队。**
  * `defaultTeamId` 是 API 或 CLI 调用未指明团队时作用的团队，也是 `/dashboard` 打开的团队。
  * 用户创建的第一个团队成为默认团队；离开或失去它时，系统另选一个（[Accounts](https://vercel.com/docs/accounts#default-team)）。

### 2.2 团队的生命周期与套餐

* **创建与删除** [spec]（[Accounts](https://vercel.com/docs/accounts)）：
  * 创建：`POST /v1/teams`，带 `{slug, name?}`。
  * 删除：`DELETE /v1/teams/{teamId}`，由所有者执行，须先移除或转出域名；除非用户同时属于某个 Enterprise 团队，否则不能删除最后一个 Hobby 团队。
  * 列表：`GET /v2/teams` 列出调用者所在的团队。
* **套餐属于团队**（`billing.plan`），席位与发票也一样：
  * **Hobby**：
    * 免费，只有一名所有者，没有协作和角色。
    * 上限为 200 个项目、每天 100 次部署；超限后团队会被暂停（[Hobby](https://vercel.com/docs/plans/hobby)）。
  * **Pro**（[Pro](https://vercel.com/docs/plans/pro-plan)）：
    * 每月 $20，含一个可部署的席位与 $20 用量额度。
    * 额外的 Owner、Member 席位每个 $20，查看者席位免费。
    * 14 天试用，期间只能有一名所有者。
    * SAML SSO 是每月 $300 的附加项。
    * 降级到 Hobby 会移除所有者之外的全部成员。
  * **Enterprise**：合同制，有承诺消费；增加 Directory Sync、审计日志、Contributor 与 Security 角色、项目角色、访问组、Secure Compute 与受管用户。
* 一个用户能持有几个 Hobby 团队，文档有两种说法（矛盾，§10）。

### 2.3 成员与邀请

* **团队侧** [spec]：
  * `GET /v3/teams/{teamId}/members` 列出成员，含 `uid`、`email`、`role`、`confirmed`、`joinedFrom`、`projects`（项目角色）、`accessRequestedAt` 与 `membershipSource`（`direct`、`organization-directory`、`team-directory`）。
  * `POST /v2/teams/{teamId}/members` 发出邀请（仅所有者），参数为 `{email, role, projects: [{projectId, role}]}`；默认角色为 `VIEWER`。
  * `PATCH /v1/teams/{teamId}/members/{uid}` 修改 `role`、`teamPermissions` 与 `projects`，或确认待处理的加入申请。
  * `DELETE` 移除成员、拒绝申请或退出团队。
* **五种加入方式**（[Accounts](https://vercel.com/docs/accounts#team-membership)、[Managing members](https://vercel.com/docs/rbac/managing-team-members)）：
  * 邮件邀请，待处理七天，启用 SAML 强制的团队为 30 天；
  * 团队的 **邀请码**（`POST /v1/teams/{teamId}/members/teams/join`；仅所有者可见，可轮换）；
  * **加入申请**（`POST /v1/teams/{teamId}/request`），由所有者批准，最多 100 个待处理；
  * 由 SAML 注册或 Directory Sync 开通；
  * **向团队的私有仓库提交代码**：开启自动批准时，提交者成为 Developer（付费席位）；开启手动批准时，部署要等所有者批准（§7.3）。
* **`emailDomain`**：规范说明它会让该域名的注册者自动加入团队，但没有现行文档说明（未证实）。
* **至少保留一名所有者。**
  * 最后一名所有者或最后一名已确认成员不能退出；转移所有权要先提拔新的所有者（[Accounts](https://vercel.com/docs/accounts#leaving-a-team)）。
  * 与 Cloudflare 不同，Vercel 明文规定了这条规则。

## 3. 团队之上：Organization

* **Organization**（私有测试，仅限有承诺消费的 Enterprise）把多个团队归到同一张发票下（[Organizations](https://vercel.com/docs/organizations)、[Identity and access](https://vercel.com/docs/organizations/identity-and-access)）。
  * **账单团队**：
    * Organization 由一个 Enterprise 团队创建，该团队成为它的 **账单团队**（控制台称 root team），且不能脱离。
    * 各子团队保留自己的项目、成员与设置，用量汇总到账单团队。
    * 一个团队最多属于一个 Organization，且不能转移。
  * **子团队** 创建或关联时须选择套餐：
    * `enterprise`：消耗承诺额度，最多 200 个；
    * `platform`：多租户平台给每个租户开一个 Pro 团队，合并计费。
  * **Organization Admin**：
    * 相当于每个团队的所有者，只有账单团队的成员能担任（权限为 `OrgAdmin`、`OrgViewer`）。
    * SAML、Directory Sync、受管用户与部署保护的默认值，都可以在 Organization 层统一设置，由各团队选择是否采用。
  * 子团队不能使用若干附加项（Secure Compute、Static IPs、SIEM 推送、HIPAA 等）。
* **接口** [spec]：
  * `/v1/organizations`：用 `?teamId=` 创建，可列表、读取、更新、删除；ID 前缀为 `org_`。
  * `/v1/organizations/{id}/teams`：按游标分页列出子团队，可创建或关联子团队；删除操作会 **删除团队本身**，而不只是解除关联。
  * 属于 Organization 的团队带有 `parentId`。
* **与 Cloudflare 对照**：
  * 相同：两家都是后来才为企业客户加上这一层，都由一个隐式管理员覆盖所有下级。
  * 不同：Vercel 的 Organization 负责统一出账；Cloudflare 的账单仍在各账号上，其 Organization 用量接口尚处于 alpha。

## 4. 团队之下：项目与部署

### 4.1 项目是容器

* **一切部署内容都放在项目里**，每个项目属于一个团队（[Projects](https://vercel.com/docs/projects)）。
  * 项目包含：部署、环境及其变量、域名、Git 连接、构建与运行时设置、函数、cron 任务、队列、工作流、sandbox、防火墙规则、部署保护、分析与可观测性。
  * 这与 Cloudflare 相反：Cloudflare 的每个产品直接在账号下命名自己的资源。
* **ID 与名称。** ID 前缀为 `prj_`；名称最长 100 个字符，在团队内唯一；多数路径两者都接受（`{idOrName}`）[spec]。
* **留在团队层的资源** [spec]：
  * 域名（注册与 DNS）、共享环境变量（`/v1/env`）；
  * 存储（Blob、Global Config；Edge Config 已于 2026-07-29 改名为 Global Config）；
  * 集成安装（`icfg_`）、drain、Secure Compute 网络、访问组、webhook、账单。

  存储与集成以 **连接** 的方式接入项目，连接后会注入环境变量。
* **数据库来自 Marketplace。** Vercel KV 与 Vercel Postgres 已不再自营；数据库由 Neon、Upstash、Supabase 等供应商开通，以集成资源的形式出现（[Storage](https://vercel.com/docs/storage)）。
* **转移**（[Transferring projects](https://vercel.com/docs/projects/transferring-projects)）：
  * 项目可以在团队间无停机转移，保留部署、变量、域名与 Git 连接，但不带走集成、存储、日志、drain 与 Secure Compute。
  * 跨所有者转移是一个带 24 小时有效码的请求：`POST /projects/{idOrName}/transfer-request` 发起，`PUT /projects/transfer-request/{code}` 接受 [spec]。
  * 存储有单独的转移流程。

### 4.2 环境

* 默认有 **Development、Preview 与 Production**。
* **自定义环境**（[Environments](https://vercel.com/docs/deployments/environments)）：
  * Pro 含 1 个，最多 16 个；Enterprise 含 12 个，最多 22 个。
  * 每个环境有 slug、分支匹配规则与各自的变量（`/v9/projects/{idOrName}/custom-environments`）。
* 项目的第一次部署总是 Production。

### 4.3 部署

* **部署是不可变的资源**，ID 前缀为 `dpl_`：`POST /v13/deployments` 创建，`GET /v13/deployments/{idOrUrl}` 按 ID 或主机名读取，另有 `DELETE` [spec]。
* **生成的 URL**（[Generated URLs](https://vercel.com/docs/deployments/generated-urls)）都挂在团队 slug 下：
  * 每次部署：`<project>-<hash>-<team>.vercel.app`（hash 为九个随机字符）；
  * 每个分支：`<project>-git-<branch>-<team>.vercel.app`；
  * 生产：`<project>-<team>.vercel.app`。

  Pro 与 Enterprise 可用自己的域名替换 `vercel.app`（preview deployment suffix）。
* **别名、晋升与回滚**：
  * **别名** 把域名指向部署（`/v4/aliases`、`/v2/deployments/{id}/aliases`）。
  * **晋升**（`POST /v10/projects/{projectId}/promote/{deploymentId}`）与 **回滚**（`POST /v1/projects/{projectId}/rollback/{deploymentId}`）都是移动生产别名；每个项目同一时间只能有一个这样的任务，否则返回 `409`。
  * 回滚后，生产域名不再跟随新部署，直到下次晋升。
  * Hobby 只能回滚一步；Pro 与 Enterprise 可以回到任何仍保留的生产部署（[Instant rollback](https://vercel.com/docs/instant-rollback)）。

## 5. 授权

### 5.1 概念

Vercel 的模型是一组固定角色加附加项，而不是策略（[Access roles](https://vercel.com/docs/rbac/access-roles)）：

| 层 | 含义 | Cloudflare 中的对应 |
| :--- | :--- | :--- |
| 团队角色 | 每名成员在八个固定角色中取值 | 账号级角色 |
| 扩展权限 | 叠加在兼容的团队角色之上的附加能力 | 加进策略的权限组 |
| 项目角色 | 某个项目上的 Admin、Developer 或 Viewer，授予 Contributor | 资源级角色 |
| 访问组 | 一组成员 × 一组（项目，项目角色） | 策略指向具体资源的用户组 |

* 成员可以同时持有多个角色与权限，取其中最宽松的组合；没有任何拒绝规则。
* 成员没有自定义角色，也没有策略对象；访问 token 本身不带任何权限（§6.1）。
* 按资源细分的权限只提供给第三方应用，且处于私有测试（§6.3）。

### 5.2 团队角色

团队角色需要 Pro 或 Enterprise；API 中的枚举为 `OWNER`、`MEMBER`、`DEVELOPER`、`SECURITY`、`BILLING`、`VIEWER`、`VIEWER_FOR_PLUS`、`CONTRIBUTOR` [spec]。

| 角色 | 套餐 | 能做什么 |
| :--- | :--- | :--- |
| Owner | Pro、Enterprise | 一切，包括账单、成员与角色；是每个项目的管理员 |
| Member | Pro、Enterprise | 项目上的一切（部署、域名、集成、设置）；不能管账单或发邀请 |
| Developer | Pro、Enterprise | 部署，管理预览与开发环境的变量和域名；只能通过合并到生产分支来更新生产 |
| Security | Enterprise | 防火墙、限流、部署保护；对项目只读 |
| Billing | Pro（限一名）、Enterprise | 账单；对项目只读；免费 |
| Pro Viewer | Pro | 查看项目与部署，在预览上评论；看不到日志、设置与用量；免费 |
| Enterprise Viewer | Enterprise | 查看一切，包括日志、设置与用量 |
| Contributor | Enterprise | 被授予项目角色之前什么都不能做 |

来源：[Team-level roles](https://vercel.com/docs/rbac/access-roles/team-level-roles)。哪个枚举值对应 Pro Viewer、哪个对应 Enterprise Viewer，文档没有说明（未证实：`VIEWER_FOR_PLUS` 应是 Pro Viewer）。

### 5.3 项目角色

* **三种角色**，仅限 Enterprise（[Access roles](https://vercel.com/docs/rbac/access-roles)）：
  * **Project Administrator**（`ADMIN`）：全部设置、所有环境、生产变量、域名；
  * **Project Developer**（`PROJECT_DEVELOPER`）：部署，包括通过合并更新生产；管理预览与开发变量；
  * **Project Viewer**（`PROJECT_VIEWER`）：只读，包括查看变量。
* **团队角色隐含项目角色**：
  * Owner 与 Member 在所有项目上是 Admin，Developer 是 Project Developer，Billing 与 Viewer 是 Project Viewer。
  * 只有 **Contributor** 能被授予可配置的项目角色；Developer 还能另外成为 Admin，但只能通过访问组。
* `/v1/projects/{idOrName}/members` 用于列出、添加、移除项目成员，返回 `role`、`computedProjectRole` 与 `teamRole` [spec]。响应中会出现无文档说明的 `PROJECT_GUEST`（未证实）。

### 5.4 扩展权限

只有与兼容的团队角色同时持有才生效的附加能力（[Extended permissions](https://vercel.com/docs/rbac/access-roles/extended-permissions)）；可在控制台中按成员授予，或经 API 设置 `teamPermissions` [spec]：

| 权限 | 可叠加到 | 已包含于 |
| :--- | :--- | :--- |
| Create Project | Developer、Contributor | Owner、Member |
| Full Production Deployment（从 CLI 部署生产、晋升、回滚） | Developer | Owner、Member |
| Usage Viewer | Developer、Security、Member、Viewer | Owner、Billing |
| Integration Manager、Connector Manager | Developer、Security、Billing、Viewer、Contributor | Owner、Member |
| Environment Manager、Environment Variable Manager | Developer | Owner、Member |
| Workflow Run Data Viewer | Security、Billing、Viewer、Contributor | Owner、Member、Developer |

API 枚举中还有 `OrgAdmin`、`OrgViewer` 以及 AI Gateway 与 v0 的权限，RBAC 文档未加说明 [spec]。

### 5.5 访问组

* 仅限 Enterprise，由 Owner 与 Member 管理（[Access groups](https://vercel.com/docs/rbac/access-groups)）。访问组列出一组成员和若干（项目，项目角色）对，组内每个成员都获得这些项目角色。
* **生效规则**：
  * 多个组与直接授权之间取最高角色（Admin > Project Developer > Project Viewer）。
  * 访问组只做叠加，从不覆盖团队角色。
  * 它只对 Contributor（任意项目角色）和 Developer（仅 Admin）有意义；对其他团队角色无效。
* **与目录同步**：Directory Sync 可以把身份提供方的组映射到团队角色或访问组；只映射到访问组的成员会成为 Contributor。
* **接口**：`/v1/access-groups`（ID 前缀 `ag_`），下设 `/members` 与 `/projects`；更新用 `POST` 而不是 `PATCH` [spec]。

## 6. 凭证

### 6.1 访问 Token

* **每个 token 都属于某个用户**；没有团队所有的 token，也没有服务账号（[Access tokens](https://vercel.com/docs/accounts/access-tokens)）。
* token 只有 **scope**，没有权限，在该 scope 内以所有者的角色行事：
  * **Full Account**：用户所在的所有团队；请求用 `?teamId=` 或 `?slug=` 选团队，否则用默认团队；
  * **Team**：一个团队；
  * **Project**：一个项目（2026-07-30 起），访问其他项目或团队级资源会被拒绝（[changelog](https://vercel.com/changelog/project-scoped-tokens)）。
* **签发规则**：
  * 创建 Full Account token，或经 API 创建团队 token，都需要 Full Account token；
  * 团队 token 可以签发本团队内的项目 token；
  * 项目 token 不能签发任何 token；
  * CLI 登录会话不能创建 token。

  团队可以要求先通过 2FA 或 SAML，才能把 token 限定到该团队。
* **接口** [spec]：
  * `POST /v3/user/tokens`，带 `{name, expiresAt?, projectId?}`（及 `teamId`），一次性返回 `bearerToken`；
  * `GET /v6/user/tokens`；
  * `GET /v5/user/tokens/{id}`（用 `current` 表示调用者本身）；
  * `DELETE /v3/user/tokens/{id}`。

  元数据：
  * `kind`（`access-token`、`app`、`sign-in-session` 等）、`prefix`、`suffix`；
  * `scopes`（user 或 team，含来源与过期时间，以及重新认证后限时有效的 `sudo`）；
  * `expiresAt`、`leakedAt`、`leakedUrl`、`revokedAt`。
* **格式**（2026-02-09 起）：
  * 前缀：`vcp_` 个人 token，`vci_` 集成 token，`vca_` 应用访问令牌，`vcr_` 应用刷新令牌，`vck_` API key。
  * 泄露到公开的 GitHub、gist 或 npm 的 token 会被自动吊销，并通知所有者（[changelog](https://vercel.com/changelog/new-token-formats-and-secret-scanning)）。
* **最接近团队身份的两种机制**：
  * 集成安装（§6.2）；
  * **OIDC 策略**：把 CI 系统的 OIDC token 交换成 Vercel 内置应用（如 CLI）的短期 token（RFC 8693，`POST /login/oauth/token`）。操作记在团队里的该应用名下，因此不受人员离职影响（[OIDC policies](https://vercel.com/docs/oidc/policies)）。
* **与 Cloudflare 对照**：
  * Vercel 缺少的：token 不能只取权限子集，没有账号所有的 token，没有 IP 或生效时间条件。
  * Vercel 有而 Cloudflare 没有的：项目级 scope。
  * 两者相同的：都靠前缀检测泄露。

### 6.2 集成

* **Marketplace 集成** 装进一个团队，可作用于全部或选定的项目；安装走 OAuth 授权码流程，换回的 token 绑定到这次安装（`icfg_`）（[API integrations](https://vercel.com/docs/integrations/create-integration/vercel-api-integrations)）。
* **短期 token。** 长期集成 token 已弃用；新集成按安装用 client credentials 换取最长一小时的 token，没有刷新令牌（[Short-lived tokens](https://vercel.com/docs/integrations/create-integration/short-lived-access-tokens)）。
* **Scope** 按资源划分，分只读与读写：`project`、`project-env-vars`（仅限集成自己的）、`deployment`、`deployment-check`、`domain`、`edge-config`、`drains`、`team`、`user`、`billing` 等。新增 scope 需所有者确认，移除立即生效。
* **与某个人绑定。** 安装者离开团队后，安装会被停用（`403 integration_configuration_disabled`），30 天后删除（[Manage integrations](https://vercel.com/docs/integrations/install-an-integration/manage-integrations-reference)）。

### 6.3 Sign in with Vercel

* Vercel 是面向第三方应用的 OAuth 2.0 与 OpenID Connect 提供方，已正式可用（[Sign in with Vercel](https://vercel.com/docs/sign-in-with-vercel)）。
  * 授权端点 `https://vercel.com/oauth/authorize`，**必须使用 PKCE**。
  * token 端点 `https://api.vercel.com/login/oauth/token`，另有吊销、内省、userinfo 与发现端点。
* **客户端认证与令牌**：
  * 客户端可以用密钥、签名 JWT（RFC 7523）或来自受信任签发者的 OIDC token 认证。
  * 访问令牌（`vca_`）有效一小时；刷新令牌（`vcr_`）有效 30 天，只能用一次，每次轮换。
* **Scope 与 API 权限**（[Scopes and permissions](https://vercel.com/docs/sign-in-with-vercel/scopes-and-permissions)）：
  * scope 为 `openid`、`profile`、`email`、`offline_access`。
  * **API 权限**（私有测试）按资源划分，分 Read、Read and Write、Manage、Use 几级：
    * 授予团队：访问组、审计日志、账单、域名、成员、防火墙、webhook 等；
    * 授予项目：部署、生产及其他变量、成员、保护绕过、防火墙、sandbox 等。
  * 这是 Vercel 最接近 Cloudflare 权限组的机制，但只提供给应用，不提供给 token。

### 6.4 OIDC 联合

* **对外**：每次构建与每个函数都会拿到 Vercel 签发的 OIDC token（`VERCEL_OIDC_TOKEN` 或 `x-vercel-oidc-token` 请求头），无需保存密钥即可访问 AWS、GCP、Azure 或任意服务；所有套餐可用（[OIDC](https://vercel.com/docs/oidc)、[Reference](https://vercel.com/docs/oidc/reference)）。
  * 签发者按项目设置：`https://oidc.vercel.com/<team>`（团队模式，默认）或 `https://oidc.vercel.com`（全局模式）。
  * 声明：`sub` 为 `owner:<team>:project:<project>:environment:<env>`，另有 `owner_id`、`project_id`、`deployment_id`、`environment`；团队或项目改名后，声明随之改变。
  * 有效期：构建中一小时，函数中两小时，本地开发十二小时。
* **对内**：OIDC 策略（§6.1）与 Trusted Sources（§7.2）接受来自其他签发者的 token。

## 7. 部署的访问控制

Vercel 把部署访客的授权与 API 调用者的授权分开处理，作为托管产品的一部分；Cloudflare 则把这件事交给独立的 Zero Trust 产品 Access。

### 7.1 部署保护

* **范围** 按保护方式分别设置（[Deployment protection](https://vercel.com/docs/deployment-protection)）：
  * Standard Protection：保护自定义域名以外的一切，为默认值；
  * All Deployments：保护全部部署；
  * 仅保护生产：只有 Trusted IPs 支持。

  团队可以为新项目设置默认值。
* **保护方式**：
  * **Vercel Authentication**（所有套餐）：登录 Vercel 且有项目访问权的访客，或申请后获准的访客；
  * **Password Protection**（Enterprise 包含；Pro 每个项目每月 $20）；
  * **Trusted IPs**（Enterprise，仅 IPv4）；
  * **Passport**（Enterprise）：访客由客户自己的身份提供方认证。

### 7.2 绕过方式

* **Protection Bypass for Automation**：
  * 每个项目的密钥，以 `x-vercel-protection-bypass` 发送，其中一个以 `VERCEL_AUTOMATION_BYPASS_SECRET` 暴露。
  * 经 `PATCH /v1/projects/{idOrName}/protection-bypass` 管理 [spec]。
* **可分享链接**：
  * 每个分支或别名一个密钥，可设过期时间。
  * 也能允许或拒绝指定用户（`PATCH /aliases/{id}/protection-bypass`）[spec]。
* **Trusted Sources**：
  * 调用者出示 OIDC token（`x-vercel-trusted-oidc-idp-token`），来源可以是本项目、团队内其他项目，或 GitHub Actions 等外部签发者。
  * 按 audience 与身份声明匹配，并限定来源与目标环境。
* **例外**：
  * 指定的预览域名可公开访问；
  * 最多五个路径前缀对 CORS 预检 `OPTIONS` 请求开放。

### 7.3 来自 Git 的授权

* **私有仓库**：提交者有项目访问权时，提交才会部署；身份通过提交者的登录连接匹配（[Git](https://vercel.com/docs/git)）。
  * Pro 与 Enterprise：非成员会被自动加为 Developer，或等所有者批准后加入（§2.3）。
  * Hobby：只有所有者的提交才会部署。
* **公开仓库的 fork**：其 pull request 需经成员授权才会部署，以保护变量与 OIDC token。这就是 Git Fork Protection，项目可以关闭它。
* **已验证提交**（GitHub，2025-11-24 起）：设置 `requireVerifiedCommits` 后，未验证的提交会被取消部署。
* **Protected Git Scopes**（Enterprise）：最多五个 Git 命名空间，只有列出的团队能从中部署。
* **生产没有审批步骤**；必需的 **部署检查** 会阻止晋升，直到检查通过（[Deployment checks](https://vercel.com/docs/deployment-checks)）。

## 8. 团队安全

* **SAML SSO**（Enterprise；Pro 附加项）：每个团队一个连接，可强制启用；会话默认一天，可设一小时到 30 天；经 SAML 注册的用户自动加入团队（[SAML](https://vercel.com/docs/saml)）。
* **Directory Sync**（Enterprise）：SCIM 开通，把组映射到团队角色或访问组，并覆盖手动设置的角色（[Directory Sync](https://vercel.com/docs/directory-sync)）。
* **Enterprise Managed Users**（[EMU](https://vercel.com/docs/security/enterprise-managed-users)）：
  * 前提：强制 SAML、启用 Directory Sync，并验证邮箱域名。
  * 效果：该域名的账号归团队所有，只能经 SSO 登录，不能加入其他团队，从所有团队移除后即被删除。
* **2FA 强制**（[2FA enforcement](https://vercel.com/docs/two-factor-enforcement)）：
  * 按团队开启；未启用 2FA 的成员保留席位，但失去访问权。
  * 个人 token 随其所有者的 2FA 状态而定，集成 token 不受影响。
  * 2027-01-20 前，所有用户都必须设置身份验证器。
* **审计日志**（Enterprise；Owner 与 Security 角色可见；[Audit log](https://vercel.com/docs/audit-log)）：
  * 可导出 90 天的 CSV，含 `timestamp`、`action`、操作者、位置、user agent、`request_id`、`previous` 与 `next`。
  * **审计日志 drain** 正在取代 SIEM 推送。
  * 没有 REST 查询接口，最接近的是 `GET /v3/events`（用户事件），其覆盖范围未证实。
  * 所有套餐都有另一种活动日志。

## 9. 公开 API

### 9.1 按接口划分的版本

* 只有一个主机 `https://api.vercel.com`，但 **版本按操作划分**，而不是整个 API 一个版本 [spec]：
  * 项目：列表在 `/v10/projects`，创建在 `/v11/projects`，读取或更新在 `/v9/projects/{idOrName}`；
  * 部署：创建在 `/v13/deployments`，列表在 `/v7/deployments`。
* 规范共 366 条路径、504 个操作 [spec]：
  * 按版本：v1 有 330 个，v2 有 77 个，更高版本寥寥。
  * 35 个操作完全没有版本（AI Gateway、存储、DNS 记录、转移）。
  * 只有最早的资源还保留着高版本号。
* **没有成文的版本策略。**
  * 旧版本仍然可用：Terraform provider 仍调用 `/v8/projects`，CLI 文档仍用 `/v6/deployments`；不存在的版本返回 `400 Invalid API version` [probe]。
  * 弃用与下线在 changelog 中公布。
  * 改名后旧路径继续有效（`/v1/edge-config` 与 `/v1/global-config` 并存）（[changelog](https://vercel.com/changelog/edge-config-is-now-global-config)）。

### 9.2 请求中的租户

* **团队是查询参数**，不是路径段：504 个操作中，434 个接受 `teamId`，410 个接受 `slug` [spec]。两者都不带时（[Getting started](https://vercel.com/docs/rest-api/getting-started)）：
  * Full Account token 作用于默认团队；
  * 团队与项目 token 隐含各自的范围；
  * 解析不出团队的请求返回 `401`。
* 少数接口把所有者放在路径里：
  * 团队管理：`/v1|v2|v3/teams/{teamId}/...`；
  * `/v1/organizations/{organizationId}/...`；
  * OCI 风格的容器镜像仓库：`/v2/{teamSlug}/{projectSlug}/{repository}/manifests/{reference}`。
* CLI 会自动带上 `teamId`；其源码提醒，空值会悄悄作用到个人范围（[client.ts](https://github.com/vercel/vercel/blob/main/packages/cli/src/util/client.ts)）。

### 9.3 ID

* **带前缀的不透明 ID** [spec]：
  * `team_`、`prj_`、`dpl_`、`org_`；
  * `icfg_`（安装）、`oac_`（应用客户端）、`ecfg_`（Global Config）、`env_`、`ag_`（访问组）；
  * `account_hook_`（webhook）、`sbx_`（sandbox）、`uev_`（事件）。

  示例中的项目变量 ID 不带前缀。
* **同一参数接受 ID 或名称**：项目用 `{idOrName}`，部署用 `{idOrUrl}`（ID 或主机名），另有 `{idOrAlias}`；域名直接以域名本身为 key。

### 9.4 响应与错误

* **没有外层信封** [spec]：
  * 单个资源直接返回对象本身。
  * 列表返回一个带命名数组与 `pagination` 的对象，例如 `{"projects": [...], "pagination": {"count": 20, "next": 1702000000000, "prev": null}}`。
  * `GET /v10/projects` 可能返回裸数组，也可能返回上述对象，文档要求客户端两种都接受。
* **错误** 形如 `{"error": {"code": "<snake_case>", "message": "..."}}`，有时附带额外字段（[Errors](https://vercel.com/docs/rest-api/errors)）：
  * 常见错误码：`forbidden`、`not_found`、`bad_request`、`rate_limited`（附 `limit {remaining, reset, total}`）、`conflict_aliases`（附 `aliases`）、`env_key_invalid_characters`（附 `key`）。
  * 较新的接口另有其他形状：带稳定错误码的 `ConnectError`，以及校验错误 `{message, issues}` [spec]。
* **HTTP 状态码有实际含义** [spec]：
  * 错误：`403` 表示 token 缺失、无效或权限不足，`401` 表示解析不出团队，`402` 表示缺少付款方式，另有 `404`、`409`、`422`、`429`。
  * 成功：`200`、`201`、`202`、`204` 与 `304`。

### 9.5 列表与写操作

* **分页**：
  * **以时间戳分页为主**：`limit` 加以毫秒计的 `until` 与 `since`；`pagination.next` 就是下一页（更早一页）的 `until`，CLI 的分页器即如此使用。
  * 较新的领域（AI Gateway、sandbox、Organization、防火墙事件、功能开关，共 31 个操作）用不透明的 `cursor`；另有一个接口用 `page`，一个用 `offset` [spec]。
* **过滤** 用各接口自己的平铺参数（部署上的 `projectId`、`target`、`state`、`branch`、`sha`；15 个操作有 `search`），没有统一语法。
* **写操作**：
  * **PATCH 用于更新**（51 个操作，PUT 只有 25 个）；PUT 用于替换整份配置（防火墙、Global Config、DNS 记录）。
  * 状态变更作为动词子资源：`/cancel`、`/promote/{deploymentId}`、`/rollback/{deploymentId}`、`/verify`。
* **规范中没有幂等键**；唯一的防护是变量创建上的 `?upsert=true` 和两个操作上的 `If-Match` [spec]。每个响应都带 `x-vercel-id` [probe]。

### 9.6 限流

* **数百条命名限额**，按接口与套餐划分，各有时间窗口与范围（owner、user、team、project）（[Limits](https://vercel.com/docs/limits#rate-limits)）。例如：
  * 每天部署次数：Hobby 100、Pro 6,000、Enterprise 24,000；
  * 每小时部署次数：100、450、1,800；
  * 读取部署：每个用户每分钟 500 次；
  * 创建变量：每分钟 120 次。
* 限额按接口计算，一个接口超限不影响其他接口。
* 响应头为 `X-RateLimit-Limit`、`X-RateLimit-Remaining`、`X-RateLimit-Reset`（Unix 秒），`429` 时另有 `Retry-After`。
* sandbox 开通使用逐步提升的"动态配额"。
* 与 Cloudflare 相比：Cloudflare 每个主体每五分钟 1,200 次、并与控制台共享；Vercel 的限额更细，并与套餐挂钩。

### 9.7 规范、SDK、CLI 与 MCP

* **规范** 驱动参考文档与 SDK；厂商扩展包括 `x-vercel-cli`（为 74 个操作提供 CLI 名称与参数）和 `x-speakeasy-*` [spec]。
* **`@vercel/sdk`**（TypeScript）由 Speakeasy 从规范生成（[vercel/sdk](https://github.com/vercel/sdk)）。
* **Terraform provider 与 CLI 是手写的**，各有自己的 HTTP 客户端，版本化路径都写死在代码里。
  * 例外是 CLI 的 `vercel api` 命令：它读取规范（缓存一天）来调用任意操作，并把 HTTP 方法映射为动词（`ls`、`get`、`add`、`rm`、`update`）（[vercel api](https://vercel.com/docs/cli/api)）。
  * CLI 已开始用 Go 重写。
* **Vercel MCP** 是位于 `https://mcp.vercel.com` 的远程 MCP 服务器，使用 OAuth，覆盖文档、团队、项目、部署与分析（[Vercel MCP](https://vercel.com/docs/mcp/vercel-mcp)）。

### 9.8 Webhook 与 Drain

* **Webhook**（Pro 与 Enterprise；[Webhooks](https://vercel.com/docs/webhooks)）：
  * 接口：`/v1/webhooks`，参数 `{url, events, projectIds?}`；签名密钥只返回一次；不支持更新 [spec]。
  * 事件：121 种点分命名的类型（`deployment.*`、`project.*`、`domain.*`、`firewall.*` 等）。
  * 投递：载荷为 `{id, type, createdAt, payload, region}`，以 `x-vercel-signature`（对请求体的 HMAC-SHA1）签名，失败后按退避重试 24 小时。
* **Drain**（`/v1/drains`）导出日志、trace、分析与审计事件，支持过滤、采样与变换，签名方式相同；旧的 log drain 接口已弃用（[Drains security](https://vercel.com/docs/drains/security)）。

## 10. 不一致与待解问题

* **版本。** 同一资源分散在多个版本上（项目有 `/v9`、`/v10`、`/v11`），且没有公开的升级或下线策略。
* **响应形状。**
  * 同一个列表可能是数组，也可能是对象。
  * 三种错误形状并存。
  * 规范在多数操作上声明了 `410`，却没有说明原因。
* **分页。**
  * 旧资源用毫秒时间戳，新资源用不透明游标，另有一个按页、一个按 offset 的接口。
  * `next` → `until` 的规则只在 CLI 源码中体现。
* **命名。**
  * Edge Config 改名为 Global Config，但 operation ID 与参数仍用旧名。
  * 个人账号变成了 Hobby 团队，却保留了用户名和"Delete Personal Account"。
  * 访问组用 `POST` 更新。
* **文档**：
  * 扩展权限页与访问角色页对哪些角色包含 Usage Viewer、Environment Manager 说法不一，后者还漏了两项权限；
  * 付费席位：Pro 页面只列 Owner 与 Member，账号页面还算上 Developer；
  * 每个用户只能有一个 Hobby 团队（Pro 页面），而账号页面又说可以再建 Hobby 团队。
* **未证实**：
  * `VIEWER_FOR_PLUS` 与 `PROJECT_GUEST` 的含义；
  * `Team.emailDomain` 的自动加入；
  * token 的过期选项；
  * 旧版本前缀是否保持旧行为；
  * `/v3/events` 是否覆盖审计日志；
  * AI Gateway、v0 与 Organization 权限是否遵循已文档化的规则。

## 11. 与 Cloudflare 对照，及对 cared 的提示

| | Cloudflare | Vercel |
| :--- | :--- | :--- |
| 租户 | 账号 | 团队（个人账号已变为 Hobby 团队） |
| 租户之上 | Organization（测试中） | Organization（私有测试，负责出账） |
| 租户之下 | 各产品自己的资源 | 项目，几乎容纳一切 |
| 授权 | 策略：权限组 × scope，有允许与拒绝 | 固定角色 + 扩展权限 + 项目角色 + 访问组 |
| 最小 scope | 单个资源 | 单个项目 |
| Token | 用户或账号所有，携带策略与条件 | 用户所有，只携带 scope（账号、团队、项目） |
| 自动化用的团队身份 | 账号所有的 token | OIDC 策略、集成安装 |
| 版本 | 单一版本 `v4` | 每个操作各有版本 |
| URL 中的租户 | 路径（`/accounts/{id}/...`） | 查询参数（`?teamId=`） |
| 信封 | `{success, errors, result, result_info}` | 无；`{error: {code, message}}` |
| 错误细节 | 数字错误码，HTTP 状态码粗略 | 字符串错误码，HTTP 状态码有含义 |
| 分页 | 页码与游标 | 时间戳与游标 |
| 限流 | 每个主体一份额度 | 按接口与套餐的命名限额 |
| 生成的客户端 | SDK、Terraform、CLI 都由一份规范生成 | 只有 SDK |

以下是决定 cared 设计时值得权衡的观察，均非决定：

* **在容器问题上，cared 已选择跟随 Cloudflare**（架构 §3.1：没有大一统的 project）。
  * Vercel 展示了另一种选择：以项目作为部署、成员、保护与 token 的单位，托管产品的授权和转移都很简单。
  * 代价是存储与集成只能从团队层"连接"到项目。
* **值得向 Vercel 借鉴的**：
  * 明文规定团队必须保留所有者；
  * 项目级 token；
  * 向工作负载签发 OIDC token，声明中写明团队、项目与环境；
  * 用 OIDC token 交换作为 CI 的团队身份；
  * 面向访客的部署保护，配合绕过密钥与受信任的 OIDC 调用者；
  * 根据提交者授权部署；
  * 带签名、类型化事件目录的 webhook。
* **应当避免的**：
  * 每个操作各有版本；
  * 租户作为可选的查询参数，缺省时悄悄退回默认团队；
  * 同一参数接受 ID 或名称，使名称成为 API 的一部分；
  * 集成 token 绑定到安装它的人；
  * 三种错误形状。

  cared 的 AIP 风格契约（架构 §4.3）把账号放进路径，并只有一种错误模型。
