CREATE TABLE IF NOT EXISTS users (
    id            TEXT PRIMARY KEY,
    email         TEXT NOT NULL UNIQUE,
    name          TEXT NOT NULL,
    password_hash TEXT NOT NULL DEFAULT '',
    created_at    TIMESTAMPTZ NOT NULL
);

CREATE TABLE IF NOT EXISTS sessions (
    id         TEXT PRIMARY KEY,
    user_id    TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    token_hash TEXT NOT NULL UNIQUE,
    expires_at TIMESTAMPTZ NOT NULL,
    created_at TIMESTAMPTZ NOT NULL
);

CREATE TABLE IF NOT EXISTS organizations (
    id                 TEXT PRIMARY KEY,
    name               TEXT NOT NULL,
    plan               TEXT NOT NULL,
    enforce_two_factor BOOLEAN NOT NULL DEFAULT FALSE,
    verified_domain    TEXT NOT NULL DEFAULT '',
    created_at         TIMESTAMPTZ NOT NULL
);

CREATE TABLE IF NOT EXISTS accounts (
    id                 TEXT PRIMARY KEY,
    name               TEXT NOT NULL,
    organization_id    TEXT REFERENCES organizations(id) ON DELETE RESTRICT,
    plan               TEXT NOT NULL,
    billing_mode       TEXT NOT NULL,
    tags               JSONB NOT NULL DEFAULT '{}'::jsonb,
    enforce_two_factor BOOLEAN NOT NULL DEFAULT FALSE,
    created_at         TIMESTAMPTZ NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_accounts_organization_id ON accounts(organization_id);

CREATE TABLE IF NOT EXISTS account_members (
    id         TEXT PRIMARY KEY,
    account_id TEXT NOT NULL REFERENCES accounts(id) ON DELETE CASCADE,
    user_id    TEXT NOT NULL DEFAULT '',
    email      TEXT NOT NULL,
    name       TEXT NOT NULL DEFAULT '',
    role       TEXT NOT NULL,
    status     TEXT NOT NULL,
    created_at TIMESTAMPTZ NOT NULL,
    UNIQUE (account_id, email)
);

CREATE INDEX IF NOT EXISTS idx_account_members_email ON account_members(email);

CREATE TABLE IF NOT EXISTS organization_members (
    id              TEXT PRIMARY KEY,
    organization_id TEXT NOT NULL REFERENCES organizations(id) ON DELETE CASCADE,
    user_id         TEXT NOT NULL DEFAULT '',
    email           TEXT NOT NULL,
    name            TEXT NOT NULL DEFAULT '',
    role            TEXT NOT NULL,
    status          TEXT NOT NULL,
    created_at      TIMESTAMPTZ NOT NULL,
    UNIQUE (organization_id, email)
);

CREATE INDEX IF NOT EXISTS idx_organization_members_email ON organization_members(email);

CREATE TABLE IF NOT EXISTS groups (
    id                  TEXT PRIMARY KEY,
    scope               TEXT NOT NULL,
    account_id          TEXT REFERENCES accounts(id) ON DELETE CASCADE,
    organization_id     TEXT REFERENCES organizations(id) ON DELETE CASCADE,
    name                TEXT NOT NULL,
    description         TEXT NOT NULL DEFAULT '',
    member_emails       TEXT[] NOT NULL DEFAULT '{}',
    account_role        TEXT NOT NULL,
    granted_account_ids TEXT[] NOT NULL DEFAULT '{}',
    created_at          TIMESTAMPTZ NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_groups_account_id ON groups(account_id);
CREATE INDEX IF NOT EXISTS idx_groups_organization_id ON groups(organization_id);

CREATE TABLE IF NOT EXISTS api_tokens (
    id                TEXT PRIMARY KEY,
    name              TEXT NOT NULL,
    owner_type        TEXT NOT NULL,
    owner_id          TEXT NOT NULL,
    prefix            TEXT NOT NULL,
    secret_hash       TEXT NOT NULL UNIQUE,
    resource_scope    TEXT NOT NULL DEFAULT '',
    permission_scopes TEXT[] NOT NULL DEFAULT '{}',
    expires_at        TIMESTAMPTZ,
    created_at        TIMESTAMPTZ NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_api_tokens_owner ON api_tokens(owner_type, owner_id);

CREATE TABLE IF NOT EXISTS audit_logs (
    id              TEXT PRIMARY KEY,
    account_id      TEXT NOT NULL DEFAULT '',
    organization_id TEXT NOT NULL DEFAULT '',
    actor           TEXT NOT NULL,
    action          TEXT NOT NULL,
    target          TEXT NOT NULL,
    created_at      TIMESTAMPTZ NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_audit_logs_account_id ON audit_logs(account_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_audit_logs_organization_id ON audit_logs(organization_id, created_at DESC);
