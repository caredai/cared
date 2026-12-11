# Vercel's Team, Authorization and API Model

> English | [简体中文](vercel.zh-CN.md)

> A reference for cared's design: how Vercel models teams, members, permissions, credentials, access to deployments and its public API, as researched on 2026-12-09. It is the companion of [cloudflare.md](cloudflare.md) and [supabase.md](supabase.md) and compares Vercel with Cloudflare where they differ; what cared takes from either is decided in [architecture.md](../architecture.md), not here.

---

## 1. Sources and Conventions

* **The OpenAPI spec** at [openapi.vercel.sh](https://openapi.vercel.sh/) (identical to `https://vercel.com/openapi.json`, `info.version` 0.0.1, as of 2026-12-09), cited below as **[spec]**. Counts marked [spec] were taken from that file.
* **Documentation** on [vercel.com/docs](https://vercel.com/docs), the [changelog](https://vercel.com/changelog), and the source of the CLI ([vercel/vercel](https://github.com/vercel/vercel)), the SDK ([vercel/sdk](https://github.com/vercel/sdk)) and the Terraform provider ([vercel/terraform-provider-vercel](https://github.com/vercel/terraform-provider-vercel)).
* **[probe]** marks behaviour observed by unauthenticated requests to `api.vercel.com`.
* API paths are relative to `https://api.vercel.com`. **Unverified** marks a statement no primary source confirms; **discrepancy** marks two official sources that disagree. Both are collected in §10.

## 2. Identities

### 2.1 User and Team

* **A user is a login identity** with a username, email and login connections (GitHub, GitLab, Bitbucket, email, passkeys, SAML). `GET /v2/user` returns `id`, `email`, `name`, `username`, `avatar`, `defaultTeamId`, `createdAt` and, for managed users, `isEnterpriseManaged` [spec]. A token that may not read the whole user gets a reduced `AuthUserLimited` (`limited: true`).
* **A team is the tenant**, the counterpart of a Cloudflare account: it owns projects, domains, stores, integrations, drains, billing and the audit log. Its fields [spec]:

  | Field | Notes |
  | :--- | :--- |
  | `id` | `team_` + about 24 characters; never changes |
  | `slug` | unique across Vercel, renamable, the dashboard URL (`vercel.com/<slug>/<project>`) and the suffix of generated deployment URLs |
  | `name`, `avatar`, `description` | |
  | `billing.plan` | `hobby`, `pro` or `enterprise` |
  | `saml`, `emailDomain`, `defaultDeploymentProtection` | team-wide settings, plus many policy defaults (`sensitiveEnvironmentVariablePolicy`, `requireVerifiedCommits`, ...) |
  | `parentId`, `orgRootTeamId` | the Organization, if any (§3) |

  A reduced `TeamLimited` (`limited: true`, `limitedBy`) is returned when the token lacks scope or the session does not satisfy the team's MFA or SAML requirement.
* **Personal accounts no longer own resources.** On 2024-01-11 every personal account's projects moved into a free team with the slug `<username>s-projects`, now called a **Hobby team**; signing up creates one ([changelog](https://vercel.com/changelog/2024-01-account-changes), [Hobby](https://vercel.com/docs/plans/hobby)). The username and a "Delete Personal Account" action remain as leftovers ([Accounts](https://vercel.com/docs/accounts)).
* **Default team.** `defaultTeamId` is the team an API or CLI call acts on when it names none, and the one `/dashboard` opens. The first team a user creates becomes the default; leaving or losing it picks another ([Accounts](https://vercel.com/docs/accounts#default-team)).

### 2.2 Team Lifecycle and Plans

* **Creation and deletion.** `POST /v1/teams` with `{slug, name?}`; `DELETE /v1/teams/{teamId}` by an owner, after domains are removed or transferred; a user cannot delete the last Hobby team unless also on an Enterprise team [spec], ([Accounts](https://vercel.com/docs/accounts)). `GET /v2/teams` lists the caller's teams.
* **The plan belongs to the team** (`billing.plan`), and so do seats and invoices:
  * **Hobby**: free, one owner, no collaboration or roles, 200 projects, 100 deployments a day; exceeding a limit pauses the team ([Hobby](https://vercel.com/docs/plans/hobby)).
  * **Pro**: $20 a month including one deploying seat and $20 of usage credit; further Owner and Member seats are $20 each, viewer seats free; a 14-day trial with a single owner; SAML SSO is a $300-a-month add-on. Downgrading to Hobby removes every member but the owner ([Pro](https://vercel.com/docs/plans/pro-plan)).
  * **Enterprise**: contracts with committed spend; adds Directory Sync, the audit log, the Contributor and Security roles, project roles, access groups, Secure Compute and managed users.
* How many Hobby teams a user may hold is stated two ways (discrepancy, §10).

### 2.3 Memberships and Invitations

* **The team side** [spec]:
  * `GET /v3/teams/{teamId}/members` lists members with `uid`, `email`, `role`, `confirmed`, `joinedFrom`, `projects` (project roles), `accessRequestedAt` and `membershipSource` (`direct`, `organization-directory`, `team-directory`).
  * `POST /v2/teams/{teamId}/members` invites (owners only), taking `{email, role, projects: [{projectId, role}]}`; the default role is `VIEWER`.
  * `PATCH /v1/teams/{teamId}/members/{uid}` changes `role`, `teamPermissions` and `projects`, or confirms a pending join request; `DELETE` removes a member, declines a request or leaves.
* **Five ways to join** ([Accounts](https://vercel.com/docs/accounts#team-membership), [Managing members](https://vercel.com/docs/rbac/managing-team-members)):
  * an invitation by email, pending for seven days (30 with SAML enforced);
  * the team's **invite code** (`POST /v1/teams/{teamId}/members/teams/join`; visible to owners, rotatable);
  * a **join request** (`POST /v1/teams/{teamId}/request`) that an owner approves, at most 100 pending;
  * provisioning by SAML sign-up or Directory Sync;
  * **committing to the team's private repository**: with Auto Approval the committer becomes a Developer (a paid seat); with Manual Approval the deployment waits for an owner (§7.3).
* **`emailDomain`** is described in the spec as joining sign-ups from that domain automatically, but no current page documents it (unverified).
* **At least one owner.** The last owner or last confirmed member cannot leave; ownership moves by promoting a new owner first ([Accounts](https://vercel.com/docs/accounts#leaving-a-team)). Unlike Cloudflare, Vercel states this rule.

## 3. Above the Team: Organizations

* **Organizations** (private beta, Enterprise with committed spend) group teams under one invoice ([Organizations](https://vercel.com/docs/organizations), [Identity and access](https://vercel.com/docs/organizations/identity-and-access)).
  * An organization is created from an Enterprise team, which becomes its **billing team** (the dashboard says root team) and cannot leave it. Every child team keeps its own projects, members and settings; usage rolls up to the billing team. A team belongs to at most one organization and cannot move.
  * **Child teams** are created or linked with a plan: `enterprise` (draws on the commitment, at most 200) or `platform` (one Pro team per tenant of a multi-tenant platform, billed together).
  * **Organization Admins** act as owners of every team; only members of the billing team can become one (`OrgAdmin`, `OrgViewer` permissions). SAML, Directory Sync, managed users and deployment protection defaults can be set once for the organization, each team opting in.
  * Child teams lose several add-ons (Secure Compute, Static IPs, SIEM streaming, HIPAA and others).
* **API** [spec]: `/v1/organizations` (create from `?teamId=`, list, get, update, delete; `org_` IDs) and `/v1/organizations/{id}/teams` (cursor-paged list; create or link; delete, which **deletes the team**, not only the link). Teams in an organization carry `parentId`.
* Compared with Cloudflare: both added the layer late and for enterprises, and both reach every child with an implicit administrator; Vercel's organization owns the invoice, while Cloudflare's billing stays on each account (its organization usage endpoint is an alpha).

## 4. Below the Team: Projects and Deployments

### 4.1 The Project Is the Container

* **Everything deployed lives in a project**, and each project belongs to one team ([Projects](https://vercel.com/docs/projects)). A project holds deployments, environments and their variables, domains, the Git connection, build and runtime settings, functions, cron jobs, queues, workflows, sandboxes, firewall rules, deployment protection, analytics and observability. This is the opposite of Cloudflare, where each product names its own resource directly under the account.
* **IDs and names.** `prj_` IDs; names of up to 100 characters, unique per team; most paths accept either (`{idOrName}`) [spec].
* **What stays at the team level** [spec]: domains (registration and DNS), shared environment variables (`/v1/env`), storage stores (Blob, Global Config — Edge Config was renamed on 2026-07-29), integration installations (`icfg_`), drains, Secure Compute networks, access groups, webhooks, billing. Stores and integrations are **connected** to projects, which injects environment variables.
* **Databases come from the Marketplace.** Vercel KV and Vercel Postgres are no longer first-party; databases are provisioned from providers such as Neon, Upstash and Supabase and appear as integration resources ([Storage](https://vercel.com/docs/storage)).
* **Transfers.** A project moves between teams without downtime, keeping deployments, variables, domains and the Git link, but not integrations, stores, logs, drains or Secure Compute ([Transferring projects](https://vercel.com/docs/projects/transferring-projects)). Across owners it is a request with a 24-hour code (`POST /projects/{idOrName}/transfer-request`, accepted with `PUT /projects/transfer-request/{code}`) [spec]. Stores have their own transfer.

### 4.2 Environments

* **Development, Preview and Production** by default; **custom environments** on Pro (one included, up to 16) and Enterprise (12 included, up to 22), each with a slug, a branch matcher and its own variables (`/v9/projects/{idOrName}/custom-environments`) ([Environments](https://vercel.com/docs/deployments/environments)).
* The first deployment of a project is always Production.

### 4.3 Deployments

* **Immutable resources** with `dpl_` IDs: `POST /v13/deployments`, `GET /v13/deployments/{idOrUrl}` (by ID or hostname), `DELETE` [spec].
* **Generated URLs** ([Generated URLs](https://vercel.com/docs/deployments/generated-urls)), all under the team slug:
  * per deployment: `<project>-<hash>-<team>.vercel.app` (nine random characters);
  * per branch: `<project>-git-<branch>-<team>.vercel.app`;
  * production: `<project>-<team>.vercel.app`.

  Pro and Enterprise can replace `vercel.app` with their own domain (preview deployment suffix).
* **Aliases** point domains at deployments (`/v4/aliases`, `/v2/deployments/{id}/aliases`). **Promotion** (`POST /v10/projects/{projectId}/promote/{deploymentId}`) and **rollback** (`POST /v1/projects/{projectId}/rollback/{deploymentId}`) move production aliases, one job per project at a time (`409` otherwise). After a rollback, production domains stop following new deployments until the next promotion. Hobby can roll back one step; Pro and Enterprise to any retained production deployment ([Instant rollback](https://vercel.com/docs/instant-rollback)).

## 5. Authorization

### 5.1 Concepts

Vercel's model is a fixed set of roles with add-ons, not policies ([Access roles](https://vercel.com/docs/rbac/access-roles)):

| Layer | What it is | Cloudflare counterpart |
| :--- | :--- | :--- |
| Team role | One of eight fixed roles per member | account-scoped role |
| Extended permission | An add-on capability on top of a compatible team role | a permission group added to a policy |
| Project role | Admin, Developer or Viewer on one project, for Contributors | a resource-scoped role |
| Access group | A set of members × a set of (project, project role) | a user group whose policies name resources |

A member may hold several roles and permissions and gets the most permissive combination; nothing denies. There are no custom roles and no policy objects for members, and access tokens carry no permissions at all (§6.1). Per-resource permissions exist only for third-party applications, in private beta (§6.3).

### 5.2 Team Roles

Team roles need Pro or Enterprise; the API enum is `OWNER`, `MEMBER`, `DEVELOPER`, `SECURITY`, `BILLING`, `VIEWER`, `VIEWER_FOR_PLUS`, `CONTRIBUTOR` [spec].

| Role | Plans | Can |
| :--- | :--- | :--- |
| Owner | Pro, Enterprise | everything, including billing, members and roles; administrator of every project |
| Member | Pro, Enterprise | everything on projects (deployments, domains, integrations, settings); not billing or invitations |
| Developer | Pro, Enterprise | deploy, manage preview and development variables and domains; reach production only by merging to the production branch |
| Security | Enterprise | firewall, rate limiting, deployment protection; read-only on projects |
| Billing | Pro (one), Enterprise | billing; read-only on projects; free |
| Pro Viewer | Pro | read projects and deployments, comment on previews; no logs, settings or usage; free |
| Enterprise Viewer | Enterprise | read everything, including logs, settings and usage |
| Contributor | Enterprise | nothing until given project roles |

Sources: [Team-level roles](https://vercel.com/docs/rbac/access-roles/team-level-roles). Which enum value is Pro Viewer and which is Enterprise Viewer is not stated (unverified: `VIEWER_FOR_PLUS` is probably Pro Viewer).

### 5.3 Project Roles

* Enterprise only: **Project Administrator** (`ADMIN`: all settings, every environment, production variables, domains), **Project Developer** (`PROJECT_DEVELOPER`: deploy, including production by merging; preview and development variables), **Project Viewer** (`PROJECT_VIEWER`: read-only, including variables) ([Access roles](https://vercel.com/docs/rbac/access-roles)).
* Team roles imply project roles: Owner and Member are Admin everywhere, Developer is Project Developer, Billing and Viewers are Project Viewer. Only a **Contributor** receives configurable project roles; a Developer may additionally become Admin, and only through an access group.
* `/v1/projects/{idOrName}/members` lists, adds and removes project members, returning `role`, `computedProjectRole` and `teamRole` [spec]. A `PROJECT_GUEST` value appears in responses without documentation (unverified).

### 5.4 Extended Permissions

Add-ons that take effect only with a compatible team role ([Extended permissions](https://vercel.com/docs/rbac/access-roles/extended-permissions)); granted per member in the dashboard or as `teamPermissions` [spec]:

| Permission | Adds to | Already in |
| :--- | :--- | :--- |
| Create Project | Developer, Contributor | Owner, Member |
| Full Production Deployment (production from the CLI, promote, rollback) | Developer | Owner, Member |
| Usage Viewer | Developer, Security, Member, Viewer | Owner, Billing |
| Integration Manager, Connector Manager | Developer, Security, Billing, Viewer, Contributor | Owner, Member |
| Environment Manager, Environment Variable Manager | Developer | Owner, Member |
| Workflow Run Data Viewer | Security, Billing, Viewer, Contributor | Owner, Member, Developer |

The API enum also lists `OrgAdmin`, `OrgViewer` and permissions for AI Gateway and v0, which the RBAC pages do not describe [spec].

### 5.5 Access Groups

* Enterprise only, managed by Owners and Members ([Access groups](https://vercel.com/docs/rbac/access-groups)). An access group names members and (project, project role) pairs; each member receives those project roles.
* The highest role wins across groups and direct grants (Admin > Project Developer > Project Viewer); groups only add and never override team roles. They matter for Contributors (any project role) and Developers (Admin only); for other team roles they are ignored.
* Directory Sync can map an identity-provider group to a team role or to an access group; members mapped only to an access group become Contributors.
* API: `/v1/access-groups` (`ag_` IDs), with `/members` and `/projects`; updates use `POST`, not `PATCH` [spec].

## 6. Credentials

### 6.1 Access Tokens

* **Every token belongs to a user**; there is no team-owned token or service account ([Access tokens](https://vercel.com/docs/accounts/access-tokens)). A token has a **scope**, not permissions; it acts with its owner's roles within that scope:
  * **Full Account**: every team the user belongs to; requests pick a team with `?teamId=` or `?slug=`, else the default team;
  * **Team**: one team;
  * **Project**: one project (since 2026-07-30); other projects and team-level resources are refused ([changelog](https://vercel.com/changelog/project-scoped-tokens)).
* **Minting.** Full Account tokens, and team tokens through the API, need a Full Account token; a team token may mint project tokens in its team; a project token mints nothing; a CLI login session cannot create tokens. Teams can require 2FA or SAML before a token is scoped to them.
* **API** [spec]: `POST /v3/user/tokens` with `{name, expiresAt?, projectId?}` (and `teamId`), returning `bearerToken` once; `GET /v6/user/tokens`; `GET /v5/user/tokens/{id}` (`current` for the caller); `DELETE /v3/user/tokens/{id}`. Metadata: `kind` (`access-token`, `app`, `sign-in-session`, ...), `prefix`, `suffix`, `scopes` (user or team, with origin and expiry, and a time-limited `sudo` after re-authentication), `expiresAt`, `leakedAt`, `leakedUrl`, `revokedAt`.
* **Formats** (2026-02-09): `vcp_` personal token, `vci_` integration token, `vca_` application access token, `vcr_` application refresh token, `vck_` API key. Tokens leaked to public GitHub, gists or npm are revoked automatically and the owner notified ([changelog](https://vercel.com/changelog/new-token-formats-and-secret-scanning)).
* **Closest to a team identity**: integration installations (§6.2), and **OIDC policies**, which exchange a CI system's OIDC token (RFC 8693, `POST /login/oauth/token`) for a short-lived token of a Vercel built-in application such as the CLI; actions are attributed to the application on the team, so they survive people leaving ([OIDC policies](https://vercel.com/docs/oidc/policies)).
* Compared with Cloudflare: no permission subset in a token, no account-owned tokens, no IP or not-before conditions; but a project scope, and leak detection by prefix as in Cloudflare.

### 6.2 Integrations

* **Marketplace integrations** install into a team, for all or selected projects, through an OAuth code flow: the code is exchanged at `POST /v2/oauth/access_token` for a token bound to the installation (`icfg_`) ([API integrations](https://vercel.com/docs/integrations/create-integration/vercel-api-integrations)).
* **Short-lived tokens.** Long-lived integration tokens are deprecated; new integrations obtain tokens of at most an hour with a client-credentials grant per installation, without refresh tokens ([Short-lived tokens](https://vercel.com/docs/integrations/create-integration/short-lived-access-tokens)).
* **Scopes** are per resource, read or read-write: `project`, `project-env-vars` (the integration's own), `deployment`, `deployment-check`, `domain`, `edge-config`, `drains`, `team`, `user`, `billing`, ... Adding a scope needs the owner's confirmation; removing one is immediate.
* **Tied to a person.** If the installing user leaves the team, the installation is disabled (`403 integration_configuration_disabled`) and removed after 30 days ([Manage integrations](https://vercel.com/docs/integrations/install-an-integration/manage-integrations-reference)).

### 6.3 Sign in with Vercel

* Vercel is an OAuth 2.0 and OpenID Connect provider for third-party applications, generally available ([Sign in with Vercel](https://vercel.com/docs/sign-in-with-vercel)): authorization at `https://vercel.com/oauth/authorize` with **PKCE required**, tokens at `https://api.vercel.com/login/oauth/token`, plus revoke, introspect, userinfo and discovery.
* Clients authenticate with a secret, a signed JWT (RFC 7523) or an OIDC token from a trusted issuer. Access tokens (`vca_`) last an hour; refresh tokens (`vcr_`) 30 days, single use and rotated.
* Scopes are `openid`, `profile`, `email`, `offline_access`. **API permissions** (private beta) are per resource with Read, Read and Write, Manage or Use, granted on a team (access groups, audit logs, billing, domains, members, firewall, webhooks, ...) or a project (deployments, production or other variables, members, bypass, firewall, sandboxes) ([Scopes and permissions](https://vercel.com/docs/sign-in-with-vercel/scopes-and-permissions)). This is Vercel's nearest equivalent of Cloudflare's permission groups, offered to applications rather than to tokens.

### 6.4 OIDC Federation

* **Outbound**: every build and function receives a Vercel-issued OIDC token (`VERCEL_OIDC_TOKEN`, or the `x-vercel-oidc-token` request header) to reach AWS, GCP, Azure or any service without stored secrets; on all plans ([OIDC](https://vercel.com/docs/oidc), [Reference](https://vercel.com/docs/oidc/reference)).
  * Issuer per project: `https://oidc.vercel.com/<team>` (team mode, the default) or `https://oidc.vercel.com` (global mode).
  * Claims: `sub` = `owner:<team>:project:<project>:environment:<env>`, plus `owner_id`, `project_id`, `deployment_id`, `environment`; renaming a team or project changes them.
  * Lifetimes: an hour in builds, two hours in functions, twelve in local development.
* **Inbound**: OIDC policies (§6.1) and Trusted Sources (§7.2) accept tokens from other issuers.

## 7. Access to Deployments

Vercel authorizes visitors of deployments separately from API callers, as part of the hosting product; Cloudflare leaves this to Access, a separate Zero Trust product.

### 7.1 Deployment Protection

* **Scope** per method ([Deployment protection](https://vercel.com/docs/deployment-protection)): Standard Protection (everything except custom domains, the default), All Deployments, or, with Trusted IPs, production only. Teams set defaults for new projects.
* **Methods**:
  * **Vercel Authentication** (all plans): visitors logged in to Vercel with access to the project, or granted access on request;
  * **Password Protection** (Enterprise, or $20 a month per project on Pro);
  * **Trusted IPs** (Enterprise, IPv4 only);
  * **Passport** (Enterprise): visitors authenticated by the customer's identity provider.

### 7.2 Bypasses

* **Protection Bypass for Automation**: a per-project secret sent as `x-vercel-protection-bypass` (one exposed as `VERCEL_AUTOMATION_BYPASS_SECRET`), managed with `PATCH /v1/projects/{idOrName}/protection-bypass` [spec].
* **Shareable links**: a secret per branch or alias, optionally expiring, which can also grant or deny named users (`PATCH /aliases/{id}/protection-bypass`) [spec].
* **Trusted Sources**: callers presenting an OIDC token (`x-vercel-trusted-oidc-idp-token`) from the same project, other projects of the team, or external issuers such as GitHub Actions, matched on audience and identity claims and on source and target environment.
* **Exceptions**: named preview domains made public, and up to five path prefixes open to CORS preflight `OPTIONS` requests.

### 7.3 Authorization from Git

* **Private repositories**: a commit deploys only if its author has access to the project, matched through the author's login connections. On Pro and Enterprise a non-member is added as a Developer automatically or after an owner's approval (§2.3); on Hobby only the owner's commits deploy ([Git](https://vercel.com/docs/git)).
* **Forks of public repositories** need a member's authorization before their pull request deploys, protecting variables and the OIDC token (Git Fork Protection, which a project can turn off).
* **Verified commits** (GitHub, since 2025-11-24): unverified commits are cancelled when `requireVerifiedCommits` is set.
* **Protected Git scopes** (Enterprise): up to five Git namespaces that only the listed teams may deploy from.
* **No approval step** guards production; required **deployment checks** hold a promotion until they pass ([Deployment checks](https://vercel.com/docs/deployment-checks)).

## 8. Team Security

* **SAML SSO** (Enterprise; Pro add-on): one connection per team, enforceable, sessions of a day by default (an hour to 30 days); sign-ups through SAML join the team ([SAML](https://vercel.com/docs/saml)).
* **Directory Sync** (Enterprise): SCIM provisioning that maps groups to team roles or access groups and overwrites manual roles ([Directory Sync](https://vercel.com/docs/directory-sync)).
* **Enterprise Managed Users**: with SAML enforced, Directory Sync and a verified email domain, accounts on that domain are owned by the team, sign in only through SSO, cannot join other teams and are deleted when removed from all of them ([EMU](https://vercel.com/docs/security/enterprise-managed-users)).
* **2FA enforcement** per team: members without 2FA keep their seat but lose access; personal tokens follow their owner, integration tokens are exempt. Every user must set up an authenticator by 2027-01-20 ([2FA enforcement](https://vercel.com/docs/two-factor-enforcement)).
* **Audit log** (Enterprise; Owner and Security roles): a CSV export of 90 days with `timestamp`, `action`, actor, location, user agent, `request_id`, `previous` and `next`, and **audit log drains** replacing SIEM streaming. There is no REST query API; the nearest is `GET /v3/events` (user events), whose coverage is unverified ([Audit log](https://vercel.com/docs/audit-log)). An activity log exists on every plan.

## 9. The Public API

### 9.1 Versions per Endpoint

* One host, `https://api.vercel.com`, and **a version per operation**, not per API [spec]: projects are listed at `/v10/projects`, created at `/v11/projects` and read or updated at `/v9/projects/{idOrName}`; deployments are created at `/v13/deployments` and listed at `/v7/deployments`.
* The spec has 366 paths and 504 operations: 330 at v1, 77 at v2, few above; 35 have no version at all (AI Gateway, storage stores, DNS records, transfers). High numbers survive only on the oldest resources [spec].
* **No written versioning policy.** Older versions stay routed: the Terraform provider still calls `/v8/projects` and the CLI documentation `/v6/deployments`; unknown versions answer `400 Invalid API version` [probe]. Deprecations and sunsets are announced in the changelog; renames keep the old path working (`/v1/edge-config` beside `/v1/global-config`) ([changelog](https://vercel.com/changelog/edge-config-is-now-global-config)).

### 9.2 Tenancy in Requests

* **The team is a query parameter**, not a path segment: 434 of 504 operations take `teamId` and 410 take `slug` [spec]. Without either, a Full Account token acts on the default team; team and project tokens imply theirs; a request that resolves no team gets `401` ([Getting started](https://vercel.com/docs/rest-api/getting-started)).
* Exceptions put the owner in the path: `/v1|v2|v3/teams/{teamId}/...` for team administration, `/v1/organizations/{organizationId}/...`, and the OCI-style container registry (`/v2/{teamSlug}/{projectSlug}/{repository}/manifests/{reference}`).
* The CLI adds `teamId` itself; its source warns that an empty value silently targets the personal scope ([client.ts](https://github.com/vercel/vercel/blob/main/packages/cli/src/util/client.ts)).

### 9.3 IDs

* **Prefixed opaque IDs** [spec]: `team_`, `prj_`, `dpl_`, `org_`, `icfg_` (installation), `oac_` (application client), `ecfg_` (Global Config), `env_`, `ag_` (access group), `account_hook_` (webhook), `sbx_` (sandbox), `uev_` (event). Project variable IDs in examples carry no prefix.
* **ID or name in one parameter**: `{idOrName}` for projects, `{idOrUrl}` for deployments (ID or hostname), `{idOrAlias}`; domains are keyed by the domain itself.

### 9.4 Responses and Errors

* **No envelope**: a resource comes back as the object itself; a list as an object with a named array and `pagination`, for example `{"projects": [...], "pagination": {"count": 20, "next": 1702000000000, "prev": null}}` [spec]. `GET /v10/projects` may return either a bare array or that object, and the documentation tells clients to accept both.
* **Errors** are `{"error": {"code": "<snake_case>", "message": "..."}}`, sometimes with extra fields: `forbidden`, `not_found`, `bad_request`, `rate_limited` (with `limit {remaining, reset, total}`), `conflict_aliases` (with `aliases`), `env_key_invalid_characters` (with `key`) ([Errors](https://vercel.com/docs/rest-api/errors)). Newer endpoints add other shapes: `ConnectError` with a stable code, and validation errors `{message, issues}` [spec].
* **HTTP status carries meaning**: `403` for a missing, invalid or insufficient token, `401` for no resolvable team, `402` for a missing payment, `404`, `409`, `422`, `429`; success uses `200`, `201`, `202`, `204` and `304` [spec].

### 9.5 Lists and Writes

* **Timestamp pagination** dominates: `limit` with `until` and `since` in milliseconds; `pagination.next` is the `until` of the next, older page, as the CLI's pager shows. Newer areas (AI Gateway, sandboxes, organizations, firewall events, feature flags, 31 operations) use an opaque `cursor`; one uses `page`, one `offset` [spec].
* **Filtering** uses flat parameters per endpoint (`projectId`, `target`, `state`, `branch`, `sha` on deployments; `search` on 15 operations); there is no shared grammar.
* **PATCH updates** (51 operations against 25 PUT); PUT replaces whole configurations (firewall, Global Config, DNS records). State changes are verbs as sub-resources: `/cancel`, `/promote/{deploymentId}`, `/rollback/{deploymentId}`, `/verify`.
* **No idempotency key** anywhere in the spec; `?upsert=true` on variable creation and `If-Match` on two operations are the only guards [spec]. Every response carries `x-vercel-id` [probe].

### 9.6 Rate Limits

* **Hundreds of named limits** per endpoint and plan, each with a window and a scope (owner, user, team, project) ([Limits](https://vercel.com/docs/limits#rate-limits)). Examples: deployments a day 100 (Hobby), 6,000 (Pro), 24,000 (Enterprise); deployments an hour 100, 450, 1,800; reading deployments 500 a minute per user; creating variables 120 a minute.
* Limits are per endpoint, so others keep working. Headers: `X-RateLimit-Limit`, `X-RateLimit-Remaining`, `X-RateLimit-Reset` (Unix seconds), and `Retry-After` on `429`. Sandbox provisioning uses ramping "dynamic quotas".
* Compared with Cloudflare's single budget of 1,200 requests per five minutes shared with the dashboard, Vercel's limits are finer and tied to plans.

### 9.7 Spec, SDK, CLI and MCP

* **The spec** drives the reference documentation and the SDK; vendor extensions include `x-vercel-cli` (CLI names and arguments for 74 operations) and `x-speakeasy-*` [spec].
* **`@vercel/sdk`** for TypeScript is generated by Speakeasy from the spec ([vercel/sdk](https://github.com/vercel/sdk)).
* **The Terraform provider and the CLI are hand-written**, each with its own HTTP client and hard-coded versioned paths. The CLI's `vercel api` command, however, reads the spec (cached for a day) to call any operation, mapping methods to verbs (`ls`, `get`, `add`, `rm`, `update`) ([vercel api](https://vercel.com/docs/cli/api)). A Go rewrite of the CLI has begun.
* **Vercel MCP** is a remote MCP server at `https://mcp.vercel.com` with OAuth, covering documentation, teams, projects, deployments and analytics ([Vercel MCP](https://vercel.com/docs/mcp/vercel-mcp)).

### 9.8 Webhooks and Drains

* **Webhooks** (Pro and Enterprise): `/v1/webhooks` with `{url, events, projectIds?}`; the signing secret is returned once; there is no update [spec]. 121 dot-named event types (`deployment.*`, `project.*`, `domain.*`, `firewall.*`, ...). Payloads are `{id, type, createdAt, payload, region}`, signed with `x-vercel-signature` (HMAC-SHA1 of the body), retried with backoff for 24 hours ([Webhooks](https://vercel.com/docs/webhooks)).
* **Drains** (`/v1/drains`) export logs, traces, analytics and audit events with filters, sampling and transforms, signed the same way; the older log-drain endpoints are deprecated ([Drains security](https://vercel.com/docs/drains/security)).

## 10. Inconsistencies and Open Questions

* **Versions.** One resource spreads over several versions (`/v9`, `/v10`, `/v11` for projects), with no published policy for bumping or retiring them.
* **Response shapes.** One list may be an array or an object; three error shapes coexist; the spec declares `410` on most operations without saying why.
* **Pagination.** Millisecond timestamps for older resources, opaque cursors for newer ones, plus one page and one offset endpoint; the `next` → `until` rule is documented only by the CLI's source.
* **Naming.** Edge Config renamed Global Config with old operation IDs and parameters; personal accounts that became Hobby teams but kept usernames and "Delete Personal Account"; access-group updates by `POST`.
* **Documentation**:
  * the extended-permissions page and the access-roles page disagree on which roles include Usage Viewer and Environment Manager, and the latter omits two permissions;
  * paid seats: the Pro page names Owner and Member, the accounts page adds Developer;
  * one Hobby team per user (Pro page) versus creating more Hobby teams (accounts page).
* **Unverified**:
  * the meaning of `VIEWER_FOR_PLUS` and `PROJECT_GUEST`;
  * `Team.emailDomain` automatic joining;
  * expiry presets for tokens;
  * whether old version prefixes keep their old behaviour;
  * whether `/v3/events` covers the audit log;
  * whether the AI Gateway, v0 and organization permissions follow the same rules as the documented ones.

## 11. Compared with Cloudflare, and Notes for Cared

| | Cloudflare | Vercel |
| :--- | :--- | :--- |
| Tenant | account | team (personal accounts became Hobby teams) |
| Above the tenant | Organization (beta) | Organization (private beta, owns billing) |
| Under the tenant | each product's own resource | the project, holding nearly everything |
| Grants | policies: permission groups × scopes, allow and deny | fixed roles + extended permissions + project roles + access groups |
| Smallest scope | one resource | one project |
| Tokens | user- or account-owned, carrying policies and conditions | user-owned, carrying only a scope (account, team, project) |
| Team identity for automation | account-owned tokens | OIDC policies, integration installations |
| Versioning | one version, `v4` | a version per operation |
| Tenant in the URL | path (`/accounts/{id}/...`) | query (`?teamId=`) |
| Envelope | `{success, errors, result, result_info}` | none; `{error: {code, message}}` |
| Error detail | numeric codes, coarse HTTP status | string codes, meaningful HTTP status |
| Pagination | page and cursor | timestamp and cursor |
| Rate limits | one budget per principal | named limits per endpoint and plan |
| Generated clients | SDKs, Terraform, CLI from one spec | the SDK only |

Observations to weigh when cared's design is decided; none is a decision:

* **Cared already follows Cloudflare on the container question** (architecture §3.1: no universal project). Vercel shows the other choice: a project as the unit of deployment, members, protection and tokens makes the hosting product simple to grant and transfer, but forces stores and integrations to be "connected" from the team.
* **Things worth borrowing from Vercel**: a stated rule that a team keeps an owner; project-scoped tokens; OIDC tokens issued to workloads, with claims naming team, project and environment; OIDC token exchange as a team identity for CI; protection of deployments for visitors, with bypass secrets and trusted OIDC callers; deployments authorized from the commit author; webhooks with a signed, typed event catalog.
* **Things to avoid**: a version per operation; the tenant as an optional query parameter that silently falls back to a default; an ID-or-name parameter that makes names part of the API; tokens tied to the person who installed an integration; three error shapes. Cared's AIP-style contracts (architecture §4.3) put the account in the path and give one error model.
