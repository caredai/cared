-- name: CreateUser :exec
INSERT INTO users (id, email, name, password_hash, created_at)
VALUES ($1, $2, $3, $4, $5);

-- name: GetUserByID :one
SELECT id, email, name, password_hash, created_at
FROM users
WHERE id = $1;

-- name: GetUserByEmail :one
SELECT id, email, name, password_hash, created_at
FROM users
WHERE email = $1;

-- name: CreateSession :exec
INSERT INTO sessions (id, user_id, token_hash, expires_at, created_at)
VALUES ($1, $2, $3, $4, $5);

-- name: GetSessionByHash :one
SELECT id, user_id, token_hash, expires_at, created_at
FROM sessions
WHERE token_hash = $1;

-- name: DeleteSessionByHash :exec
DELETE FROM sessions
WHERE token_hash = $1;

-- name: CreateAccount :exec
INSERT INTO accounts (id, name, organization_id, plan, billing_mode, tags, enforce_two_factor, created_at)
VALUES ($1, $2, NULLIF($3::text, ''), $4, $5, $6, $7, $8);

-- name: GetAccount :one
SELECT id, name, COALESCE(organization_id, '')::text AS organization_id, plan, billing_mode, tags, enforce_two_factor, created_at
FROM accounts
WHERE id = $1;

-- name: ListAccounts :many
SELECT id, name, COALESCE(organization_id, '')::text AS organization_id, plan, billing_mode, tags, enforce_two_factor, created_at
FROM accounts
ORDER BY created_at ASC;

-- name: ListAccountsByOrganization :many
SELECT id, name, COALESCE(organization_id, '')::text AS organization_id, plan, billing_mode, tags, enforce_two_factor, created_at
FROM accounts
WHERE organization_id = $1
ORDER BY created_at ASC;

-- name: UpdateAccount :execrows
UPDATE accounts
SET name = $2,
    organization_id = NULLIF($3::text, ''),
    plan = $4,
    billing_mode = $5,
    tags = $6,
    enforce_two_factor = $7
WHERE id = $1;

-- name: DeleteAccount :execrows
DELETE FROM accounts
WHERE id = $1;

-- name: CreateAccountMember :exec
INSERT INTO account_members (id, account_id, user_id, email, name, role, status, created_at)
VALUES ($1, $2, $3, $4, $5, $6, $7, $8);

-- name: GetAccountMember :one
SELECT id, account_id, user_id, email, name, role, status, created_at
FROM account_members
WHERE account_id = $1 AND id = $2;

-- name: ListAccountMembers :many
SELECT id, account_id, user_id, email, name, role, status, created_at
FROM account_members
WHERE account_id = $1
ORDER BY created_at ASC;

-- name: UpdateAccountMember :execrows
UPDATE account_members
SET user_id = $3, name = $4, role = $5, status = $6
WHERE account_id = $1 AND id = $2;

-- name: DeleteAccountMember :execrows
DELETE FROM account_members
WHERE account_id = $1 AND id = $2;

-- name: BindPendingAccountMembers :exec
UPDATE account_members
SET user_id = $2, name = $3, status = 'active'
WHERE email = $1 AND user_id = '';

-- name: BindPendingOrganizationMembers :exec
UPDATE organization_members
SET user_id = $2, name = $3, status = 'active'
WHERE email = $1 AND user_id = '';

-- name: CreateOrganization :exec
INSERT INTO organizations (id, name, plan, enforce_two_factor, verified_domain, created_at)
VALUES ($1, $2, $3, $4, $5, $6);

-- name: GetOrganization :one
SELECT id, name, plan, enforce_two_factor, verified_domain, created_at
FROM organizations
WHERE id = $1;

-- name: ListOrganizations :many
SELECT id, name, plan, enforce_two_factor, verified_domain, created_at
FROM organizations
ORDER BY created_at ASC;

-- name: UpdateOrganization :execrows
UPDATE organizations
SET name = $2, plan = $3, enforce_two_factor = $4, verified_domain = $5
WHERE id = $1;

