# Cloudflare's Account, Authorization and API Model

> English | [简体中文](cloudflare.zh-CN.md)

> A reference for cared's design: how Cloudflare models accounts, members, permissions, credentials and its public API, as researched on 2026-12-09. Cared follows Cloudflare's account model (architecture §3.1), so this document records what Cloudflare does and where it is inconsistent; what cared takes from it is decided in [architecture.md](../architecture.md), not here. [vercel.md](vercel.md) and [supabase.md](supabase.md) cover Vercel and Supabase the same way and compare them with Cloudflare.

---

## 1. Sources and Conventions

* **The OpenAPI spec** at [cloudflare/api-schemas](https://github.com/cloudflare/api-schemas) (`openapi.json`, main branch as of 2026-12-09), cited below as **[spec]**. Counts marked [spec] were taken from that file.
* **Documentation** on [developers.cloudflare.com](https://developers.cloudflare.com), the [changelog](https://developers.cloudflare.com/changelog/) and [blog.cloudflare.com](https://blog.cloudflare.com).
* API paths are relative to `https://api.cloudflare.com/client/v4`.
* **Unverified** marks a statement no primary source confirms; **discrepancy** marks two official sources that disagree. Both are collected in §8.

## 2. Identities

### 2.1 User and Account

* **A user is a login identity**: an email address with a password, 2FA and personal preferences (`GET`/`PATCH /user`). The user carries no resources of its own; it reaches resources only through account memberships. Fields include `id`, `email`, names, `two_factor_authentication_enabled`, `two_factor_authentication_locked` (2FA required by one of the user's accounts) and `suspended` [spec].
* **An account is the tenant**: it owns zones and every account-level product, members, the billing profile, subscriptions, API tokens owned by the account and the audit log ([Accounts and zones](https://developers.cloudflare.com/fundamentals/setup/accounts-and-zones/)). The account object [spec]:

  | Field | Notes |
  | :--- | :--- |
  | `id` | 32 hex characters |
  | `name` | at most 65 UTF-8 bytes |
  | `type` | `standard` or `enterprise`, read-only |
  | `created_on` | read-only |
  | `settings` | `enforce_twofactor`, `abuse_contact_email` |
  | `managed_by` | the parent and root Organization, if any (§3) |

* **A user may belong to many accounts**, one membership each; after login the dashboard lists them all. `GET /accounts` lists the accounts the caller can reach.

### 2.2 Account Lifecycle

* **Creation.** Signing up creates the user and its first account, named after the email ([Create account](https://developers.cloudflare.com/fundamentals/account/create-account/)). A user may create up to five more accounts, Free only, if the user is at least seven days old and a Super Administrator of an existing account. Through the API this is `POST /accounts` with a user-owned token; account-owned tokens cannot create accounts. The body takes `name` and either `standalone: true` (a self-serve account) or `unit: {id}` (an account inside an Organization or tenant); `type` is deprecated, and Free account creation can require an `Idempotency-Key` header [spec].
* **Deletion.** `DELETE /accounts/{account_id}` is for tenant administrators only [spec]. A self-serve user cannot delete an account directly: deleting the user deletes the accounts where the user is the last member or the primary owner, after subscriptions are cancelled and domains removed ([Delete account](https://developers.cloudflare.com/fundamentals/user-profiles/delete-account/)).

### 2.3 Memberships and Invitations

* **The account side** is `/accounts/{account_id}/members` (list, create, get, replace, delete) [spec]. A member has `id`, `email`, `status`, `user {id, email, names, 2FA}` and its grants, expressed in one of two shapes:
  * **legacy roles**: `roles: [role_id]`, each role carrying a coarse `permissions` map of `{read, write}` per area (`dns`, `billing`, `zones`, ...);
  * **policies**: `policies: [{access, permission_groups, resource_groups}]` (§5.3).

  `POST` accepts either shape, plus `status`: the default `pending` sends an invitation, `accepted` adds the member directly.
* **The user side** is `/memberships` [spec]: list the user's memberships (`status` is `accepted`, `pending` or `rejected`), accept or reject an invitation with `PUT /memberships/{id}`, and leave with `DELETE`. `/user/invites` shows invitations with `expires_on`, `status` (`pending`, `accepted`, `rejected`, `expired`) and the account under its old name, `organization_id`.
* **Who invites.** A Super Administrator with a verified email; each invitation carries at least one policy, and the invitee appears as Pending until accepting ([Manage members](https://developers.cloudflare.com/fundamentals/manage-members/manage/)). Enterprise accounts can skip the email confirmation.
* **Super Administrator.** Only the Super Administrator role manages members and the billing profile, and Super Administrators may revoke each other. Cloudflare recommends having more than one; no document states that the last one cannot be removed (unverified), and SCIM troubleshooting describes recovering from removing them all ([Roles](https://developers.cloudflare.com/fundamentals/manage-members/roles/), [SCIM troubleshooting](https://developers.cloudflare.com/fundamentals/account/account-security/scim-setup/troubleshooting/)).

### 2.4 User Groups

* Groups of members inside one account that hold policies; a member's effective permissions are the union of its own policies and those of all its groups ([User groups](https://developers.cloudflare.com/fundamentals/manage-members/user-groups/); GA on 2025-06-23).
* `/accounts/{account_id}/iam/user_groups` and `.../user_groups/{id}/members` [spec]. Groups can be synced from an identity provider over SCIM; synced groups cannot then be edited in Cloudflare.

## 3. Above the Account: Organizations and Tenants

* **Organizations** (public beta from 2026-04-06; no GA announcement found) group accounts: a member invited to an Organization reaches every child account ([Organizations](https://developers.cloudflare.com/fundamentals/organizations/)).
  * Creating one needs a Super Administrator of an Enterprise account; accounts of any plan can then be assigned by their own Super Administrator, one Organization per account.
  * Two types, fixed at creation: **Enterprise** (flat, accounts grouped by tags) and **MSSP/Distributor** (created by Cloudflare, up to five levels of sub-organizations).
  * The only role so far is **Organization Super Administrator**, which is implicitly Super Administrator of every child account without a membership there; read-only, billing and audit roles are planned ([For enterprise](https://developers.cloudflare.com/fundamentals/organizations/for-enterprise/)).
  * Limitations: most Organization operations need the Global API Key, because user tokens cannot hold Organization permissions; removing an account goes through support ([Limitations](https://developers.cloudflare.com/fundamentals/organizations/limitations/)).
  * API [spec]: `/organizations` (filters such as `containing.account`, `parent.id`; `page_token`/`page_size` paging), `/organizations/{id}/accounts`, `/profile`, `/members` (with `members:batchCreate`), `/invites/{code}`, `/logs/audit`, and `POST /accounts/{account_id}/move`. The style differs from the rest of the API: `create_time` instead of `created_on`, Google-AIP-like custom methods (`:batchCreate`) and invitation verbs `accept`/`reject` instead of `accepted`/`rejected`.
* **Tenants** are the older partner and reseller program: a tenant is a special account that holds customer accounts, and its administrators are the default Super Administrators of everything in it ([Tenant structure](https://developers.cloudflare.com/tenant/structure/)). Partners create customer accounts with `POST /accounts` and `unit.id`. The spec now describes `/tenants/...` and `/user/tenants` responses as legacy shapes and points to `/organizations` [spec]: Organizations are the same hierarchy with a new face.

## 4. Below the Account: Zones and Products

* **Two levels of resources.** Account-level products live under `/accounts/{account_id}/...`: Workers scripts, Pages, R2, D1, KV, Queues, Vectorize, Hyperdrive, IAM, billing. Zone-level configuration lives under `/zones/{zone_id}/...`: DNS records, firewall rules, custom hostnames, Worker *routes* (while Worker *scripts* are account-level) ([Accounts and zones](https://developers.cloudflare.com/fundamentals/setup/accounts-and-zones/)).
* **Polymorphic owners.** Some resources may belong to either level and use `/{account_or_zone}/{account_or_zone_id}/...`, such as rulesets and Access applications (78 paths [spec]).
* **Zones belong to one account for life.** `POST /zones` needs `account.id`; `PATCH /zones/{id}` cannot change it [spec]. Moving a domain means adding it to the new account and switching nameservers; the old zone is purged after 14 days and its records, certificates and settings do not move ([Move a domain](https://developers.cloudflare.com/fundamentals/manage-domains/move-domain/)). Only Organizations can move whole accounts.
* **No container between account and product.** Each product names its resources after itself: a zone, a Worker script, an R2 bucket, a D1 database, a KV namespace, a Pages project.

## 5. Authorization

### 5.1 Concepts

Cloudflare's model has four layers, the same for members, user groups and tokens ([Policies](https://developers.cloudflare.com/fundamentals/manage-members/policies/), [Scope](https://developers.cloudflare.com/fundamentals/manage-members/scope/)):

| Layer | What it is | Example |
| :--- | :--- | :--- |
| Permission | One action on one resource type; seen only in the spec's `x-cfPermissionsRequired` | `#dns_records:edit`, `com.cloudflare.edge.r2.bucket.read` |
| Permission group | A named set of permissions for one product, read or write | `Workers Scripts Write`, `DNS Read` |
| Resource group (scope) | The resources a grant applies to | an account, some zones, a domain group, one resource |
| Policy | A principal + permission groups + resource groups + `allow`/`deny` | a member's grant |

A role, as the dashboard shows it, is a permission group for members. Every API operation in the spec names the token permission groups that grant it (`x-api-token-group`), and about 760 also name the underlying permissions [spec]: one permission catalog backs the dashboard, member roles and tokens. Grants are additive and the system fails closed ([Permissions best practices](https://blog.cloudflare.com/permissions-best-practices/)).

### 5.2 Roles

Roles are listed at `GET /accounts/{account_id}/roles` [spec] and on the [Roles](https://developers.cloudflare.com/fundamentals/manage-members/roles/) page, in three classes that must match the scope they are used with:

* **Account-scoped roles** (about 90): Super Administrator - All Privileges; Administrator (everything except members and billing); Administrator Read Only; Minimal Account Access; API Token Provisioning; and product roles such as Billing, Analytics, Audit Logs Viewer, DNS, Firewall, Cloudflare R2 Admin/Read, Workers Platform Admin/Read-only, Hyperdrive, Vectorize, Secrets Store.
* **Domain-scoped roles**: Domain Administrator, Domain Administrator Read Only, Domain DNS, Bot Management, Cache Domain Purge and others, applied to specific zones or a domain group.
* **Resource-scoped roles**: for single Access applications, identity providers, policies and service tokens, Gateway lists and policies, Tunnels. The Roles page calls them beta; the blog says they became GA in April 2026 (discrepancy).
* **Granular Developer Platform roles** ([Workers authorization](https://developers.cloudflare.com/workers/authorization/), [blog, 2026-09-15](https://blog.cloudflare.com/workers-granular-authorization/)): four levels, Metadata Read-Only < Content Read-Only < Editor < Admin, at three scopes: the whole platform, one product, or one resource (one Worker). Editor may deploy but not create or delete; deploying a Worker with bindings needs only Editor on the Worker. D1, R2 and KV are to follow. The older permission groups such as Workers Scripts Write keep working.

### 5.3 Policies of Members

* A member policy is `{id, access: allow|deny, permission_groups: [{id}], resource_groups: [{id}]}` [spec]. Each policy has exactly one scope; a member holds any number of policies and its permissions are their union, including those of its user groups.
* **Permission groups** for members are listed at `/accounts/{account_id}/iam/permission_groups`, each `{id, name, meta {label, scopes, category, ...}}` [spec].
* **Resource groups** are created at `/accounts/{account_id}/iam/resource_groups` as `{name, scope: {key, objects: [{key}]}}` [spec], with keys such as `com.cloudflare.api.account.<account_id>` and `com.cloudflare.api.account.zone.<zone_id>`, or `*` for the whole account. Domain groups are created in the dashboard by a Super Administrator.
* What `deny` does for members is not documented (unverified); for tokens it is (§6.1).

## 6. Credentials

### 6.1 API Tokens

| | User-owned | Account-owned |
| :--- | :--- | :--- |
| Endpoints | `/user/tokens`, `/user/tokens/verify` | `/accounts/{account_id}/tokens`, `.../tokens/verify` |
| Who creates | any user, for a subset of the user's own access | a Super Administrator or the API Token Provisioning role, for a subset of the creator's access |
| Lifetime | ends with the user's access | a service principal: survives the creator leaving |
| Limit | 50 per user | 500 per account |
| Visibility | the user | Super Administrators see all; others see the tokens they created |

Sources: [Account-owned tokens](https://developers.cloudflare.com/fundamentals/api/get-started/account-owned-tokens/), [Limits](https://developers.cloudflare.com/fundamentals/api/reference/limits/).

* **Fields** [spec]: `name`, `policies`, `condition.request_ip {in, not_in}` (CIDRs), `not_before`, `expires_on`, `status` (`active`, `disabled`, `expired`), and read-only `issued_on`, `modified_on`, `last_used_on`, `token_prefix`, `token_suffix` (last four characters), and for account tokens `creator_email_at_creation` and `provisioner_type`/`provisioner_id` (set when an OAuth client provisioned the token).
* **Token policies** use different field names from member policies: `{effect: allow|deny, permission_groups, resources}`, where `resources` is a map of resource keys rather than resource groups, for example `{"com.cloudflare.api.account.<id>": {"com.cloudflare.api.account.zone.*": "*"}}` for all zones of one account. Evaluation order is explicit deny, then explicit allow, then deny everything else ([Create via API](https://developers.cloudflare.com/fundamentals/api/how-to/create-via-api/)).
* **Permission groups for tokens** are a separate catalog: `/user/tokens/permission_groups` and `/accounts/{account_id}/tokens/permission_groups`, each `{id, name, category, is_selectable, scopes}` [spec]. `scopes` is one of `com.cloudflare.api.user`, `com.cloudflare.api.account`, `com.cloudflare.api.account.zone` and `com.cloudflare.edge.r2.bucket`; `is_selectable` tells whether the caller may grant the group. Names are `<Product> Read` and `<Product> Write`, though the dashboard says Edit ([Permissions](https://developers.cloudflare.com/fundamentals/api/reference/permissions/)). Platform-level scope is for members only; tokens pick product-level groups.
* **The secret** is shown once, on creation and on roll (`PUT .../tokens/{id}/value`, which keeps the permissions and replaces the secret) ([Roll a token](https://developers.cloudflare.com/fundamentals/api/how-to/roll-token/)).
* **Creating tokens with tokens** needs the "API Tokens Write" permission, offered only through the "Create Additional Tokens" template, which Cloudflare advises combining with nothing else. Dashboard templates and prefilled template URLs cover common grants ([Templates](https://developers.cloudflare.com/fundamentals/api/reference/template/)).
* **Formats** ([Token formats](https://developers.cloudflare.com/fundamentals/api/get-started/token-formats/), 2026): a prefix, 40 characters and a checksum. `cfut_` user token, `cfat_` account token, `cfk_` Global API Key, `cfoat_` Wrangler OAuth access token, and `cfast_` for Access service token secrets. The prefixes let secret scanners (GitHub Secret Scanning among them) find leaks; leaked tokens are revoked automatically and marked Exposed. Old unprefixed tokens keep working.

### 6.2 Legacy Keys

* **Global API Key** (`X-Auth-Email` + `X-Auth-Key`): one per user, with all of the user's permissions and no expiry or IP restriction; kept but not recommended ([API keys](https://developers.cloudflare.com/fundamentals/api/get-started/keys/)). Organizations still depend on it (§3).
* **Origin CA key** (`X-Auth-User-Service-Key`, prefix `v1.0-`): deprecated on 2026-03-19 with end of life on 2026-09-30, replaced by a token with SSL and Certificates Edit ([Deprecations](https://developers.cloudflare.com/fundamentals/api/reference/deprecations/)). The spec still lists the header.
* **Turning off API access.** Enterprise Super Administrators can block API access for the whole account or per member ([Control API access](https://developers.cloudflare.com/fundamentals/api/how-to/control-api-access/)); memberships show `api_access_enabled`.

### 6.3 OAuth

* **Third-party OAuth clients** became self-service on all plans on 2026-06-03, built on Ory Hydra ([OAuth](https://developers.cloudflare.com/fundamentals/oauth/), [blog](https://blog.cloudflare.com/oauth-for-all/)). Clients are managed at `/accounts/{account_id}/oauth_clients` (with `rotate_secret`) [spec].
* **Flows.** Authorization code only, with a client secret or PKCE (S256); Cloudflare's own clients (Wrangler, the cf CLI) may use others. Endpoints are under `https://dash.cloudflare.com/oauth2/` with OpenID discovery.
* **Visibility.** A new client is private: only members of the owning account can authorize it. Making it public is permanent and needs a verified client URL (DNS TXT record), name, logo and scopes.
* **Scopes** are dot-delimited and follow the token permission names (`account.read`, `workers-platform.write`); `GET /oauth/scopes` lists them [spec]. Optional scopes, which the user may decline, are GA since 2026-08-20. On consent the user picks which accounts the application may reach. Wrangler's own login still uses older colon-delimited scopes (`workers_scripts:write`, `d1:write`, ...).
* **Account control.** Users revoke applications in their profile; administrators can block grants to public applications. Tokens provisioned through OAuth are marked with `provisioner_type`.

### 6.4 Bindings

Code running on Cloudflare holds no credentials: a Worker binding is a permission and an API in one, checked when the Worker is deployed rather than on each call ([Bindings](https://developers.cloudflare.com/workers/runtime-apis/bindings/)). Deploying a Worker bound to KV, R2 or D1 needs only Editor on the Worker.

## 7. Account Security

* **Dashboard SSO** is free on all plans and enforced per email domain, for every user of that domain across accounts; domain ownership is proven with a DNS TXT record, and the identity provider is configured in Zero Trust. API: `/accounts/{account_id}/sso_connectors` ([Dashboard SSO](https://developers.cloudflare.com/fundamentals/manage-members/dashboard-sso/)).
* **2FA.** Users may use WebAuthn, TOTP or email codes; a Super Administrator can require 2FA of all members (`settings.enforce_twofactor`), and invitees must turn it on before accepting ([2FA](https://developers.cloudflare.com/fundamentals/user-profiles/2fa/)).
* **Audit logs** ([Audit logs](https://developers.cloudflare.com/fundamentals/account/account-security/audit-logs/)):
  * v2 (`/accounts/{account_id}/logs/audit`, `/organizations/{id}/logs/audit`) covers about 95% of products and both the dashboard and the API. Entries record the actor (`user`, `account` token, `cloudflare_admin`, `delegated_service`, `system`, with `token_id`), the interface (`dash`, `api`, `api_token`, `oauth`, ...), the action and its result, the resource and the raw request (`cf_ray_id`, method, status). Reads are logged too, though the dashboard hides them. `since` and `before` are required; paging is by cursor. Retention is 18 months, 90 days in the dashboard; Logpush dataset `audit_logs_v2`.
  * v1 (`/accounts/{account_id}/audit_logs`, `/user/audit_logs`) remains, with its retirement to be announced.
* **Billing** is an account matter: `/accounts/{account_id}/billing/profile`, `/subscriptions`, `/billing/usage` [spec].

## 8. The Public API

### 8.1 Versions

* One major version for about ten years: `https://api.cloudflare.com/client/v4`. Cloudflare says a v5 that strands clients is not an option and is designing a way to ship major versions without breaking older clients; nothing is published yet ([Forge, 2026-09-28](https://blog.cloudflare.com/forge-open-source-generation-pipeline/)).
* Products version resources inside v4 paths instead, such as `/accounts/{id}/vectorize/v2/indexes`.
* **Deprecations** are listed with a deprecation date, an end-of-life date and a replacement, about three to seven months apart in recent entries, with an RSS feed ([Deprecations](https://developers.cloudflare.com/fundamentals/api/reference/deprecations/)). Deprecated routes answer with a `Deprecation` header and a `Link: <...>; rel="successor-version"`; a `Sunset` header is not mentioned.

### 8.2 Paths and IDs

* The spec has 2,487 paths and about 4,000 operations: 1,669 paths under `/accounts`, 362 under `/zones`, 35 under `/user`, 12 under `/organizations` [spec].
* **IDs** are mostly 32 lowercase hex characters (the `identifier` schema). Some products use UUIDs (D1 databases), and some use the user's name as the key (R2 buckets, Worker scripts, Workflows).
* Examples [spec]:
  * `PUT /accounts/{account_id}/workers/scripts/{script_name}` (upload a Worker, create or replace by name)
  * `GET /accounts/{account_id}/r2/buckets/{bucket_name}`
  * `POST /accounts/{account_id}/d1/database/{database_id}/query` (an action as a sub-path)
  * `/accounts/{account_id}/storage/kv/namespaces/{namespace_id}/values/{key_name}`
  * `/zones/{zone_id}/dns_records/{dns_record_id}`
* **Naming varies by team**: snake_case (`dns_records`) and kebab-case (`ai-search`) segments, singular (`d1/database`) and plural collections, group prefixes for some products only (`storage/kv`). Cloudflare acknowledges this drift in the [cf CLI announcement](https://blog.cloudflare.com/cloudflare-cf-cli-launch/).

### 8.3 Responses and Errors

* **Every response has one envelope** [spec]:

  ```json
  {
    "success": false,
    "errors": [{ "code": 7003, "message": "No route for the URI", "documentation_url": "...", "source": { "pointer": "/name" } }],
    "messages": [],
    "result": null,
    "result_info": { "page": 1, "per_page": 20, "count": 20, "total_count": 120, "total_pages": 6 }
  }
  ```

* **HTTP status is coarse**: many operations declare only `200` and a catch-all `4XX`; the numeric `errors[].code` (1000 and above, by product) carries the detail. No catalog of error codes is published. `429` signals rate limiting.
* Lists are not uniform: R2 returns `result: {buckets: [...]}` instead of an array.

### 8.4 Lists

* **Two pagination styles** [spec]:
  * by page, in older resources (zones, D1): `page` and `per_page`, answered with `result_info {page, per_page, count, total_count, total_pages}`;
  * by cursor, in newer and larger ones (KV keys, R2 buckets, Durable Objects, Workflows, audit logs v2): `cursor` in, `result_info.cursor` out.
  * DNS records accept both, with `prev_cursor` to go back; Radar uses `limit`/`offset`; Organizations use `page_token`/`page_size`.
* **Sorting and filtering**: `order` (field) and `direction` (`asc`/`desc`); DNS records add field operators (`name.exact`, `name.contains`, `content.startswith`, ...), `comment.present`, free-text `search` and `match=all|any` to combine filters.
* **PATCH and PUT**: on DNS records PATCH updates fields and PUT replaces the record; PUT is also create-or-replace by name (Worker scripts, KV values). This is per product, not a written rule.

### 8.5 Rate Limits

([Limits](https://developers.cloudflare.com/fundamentals/api/reference/limits/), [GraphQL limits](https://developers.cloudflare.com/analytics/graphql-api/limits/))

* 1,200 requests per five minutes per user or account token, counted together across the dashboard, API keys and tokens; 200 requests per second per IP. Exceeding the limit blocks all calls for five minutes with `429`. Some endpoints (cache purge, rulesets, lists) have their own limits; Enterprise customers may ask for more.
* Headers follow the IETF RateLimit draft: `Ratelimit: "default";r=50;t=30`, `Ratelimit-Policy: "burst";q=100;w=60` and `retry-after` when limited. The SDKs back off on their own.

### 8.6 GraphQL Analytics

* One endpoint, `POST /graphql`, for analytics only ([GraphQL API](https://developers.cloudflare.com/analytics/graphql-api/)). Queries start at `viewer { zones(filter: {zoneTag}) | accounts(filter: {accountTag}) }` and pick datasets: `...Adaptive` for sampled rows, `...Groups` for aggregates.
* Its cost-based limit is about 300 queries per five minutes, where one request counts scopes × nodes; per-dataset limits on look-back, range and fields are queried from the `settings` node. Analytics are not for billing.

### 8.7 Spec, SDKs and CLI

* **Each product team owns its schemas**; a central team merges them into one spec, lints them in CI (Redocly) and generates from it ([SDK pipeline](https://blog.cloudflare.com/lessons-from-building-an-automated-sdk-pipeline/)). Component names carry a product prefix (`workers_`, `r2_`), and vendor extensions drive generation: `x-stainless-*`, `x-api-token-group`, `x-cfPermissionsRequired`, `x-auditable`, `x-forge-commands`.
* **SDKs** for Go, TypeScript and Python are generated by Stainless (cloudflare-go v7, cloudflare-typescript v7, cloudflare-python v5 in December 2026); SDK major versions move faster than the API's. The **Terraform provider** has been generated from the same spec since v5 ([blog](https://blog.cloudflare.com/automatically-generating-cloudflares-terraform-provider/)).
* **Forge** (2026-09-28, Apache-2.0) is Cloudflare's own generation pipeline, which previews CLI, SDK and documentation changes in CI before a schema change merges; more SDK languages, Terraform and MCP are planned.
* **The cf CLI** (open beta, 2026-09-28) is generated by Forge and covers over 3,000 operations against Wrangler's roughly 280, with JSON output and a natural-language command search. Wrangler will be maintained for 18 months after the beta ends ([cf CLI](https://developers.cloudflare.com/cf/)).
* **The dashboard uses the same API**, as Cloudflare said in 2016 ([blog](https://blog.cloudflare.com/cloudflares-json-powered-documentation-generator/)); today the shared rate limit and the `dash` interface in audit logs show it, though no recent statement repeats it.

## 9. Inconsistencies and Open Questions

* **Two policy shapes.** Members and user groups use `access` + `resource_groups`; tokens use `effect` + `resources` (a key map). Permission groups for members and for tokens are separate catalogs with different fields.
* **Two generations of member grants.** Legacy roles with a coarse read/write map and policies coexist in the same endpoints.
* **Naming.** Edit (dashboard) versus Write (API) for the same permission group; `condition.request_ip` in the spec versus `request.ip` in the documentation; "organization" as the old name of the account in invitations and `/user/organizations`, now reused for the layer above accounts.
* **Styles inside one API.** Envelope versus AIP-like Organization endpoints (`create_time`, `page_token`, `:batchCreate`); page, cursor, offset and page-token paging; snake_case and kebab-case paths.
* **Unverified or contradictory**:
  * what `deny` means in member policies;
  * whether at least one Super Administrator must remain;
  * whether resource-scoped roles are beta (Roles page) or GA (April 2026 blog);
  * whether Organizations have left beta, and their size limit (500 accounts and 5,000 zones in the April changelog, 20,000 and 200,000 on the current page);
  * whether self-serve users may call `POST /accounts` (documented, though the spec marks it unavailable on every plan);
  * resource keys for a single Worker or R2 bucket in token policies;
  * the full OAuth scope list (needs an authenticated call);
  * whether the Origin CA key header is gone since its end of life.

## 10. Notes for Cared

Observations to weigh when cared's account and API design is decided; none is a decision.

* **What maps directly**: user versus account, one membership per account, invitations with a pending state, account-owned tokens as service principals, resources named by product under the account, an audit log recording actor, interface and token, and IDs that are not names.
* **What Cloudflare is moving toward**: policies (permission group × scope) instead of fixed roles, user groups and SCIM, resource-level scope, prefixed and checksummed secrets, OAuth with optional scopes and per-account consent, cursor pagination, generation of SDKs, CLI and Terraform from one annotated spec.
* **What it is stuck with**: a single URL version, two policy shapes, two permission-group catalogs, a coarse HTTP status with private error codes, mixed paging and naming. Cared's AIP-style contracts in `libs/proto` (architecture §4.3) avoid most of these from the start.
* **The layer above accounts** came late to Cloudflare and still depends on the Global API Key; if cared ever needs one, designing the account so it can be nested later costs little now.
