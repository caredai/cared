# Supabase's Organization, Authorization and API Model

> English | [简体中文](supabase.zh-CN.md)

> A reference for cared's design: how the hosted Supabase platform models organizations, members, permissions, credentials, access to project data and its public APIs, as researched on 2026-12-09. It is the companion of [cloudflare.md](cloudflare.md) and [vercel.md](vercel.md); what cared takes from any of them is decided in [architecture.md](../architecture.md), not here. Supabase Auth as a product for end users appears only where it authorizes access to project data.

---

## 1. Sources and Conventions

* **Three OpenAPI specs** of the Management API, downloaded on 2026-12-09:
  * [v1](https://api.supabase.com/api/v1-json): "Supabase API (v1)", 116 paths and 174 operations, cited as **[spec-v1]**;
  * [v2](https://api.supabase.com/api/v2-json): "Supabase API (v2)", 65 paths and 85 operations, cited as **[spec-v2]**;
  * [v0](https://api.supabase.com/api/v0-json): "Supabase API (Experimental)", whose endpoints may change at any time, cited as **[spec-v0]**.

  Counts marked with a spec were taken from these files.
* **Documentation** on [supabase.com/docs](https://supabase.com/docs), the [changelog](https://supabase.com/changelog), the [pricing page](https://supabase.com/pricing), and the source of the CLI ([supabase/cli](https://github.com/supabase/cli)), the client library ([supabase/supabase-js](https://github.com/supabase/supabase-js)), the Terraform provider ([supabase/terraform-provider-supabase](https://github.com/supabase/terraform-provider-supabase)) and the MCP server ([supabase-community/supabase-mcp](https://github.com/supabase-community/supabase-mcp)).
* **[probe]** marks behaviour observed by unauthenticated requests to `api.supabase.com`.
* Management API paths are relative to `https://api.supabase.com`. **Unverified** marks a statement no primary source confirms; **discrepancy** marks two official sources that disagree. Both are collected in §10.

## 2. Identities

### 2.1 User and Organization

* **A user is a login identity.** `GET /v1/profile` returns `gotrue_id`, `primary_email` and `username` [spec-v1]; members are keyed by a UUID `user_id`. Accounts signed in through SAML SSO are separate accounts from password or GitHub accounts with the same email ([SSO](https://supabase.com/docs/guides/platform/sso)).
* **The organization is the tenant**: projects belong to organizations, not to users ([Transfer ownership](https://supabase.com/docs/guides/platform/project-transfer/transfer-ownership)). It carries the plan, billing, members and security settings.
  * `GET /v1/organizations` lists the caller's organizations as `{id, slug, name}`; `id` is deprecated in favour of `slug` [spec-v1].
  * The **slug** is an opaque 20-character string (example `tsrqponmlkjihgfedcba`), not a vanity name, and is the only identifier in paths [spec-v1].
  * `GET /v1/organizations/{slug}` adds `plan` (`free`, `pro`, `team`, `enterprise`, `platform`; the last is undocumented) and release channels; `GET /v1/organizations/{slug}/entitlements` returns feature flags such as `project_scoped_roles`, `security.enforce_mfa`, `security.audit_logs_days`, `branching_limit` and `custom_domain` [spec-v1].
* **No personal scope.** Every user gets an ordinary organization at sign-up ([SSO](https://supabase.com/docs/guides/platform/sso)); there is no special personal type and no default organization in API calls, because every call names its project or organization.
* **Lifecycle.** `POST /v1/organizations` takes only `name` [spec-v1]. Deletion exists only as `DELETE /v0/organizations/{slug}` [spec-v0], after all projects are deleted (unverified which roles may delete).

### 2.2 Plans and Billing

* **The plan, payment method and invoices belong to the organization**; plans cannot be mixed within one, and quotas are summed across its projects ([Billing](https://supabase.com/docs/guides/platform/billing-on-supabase)). The per-project `plan` field on creation is deprecated [spec-v1].
* **Plans** ([pricing](https://supabase.com/pricing)): Free; Pro from $25 a month; Team from $599; Enterprise by contract.
* **Compute is billed per project**, hourly, by instance size from Nano and Micro up to 16XL and beyond; paid plans include $10 a month of compute credits, about one Micro project ([Compute](https://supabase.com/docs/guides/platform/manage-your-usage/compute)). Add-ons per project (`compute_instance`, `pitr`, `custom_domain`, `ipv4`, `log_drain`, MFA methods, ...) are managed at `/v1/projects/{ref}/billing/addons` [spec-v1].
* **Free limits**: two active projects, counted per Owner or Administrator across every free organization they hold; inactive projects pause after a week ([pricing](https://supabase.com/pricing), [Billing FAQ](https://supabase.com/docs/guides/platform/billing-faq)).
* **Spend cap** on Pro, on by default, covering usage but not compute, branches, replicas or add-ons ([Cost control](https://supabase.com/docs/guides/platform/cost-control)).

### 2.3 Memberships and Invitations

* **Invitations** come from the organization's settings, valid for 24 hours; an invitation with a project-scoped role names one project, more are added after acceptance; an invitation sent from an SSO account can be accepted only by an account of the same identity provider ([Access control](https://supabase.com/docs/guides/platform/access-control)).
* **SSO auto-join**: users of a verified email domain join with a default role ([SSO](https://supabase.com/docs/guides/platform/sso)).
* **At least one owner**: the last Owner must promote or invite another before leaving ([Access control](https://supabase.com/docs/guides/platform/access-control)).
* **API.** v1 only reads members (`GET /v1/organizations/{slug}/members`: `user_id`, `email`, `role_name`, `mfa_enabled`) [spec-v1]. v2 manages them, on Team and Enterprise only [spec-v2]:
  * `GET /v2/organizations/{slug}/members` (cursor-paged; each member with `roles[]` of `{name, scope: organization | project, projects}`), `GET /v2/organizations/{slug}/roles`;
  * `GET|POST|DELETE /v2/organizations/{slug}/members/invitations`, up to 50 per request with `email`, `role`, `projects` and `require_sso`;
  * `PATCH /v2/organizations/{slug}/members/{user_id}/roles` (organization role when `projects` is omitted, project roles otherwise), `DELETE /v2/organizations/{slug}/members/{user_id}`.

  There is no API to accept an invitation.

## 3. Above the Organization

* **No layer above organizations** appears in the documentation or in any of the three specs. A company with several organizations has several bills and member lists. Cloudflare and Vercel both added an organization layer for this; Supabase has not.
* **Supabase for Platforms** serves multi-tenant products instead ([blog](https://supabase.com/blog/supabase-for-platforms), [guide](https://supabase.com/docs/guides/integrations/supabase-for-platforms)): the platform creates a project per customer in an organization it owns (`POST /v1/projects`), and a customer may later **claim** the project into an organization of their own (`GET /v1/oauth/authorize/project-claim`), the platform keeping OAuth access. The claim-token endpoints are marked internal [spec-v1]. Whether the `platform` plan value belongs to this offering is unverified.

## 4. Below the Organization: Projects and Branches

### 4.1 The Project Is a Database

* **A project is a dedicated Postgres instance on its own server** with the services around it: the Data API (PostgREST), Auth, Storage, Realtime, Edge Functions and GraphQL ([Compute](https://supabase.com/docs/guides/platform/manage-your-usage/compute)). Everything is configured per project (`/v1/projects/{ref}/config/auth`, `/postgrest`, `/config/storage`, `/functions`, ...) [spec-v1]. Like Vercel's project it is the container of almost everything; unlike it, the container is a stateful database instance, not a set of deployments.
* **`ref`**: exactly 20 lowercase letters, never changing, used in every path and in the hostname `<ref>.supabase.co`; the old numeric `id` is deprecated [spec-v1].
* **Creation**: `POST /v1/projects` with `organization_slug`, `name`, `db_pass` and optionally `region_selection` (a region code or a `smartGroup` of `americas`, `emea`, `apac`), `desired_instance_size` and a GitHub repository [spec-v1].
* **Status** is a 17-value enum (`ACTIVE_HEALTHY`, `INACTIVE` for paused, `COMING_UP`, `RESTORING`, `RESIZING`, ...) [spec-v1]. `POST /v1/projects/{ref}/pause` and `/restore` [spec-v1]; how long a paused project stays restorable is stated two ways (discrepancy, §10).
* **Deletion** (`DELETE /v1/projects/{ref}`) is permanent, backups included ([Delete project](https://supabase.com/docs/guides/platform/delete-project)).
* **Read replicas**, billed per hour at the primary's size, and **one custom domain or vanity subdomain** per project, as paid add-ons ([Read replicas](https://supabase.com/docs/guides/platform/read-replicas), [Custom domains](https://supabase.com/docs/guides/platform/custom-domains)).
* **Transfers between organizations** ([Project transfer](https://supabase.com/docs/guides/platform/project-transfer)): preview with `POST /v2/projects/{ref}/transfers/previews`, then `POST /v2/projects/{ref}/transfers` with `target_organization_slug` [spec-v2]. The caller must be Owner of the source and hold an organization-wide role in the target; project-scoped roles, a GitHub connection or unpaid invoices block a transfer; the project keeps its data, URL and keys, and there is no undo ([Requirements](https://supabase.com/docs/guides/platform/project-transfer/requirements)).

### 4.2 Branches

* **A branch is a project**: its own instance, `ref`, credentials and URL, linked by `parent_project_ref` ([Branching](https://supabase.com/docs/guides/deployment/branching)). Every `/v1/projects/{ref}/...` endpoint therefore works on branches.
* **Preview branches** follow pull requests and are deleted on merge or close; **persistent branches** serve staging; branches start without data unless `with_data` is set. Branching works with or without Git since May 2026 ([changelog](https://supabase.com/changelog/45702-developer-update-may-2026)).
* **API** [spec-v1]: list and create under the parent (`/v1/projects/{ref}/branches`), act on the branch (`/v1/branches/{branch_id_or_ref}` with `/push`, `/merge`, `/reset`, `/restore`, `/diff`). Merging into production needs the production-branch write permission since 2026-11-16 ([changelog](https://supabase.com/changelog/branch-merge-requires-production-write)).
* Branches are billed hourly like projects and fall outside the spend cap and compute credits ([Branching usage](https://supabase.com/docs/guides/platform/manage-your-usage/branching)).

## 5. Authorization

### 5.1 Two Planes

Supabase authorizes two different things in two different ways:

| Plane | Who | Mechanism |
| :--- | :--- | :--- |
| Control plane | members, tokens and OAuth apps managing the platform | fixed organization roles, optionally per project (§5.2), narrowed by token permissions (§6) |
| Data plane | applications and end users reading and writing project data | API keys choosing a Postgres role, JWTs naming the user, and Postgres grants and Row Level Security (§7) |

Cloudflare and Vercel authorize their products' data inside the platform; Supabase delegates it to the database.

### 5.2 Organization Roles

Five fixed roles; no custom roles ([Access control](https://supabase.com/docs/guides/platform/access-control)):

| Role | Plans | Can |
| :--- | :--- | :--- |
| Owner | all | everything, including organization settings, adding Owners and transferring projects |
| Administrator | all | members other than Owners, billing, integrations, OAuth apps; create, pause and delete projects; project settings and secrets |
| Developer | all | project contents: data, auth users, storage objects, functions, backups, development branches; read keys; not project settings |
| Read-only | Team, Enterprise | view; SQL limited to `SELECT` as a role with `pg_read_all_data` |
| No-access | Team, Enterprise | nothing, a base for project-scoped roles; organization-wide only (since 2026-10-05, [changelog](https://supabase.com/changelog/no-access-org-role)) |

Every role can list members, view billing and read the audit log. Owners and Administrators manage network restrictions, SSL enforcement, API settings and secret keys; Developers manage data but not configuration.

### 5.3 Project-Scoped Roles

* On Team (predefined roles, since 2025-04-21) and Enterprise (custom roles, per the pricing page), a member's role can be assigned per project instead of organization-wide ([changelog](https://supabase.com/changelog/35172-project-scoped-roles-now-available-in-team-plans), [pricing](https://supabase.com/pricing)).
* The pattern for least privilege is No-access in the organization plus roles on chosen projects; such members do not see other projects.
* An organization-wide role covers current and future projects. Project-scoped members block a project transfer (§4.1).
* Compared with Vercel: the same idea as Contributor plus project roles, but with the same role names at both levels and an API to assign them (§2.3).

## 6. Credentials for the Control Plane

### 6.1 Personal Access Tokens

* **Every token belongs to a user** and never exceeds the owner's current role, checked on every request; there are no organization-owned tokens or service accounts ([Personal access tokens](https://supabase.com/docs/guides/platform/personal-access-tokens)). Tokens are sent as `Authorization: Bearer sbp_...`.
* **Scoped tokens** (generally available on 2026-10-06, [changelog](https://supabase.com/changelog/scoped-personal-access-tokens-ga)) narrow a token like a Cloudflare token does:
  * **resources**: selected projects of one organization, or all projects of selected organizations;
  * **permissions**: about 45 named permissions, each read or read-write, grouped as project, database, application services, infrastructure, and account and organization (for example Database config, API key secrets, Edge Functions, Production branches, Organization members);
  * **expiry**: a preset or a date up to a year;
  * **immutable**: access cannot be edited; replace the token instead.

  A refusal is a `403` listing `missing_permissions`. Tokens work on v1, v2, the CLI and the MCP server.
* **Legacy tokens** carry all of the user's rights in every organization, including ones joined later; they remain valid with no announced end, and `supabase login` in a browser still creates them.
* No token-management endpoints exist in the API; tokens are created in the dashboard, which requires an MFA session when the account has MFA ([Org MFA](https://supabase.com/docs/guides/platform/mfa/org-mfa-enforcement)).
* Supabase is a GitHub secret-scanning partner for personal, scoped, OAuth and secret keys ([GitHub patterns](https://docs.github.com/en/code-security/reference/secret-security/supported-secret-scanning-patterns)); what Supabase does on a report is unverified.

### 6.2 OAuth Apps

* **Owners and Administrators publish OAuth apps** from an organization's settings; a user authorizes an app for one organization chosen on the consent screen ([Build an integration](https://supabase.com/docs/guides/integrations/build-a-supabase-integration), [OAuth flow](https://supabase.com/docs/guides/integrations/build-a-supabase-oauth-integration)).
* **Endpoints** (beta) [spec-v1]: `GET /v1/oauth/authorize` (with `organization_slug` and `project_ref` to preselect, and `resource` for MCP clients), `POST /v1/oauth/token` (authorization code, refresh, or JWT bearer grants; the response includes `project_refs`, `null` meaning all projects) and `POST /v1/oauth/revoke`. PKCE is recommended, not required. Access tokens last a day and refresh tokens rotate ([Database token access](https://supabase.com/docs/guides/integrations/build-a-supabase-oauth-integration/database-token-access-for-trusted-partners)).
* **Scopes** are 13 areas, each `:read` or `:write`: `analytics`, `analytics_config`, `auth`, `database`, `database_token_access`, `domains`, `edge_functions`, `environment`, `organizations`, `projects`, `rest`, `secrets`, `storage`; each operation names its scope in `x-oauth-scope` ([OAuth scopes](https://supabase.com/docs/guides/integrations/build-a-supabase-oauth-integration/oauth-scopes), [spec-v1]).
* **Scoped access** (public alpha since 2026-12-08, [changelog](https://supabase.com/changelog/scoped-access-oauth-apps-public-alpha)): before it, a grant covered the whole organization including future projects. An app may now act with the connecting member's role, so a Developer cannot grant `projects:write`, and may let the user pick up to ten projects; both settings are irreversible once on.
* **Enterprise-managed authorization** (beta, Team and Enterprise): an identity provider's ID-JAG assertion is exchanged without a consent screen for clients an Owner pre-authorized ([Enterprise MCP authorization](https://supabase.com/docs/guides/platform/sso/enterprise-mcp-authorization)).
* **Database token access** (private alpha, trusted partners): the OAuth token is used as the Postgres password for a per-app role ([Database token access](https://supabase.com/docs/guides/integrations/build-a-supabase-oauth-integration/database-token-access-for-trusted-partners)).
* If the authorizing member leaves, the grant remains but loses access to the organization; Vercel removes the integration after 30 days.

## 7. The Data Plane

### 7.1 API Keys

* **Keys choose a Postgres role** for requests to `<ref>.supabase.co` ([API keys](https://supabase.com/docs/guides/api/api-keys)):

  | Key | Role | Use |
  | :--- | :--- | :--- |
  | publishable `sb_publishable_...` | `anon`, or `authenticated` with a user JWT | browsers and apps; safe to expose |
  | secret `sb_secret_...` | `service_role`, which bypasses RLS | servers; refused from browsers by user agent |
  | legacy `anon`, `service_role` | the same roles | ten-year HS256 JWTs; to be retired |

* The key travels in the `apikey` header and the user's JWT in `Authorization`. New keys are opaque; the gateway exchanges them for a short-lived JWT ([JWTs](https://supabase.com/docs/guides/auth/jwts)).
* **Many secret keys**, one per backend component, each deletable at once; revealing one is recorded in the audit log ([discussion](https://github.com/orgs/supabase/discussions/29260)).
* **API** [spec-v1]: `/v1/projects/{ref}/api-keys` (create with `type` and `name`, `?reveal=` to read secrets, `DELETE` with `was_compromised`), and `/api-keys/legacy` to switch the legacy keys off. Projects created since 2025-11-01 have no legacy keys; their retirement date is stated two ways (discrepancy, §10).

### 7.2 JWT Signing Keys and Third-Party Auth

* **Asymmetric signing keys** by default since 2025-10-01: ES256 recommended, RS256 supported, HS256 discouraged ([Signing keys](https://supabase.com/docs/guides/auth/signing-keys), [blog](https://supabase.com/blog/jwt-signing-keys)). Public keys are published at `https://<ref>.supabase.co/auth/v1/.well-known/jwks.json`.
* **Rotation** moves a key through `standby`, `in_use`, `previously_used` and `revoked`; private keys cannot be extracted. Managed at `/v1/projects/{ref}/config/auth/signing-keys` [spec-v1].
* **Third-party auth**: JWTs from Clerk, Firebase Auth, Auth0, Cognito, WorkOS or any OIDC issuer are accepted as user tokens, so the data plane trusts another identity provider directly ([Third-party auth](https://supabase.com/docs/guides/auth/third-party/overview)); managed at `/v1/projects/{ref}/config/auth/third-party-auth` [spec-v1].

### 7.3 Row Level Security

* **Postgres decides** ([RLS](https://supabase.com/docs/guides/database/postgres/row-level-security)): tables in exposed schemas enable RLS; policies per operation use `auth.uid()` and `auth.jwt()` (with `app_metadata`, never the user-editable `user_metadata`); grants are checked before policies; restrictive policies on the `aal` claim can require MFA.
* **The same model covers the other services**: Storage through policies on `storage.objects` ([Storage access](https://supabase.com/docs/guides/storage/security/access-control)), Realtime broadcast and presence through policies on `realtime.messages` ([Realtime authorization](https://supabase.com/docs/guides/realtime/authorization)), Edge Functions by verifying the JWT (`verify_jwt`, on by default) ([Functions auth](https://supabase.com/docs/guides/functions/auth)).
* The consequence: a mistake in one policy exposes data through every API generated from the schema; Supabase's advisors flag tables without RLS.

### 7.4 Network Controls

* **Network restrictions**: CIDR allowlists for Postgres and the pooler only, not the HTTP APIs ([Network restrictions](https://supabase.com/docs/guides/platform/network-restrictions)); `/v1/projects/{ref}/network-restrictions`, partly alpha [spec-v1].
* **SSL enforcement** for database connections, off by default ([SSL enforcement](https://supabase.com/docs/guides/platform/ssl-enforcement)); a dedicated **IPv4 address** add-on ([IPv4](https://supabase.com/docs/guides/platform/ipv4-address)); temporary database roles for the CLI and just-in-time access (beta) [spec-v1].

## 8. Organization Security

* **SAML SSO** for the dashboard (Team and Enterprise): automatic joining by email domain with a default role; no documented group mapping or SCIM ([SSO](https://supabase.com/docs/guides/platform/sso)).
* **MFA enforcement** per organization (Pro and above), switched by an Owner: members without MFA lose access but stay members; personal access tokens are unaffected ([Org MFA](https://supabase.com/docs/guides/platform/mfa/org-mfa-enforcement)).
* **Platform audit logs** (Team and Enterprise): dashboard and Management API actions with actor, token type, action and target; retention by plan; audit log drains; no query API ([Platform audit logs](https://supabase.com/docs/guides/security/platform-audit-logs)). Separate **Auth audit logs** record end-user sign-ins per project ([Auth audit logs](https://supabase.com/docs/guides/auth/audit-logs)).

## 9. The Public APIs

### 9.1 Versions

* **One host, two styles.** `https://api.supabase.com/v1` is the main API; `/v2` is a second spec that mostly adds new areas (platform webhooks, warehouse, compute, environments, log drains, members) and redoes a few v1 resources, which remain undeprecated [spec-v1, spec-v2]. The reference documentation mixes both; no versioning policy is written ([API reference](https://supabase.com/docs/reference/api/introduction)).
* **Stability per endpoint**: 40 v1 operations are marked experimental, with "Beta" or "Alpha" badges, among them the SQL endpoint and network restrictions; plan gates are badges too [spec-v1].
* **Deprecation** by `deprecated: true` on operations and fields and by changelog notices; no `Sunset` headers. The `logs.all` endpoint was announced on 2026-07-23 and returns `410` since 2026-09-23 ([changelog](https://supabase.com/changelog/48235-migration-of-supabase-management-api-logs-all-analytics-endpoint-to-logs-endpoint)).

### 9.2 Paths and IDs

* **Projects are top-level**, not under organizations: `/v1/projects/{ref}/...` holds 151 of 174 v1 operations [spec-v1]; the organization appears only at creation (`organization_slug` in the body) and under `/v1/organizations/{slug}/...`. Because `ref` is globally unique, a project needs no parent in its path.
* **Branches** are both projects (`/v1/projects/{branch_ref}/...`) and their own namespace (`/v1/branches/{branch_id_or_ref}`, where the UUID form is deprecated) [spec-v1].
* **IDs** are opaque, unprefixed strings: project `ref`, organization `slug`, branch UUIDs; functions, secrets and migrations by name or version [spec-v1]. Only credentials carry prefixes (`sbp_`, `sb_publishable_`, `sb_secret_`).
* **Example paths** [spec-v1]: `POST /v1/projects/{ref}/database/query`, `POST /v1/projects/{ref}/functions/deploy?slug=`, `POST /v1/projects/{ref}/secrets` (a bulk array), `PATCH /v1/projects/{ref}/config/auth`, `POST /v1/projects/{ref}/network-restrictions/apply`.

### 9.3 Responses and Errors

* **v1 has no envelope**: a resource or a bare array; errors are `{"message": "..."}` with the HTTP status [spec-v1], [probe]. A `402` carries `{message, error: {code: "entitlement_required", feature}}` when a plan lacks a feature.
* **v2 is JSON:API-like**: `{data: {id, type, attributes}}`, lists with `links`, request bodies wrapped the same way; errors are `{error: {code, message, description, issues}}` with 57 string codes (`validation_failed`, `project_not_found`, `rate_limit_exceeded`, ...), and `202` for asynchronous work [spec-v2], [probe].

### 9.4 Lists and Writes

* **Pagination differs by version**: most v1 lists are unpaginated arrays; a few use offset and limit or a cursor [spec-v1]. v2 uses `page[size]` (up to 100), `page[after]` and `page[before]` with ready-made `links`, `sort=-field`, and filters `filter[field]=op(value)` with `eq`, `in`, `lt`, `and`, `or` and others [spec-v2].
* **Configuration as documents**: each service's settings are one object read and patched as a whole (`/config/auth` has 236 fields); `GET /v2/projects/{ref}/config` returns all of them at once [spec-v1, spec-v2]. Field casing mixes snake_case and camelCase.
* **Writes**: PATCH for partial updates, PUT for some replacements, actions as sub-resources (`/pause`, `/restore`, `/apply`). An `Idempotency-Key` header exists only on migrations [spec-v1].
* **SQL over HTTP**: `POST /v1/projects/{ref}/database/query` runs any statement (read-only with `read_only` or the `/read-only` variant); TypeScript types and the PostgREST OpenAPI document are generated from the schema [spec-v1].

### 9.5 Rate Limits

* **120 requests a minute** per caller, per project or organization, per endpoint; callers are OAuth apps first, then users (all of a user's tokens share one limit), then IP addresses ([API reference](https://supabase.com/docs/reference/api/introduction)). Some endpoints are stricter (logs and usage 30 a minute; custom-domain actions 10).
* Headers: `X-RateLimit-Limit`, `X-RateLimit-Remaining`, `X-RateLimit-Reset`; `429` when exceeded. Requests to a project's own APIs are not counted.

### 9.6 Data-Plane APIs

* **Every project serves its own APIs** under `https://<ref>.supabase.co` behind one gateway: `/rest/v1` (PostgREST, generated from the schema), `/graphql/v1` (pg_graphql), `/auth/v1`, `/storage/v1` (plus an S3-compatible endpoint at `<ref>.storage.supabase.co`), `/realtime/v1` and `/functions/v1` ([API](https://supabase.com/docs/guides/api), [supabase-js](https://github.com/supabase/supabase-js/blob/master/packages/core/supabase-js/src/SupabaseClient.ts), [S3](https://supabase.com/docs/guides/storage/s3/authentication)).
* Each follows its upstream project's conventions (PostgREST headers and errors, Auth's dated `X-Supabase-Api-Version` header); the `/v1` segments are prefixes, not a shared contract. The gateway is Envoy ([Architecture](https://supabase.com/docs/guides/getting-started/architecture)).

### 9.7 Spec, SDKs, CLI and MCP

* **The CLI is generated from the specs**: rewritten in TypeScript (the Go CLI was removed on 2026-09-14), with a client generated from both v1 and v2 and a scheduled job that checks for drift ([ADR 0031](https://github.com/supabase/cli/blob/develop/docs/adr/0031-go-cli-removal.md), [ADR 0005](https://github.com/supabase/cli/blob/develop/docs/adr/0005-openapi-driven-code-generation.md)).
* **The Terraform provider** wraps the frozen Go client generated by the old CLI and covers projects, branches, keys, functions, secrets and settings as JSON documents ([terraform-provider-supabase](https://github.com/supabase/terraform-provider-supabase)).
* **supabase-js** is a data-plane SDK; a community package wraps the Management API ([supabase-management-js](https://github.com/supabase-community/supabase-management-js)).
* **The MCP server** at `https://mcp.supabase.com/mcp` (OAuth with dynamic client registration, or a token) offers tool groups for databases, logs, functions, branches, projects and docs; `read_only=true` runs SQL as a read-only user and `project_ref=` confines it to one project ([Supabase MCP](https://supabase.com/mcp)).

### 9.8 Webhooks and Logs

* **Platform webhooks** (v2): endpoints per project or organization, 22 event types named `v1.<resource>.<action>` (`v1.project.paused`, `v1.organization.member.role.updated`, ...), signed per Standard Webhooks, with deliveries listed and retried [spec-v2]. No guide documents them yet.
* **Database webhooks** are triggers that call `pg_net` from inside Postgres ([Database webhooks](https://supabase.com/docs/guides/database/webhooks)).
* **Logs** are queried with SQL at `/v1/projects/{ref}/analytics/endpoints/logs` over at most a day, plus a Prometheus metrics endpoint [spec-v1]; **log drains** (Pro and above) send to HTTP, OTLP, Datadog, S3 and others, managed through v2 ([Log drains](https://supabase.com/docs/guides/telemetry/log-drains)).

## 10. Inconsistencies and Open Questions

* **Two API styles.** v1 and v2 differ in envelopes, errors, pagination and filtering, and some resources (members, projects of an organization, branch creation) exist in both without either being deprecated.
* **Casing and methods.** snake_case and camelCase fields in one API; some reads are `POST` (`network-bans/retrieve`); one resource has both `PUT` and `PATCH`.
* **Plan gates.** The v2 invitation schema says Read-only and No-access need Enterprise; the role-update schema and the access-control page say Team or Enterprise.
* **Dates**:
  * paused free projects are restorable for 90 days (2024 changelog) or a year (upgrading guide);
  * legacy API keys retire "early 2027" (API keys page) or "late 2026" (older blog and discussion);
  * branching is called both alpha and beta in its dashboard guide.
* **Unverified**:
  * who may delete an organization, which only the experimental v0 API offers;
  * the meaning of the `platform` plan;
  * the v2 `environments` endpoints, found in the spec only;
  * what happens after a secret-scanning report;
  * the purpose of `secret_jwt_template` on secret keys;
  * how scoped tokens' expiry presets are defined.

## 11. Compared with Cloudflare and Vercel, and Notes for Cared

| | Cloudflare | Vercel | Supabase |
| :--- | :--- | :--- | :--- |
| Tenant | account | team | organization |
| Above the tenant | Organization (beta) | Organization (private beta) | none |
| Under the tenant | each product's own resource | project (deployments) | project (a database instance and its services) |
| Control-plane grants | policies: permission groups × scopes | fixed roles, project roles, add-on permissions | fixed roles, organization-wide or per project |
| Data-plane grants | the same policies, bindings | deployment protection | Postgres roles and Row Level Security |
| Tokens | user- or account-owned, with policies | user-owned, scope only | user-owned, resources × read or read-write permissions |
| Tenant in the URL | path | query parameter | none: projects are top-level by globally unique `ref` |
| Versioning | one version | per operation | v1 and v2 side by side, stability per endpoint |
| Envelope | `{success, errors, result}` | none | none in v1, JSON:API-like in v2 |
| Rate limits | one budget per principal | named limits per endpoint | 120 a minute per endpoint and scope |
| Generated clients | SDKs, Terraform, CLI | SDK | CLI (and Terraform through an old client) |

Observations to weigh when cared's design is decided; none is a decision:

* **Supabase is a third answer to the container question.** Its project is a database instance with services, closer to a product resource in cared's model (a database) than to a universal container; branching shows that environments can simply be more instances linked to a parent.
* **Separating the control plane from the data plane** is clearest here: platform roles never reach row-level data, and the data plane trusts JWTs, including those of external identity providers. Cared's own data products may need the same split between who manages a resource and who uses it.
* **Things worth borrowing**:
  * scoped tokens as resources × named permissions with read or read-write, capped by the owner's live role and reporting `missing_permissions`;
  * the role assigned per project with a No-access base;
  * many named, individually revocable secret keys with audited reveals;
  * asymmetric signing keys with explicit rotation states and JWKS;
  * webhooks signed per Standard Webhooks;
  * a CLI generated from the spec with drift checks.
* **Things to avoid**: two API styles at once; projects outside the tenant's path, which makes the tenant implicit; configuration as huge flat objects; field casing that varies by endpoint; legacy tokens that silently gain access to organizations joined later.