-- name: DeleteOrganization :execrows
DELETE FROM organizations
WHERE id = $1;

-- name: CreateOrganizationMember :exec
INSERT INTO organization_members (id, organization_id, user_id, email, name, role, status, created_at)
VALUES ($1, $2, $3, $4, $5, $6, $7, $8);

-- name: GetOrganizationMember :one
SELECT id, organization_id, user_id, email, name, role, status, created_at
FROM organization_members
WHERE organization_id = $1 AND id = $2;

-- name: ListOrganizationMembers :many
SELECT id, organization_id, user_id, email, name, role, status, created_at
FROM organization_members
WHERE organization_id = $1
ORDER BY created_at ASC;

-- name: UpdateOrganizationMember :execrows
UPDATE organization_members
SET user_id = $3, name = $4, role = $5, status = $6
WHERE organization_id = $1 AND id = $2;

-- name: DeleteOrganizationMember :execrows
DELETE FROM organization_members
WHERE organization_id = $1 AND id = $2;

-- name: CreateGroup :exec
INSERT INTO groups (id, scope, account_id, organization_id, name, description, member_emails, account_role, granted_account_ids, created_at)
VALUES ($1, $2, NULLIF($3::text, ''), NULLIF($4::text, ''), $5, $6, $7, $8, $9, $10);

-- name: GetGroup :one
SELECT id, scope, COALESCE(account_id, '')::text AS account_id, COALESCE(organization_id, '')::text AS organization_id, name, description, member_emails, account_role, granted_account_ids, created_at
FROM groups
WHERE id = $1;

-- name: ListAccountGroups :many
SELECT id, scope, COALESCE(account_id, '')::text AS account_id, COALESCE(organization_id, '')::text AS organization_id, name, description, member_emails, account_role, granted_account_ids, created_at
FROM groups
WHERE scope = 'account' AND account_id = $1
ORDER BY created_at ASC;

-- name: ListOrganizationGroups :many
SELECT id, scope, COALESCE(account_id, '')::text AS account_id, COALESCE(organization_id, '')::text AS organization_id, name, description, member_emails, account_role, granted_account_ids, created_at
FROM groups
WHERE scope = 'organization' AND organization_id = $1
ORDER BY created_at ASC;

-- name: UpdateGroup :execrows
UPDATE groups
SET name = $2, description = $3, member_emails = $4, account_role = $5, granted_account_ids = $6
WHERE id = $1;

-- name: DeleteGroup :execrows
DELETE FROM groups
WHERE id = $1;

-- name: CreateAPIToken :exec
INSERT INTO api_tokens (id, name, owner_type, owner_id, prefix, secret_hash, resource_scope, permission_scopes, expires_at, created_at)
VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10);

-- name: GetAPITokenByHash :one
SELECT id, name, owner_type, owner_id, prefix, secret_hash, resource_scope, permission_scopes, expires_at, created_at
FROM api_tokens
WHERE secret_hash = $1;

-- name: ListAPITokens :many
SELECT id, name, owner_type, owner_id, prefix, secret_hash, resource_scope, permission_scopes, expires_at, created_at
FROM api_tokens
WHERE owner_type = $1 AND owner_id = $2
ORDER BY created_at DESC;

-- name: DeleteAPIToken :execrows
DELETE FROM api_tokens
WHERE owner_type = $1 AND owner_id = $2 AND id = $3;

-- name: DeleteAPITokensByOwner :exec
DELETE FROM api_tokens
WHERE owner_type = $1 AND owner_id = $2;

-- name: AppendAuditLog :exec
INSERT INTO audit_logs (id, account_id, organization_id, actor, action, target, created_at)
VALUES ($1, $2, $3, $4, $5, $6, $7);

-- name: ListAccountAuditLogs :many
SELECT id, account_id, organization_id, actor, action, target, created_at
FROM audit_logs
WHERE account_id = $1
ORDER BY created_at DESC;

-- name: ListOrganizationAuditLogs :many
SELECT id, account_id, organization_id, actor, action, target, created_at
FROM audit_logs
WHERE organization_id = $1
ORDER BY created_at DESC;
