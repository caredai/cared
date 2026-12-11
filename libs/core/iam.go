package core

import (
	"context"
	"errors"
	"time"
)

// Domain sentinel errors returned by ports and translated to Connect codes at the API edge.
var (
	ErrNotFound           = errors.New("not found")
	ErrAlreadyExists      = errors.New("already exists")
	ErrUnauthorized       = errors.New("unauthorized")
	ErrForbidden          = errors.New("forbidden")
	ErrInvalidArgument    = errors.New("invalid argument")
	ErrPreconditionFailed = errors.New("precondition failed")
)

// AccountRole is a predefined role within an account.
type AccountRole string

const (
	AccountRoleOwner   AccountRole = "owner"
	AccountRoleAdmin   AccountRole = "admin"
	AccountRoleBilling AccountRole = "billing"
	AccountRoleAuditor AccountRole = "auditor"
	AccountRoleMember  AccountRole = "member"
)

// OrganizationRole is a predefined role within an organization.
type OrganizationRole string

const (
	OrgRoleOwner   OrganizationRole = "owner"
	OrgRoleAdmin   OrganizationRole = "admin"
	OrgRoleBilling OrganizationRole = "billing"
	OrgRoleAuditor OrganizationRole = "auditor"
	OrgRoleMember  OrganizationRole = "member"
)

// BillingMode indicates whether an account is billed standalone or through an organization.
type BillingMode string

const (
	BillingModeStandalone   BillingMode = "standalone"
	BillingModeOrganization BillingMode = "organization"
)

// TokenOwnerType distinguishes user-owned, account-owned and organization-owned API tokens.
type TokenOwnerType string

const (
	TokenOwnerUser         TokenOwnerType = "user"
	TokenOwnerAccount      TokenOwnerType = "account"
	TokenOwnerOrganization TokenOwnerType = "organization"
)

// GroupScope distinguishes organization-level and account-level user groups.
type GroupScope string

const (
	GroupScopeAccount      GroupScope = "account"
	GroupScopeOrganization GroupScope = "organization"
)

// Principal is the authenticated caller of a request: either a logged-in user
// (optionally narrowed by a user-owned API token) or a service-principal token.
type Principal struct {
	UserID           string
	Email            string
	Name             string
	TokenID          string
	TokenOwnerType   TokenOwnerType
	TokenOwnerID     string
	ResourceScope    string
	PermissionScopes []string
}

// ActorLabel returns a human-readable identifier for audit logs.
func (p Principal) ActorLabel() string {
	if p.TokenOwnerType == TokenOwnerAccount {
		return "account-token:" + p.TokenID
	}
	if p.TokenOwnerType == TokenOwnerOrganization {
		return "org-token:" + p.TokenID
	}
	if p.Email != "" {
		return p.Email
	}
	return p.UserID
}

// User is a login identity. A user owns no business resources directly.
type User struct {
	ID           string
	Email        string
	Name         string
	PasswordHash string
	CreatedAt    time.Time
}

// Session represents an authenticated browser or CLI session.
type Session struct {
	ID        string
	UserID    string
	TokenHash string
	ExpiresAt time.Time
	CreatedAt time.Time
}

// Organization is an optional flat governance and consolidated-billing layer above accounts.
type Organization struct {
	ID               string
	Name             string
	Plan             string
	EnforceTwoFactor bool
	VerifiedDomain   string
	CreatedAt        time.Time
}

// Account is the primary self-contained tenant where product resources live.
type Account struct {
	ID               string
	Name             string
	OrganizationID   string // Empty when standalone.
	Plan             string
	BillingMode      BillingMode
	Tags             map[string]string
	EnforceTwoFactor bool
	CreatedAt        time.Time
}

// AccountMember is a user's membership in an account.
type AccountMember struct {
	ID        string
	AccountID string
	UserID    string
	Email     string
	Name      string
	Role      AccountRole
	Status    string // "active" or "pending"
	CreatedAt time.Time
}

// OrganizationMember is a user's membership in an organization.
type OrganizationMember struct {
	ID             string
	OrganizationID string
	UserID         string
	Email          string
	Name           string
	Role           OrganizationRole
	Status         string // "active" or "pending"
	CreatedAt      time.Time
}

// Group is a named set of users belonging to either an account or an organization.
type Group struct {
	ID                string
	Scope             GroupScope
	AccountID         string
	OrganizationID    string
	Name              string
	Description       string
	MemberEmails      []string
	AccountRole       AccountRole // Role granted on AccountID (for account groups) or GrantedAccountIDs (for org groups).
	GrantedAccountIDs []string
	CreatedAt         time.Time
}

// APIToken is a hashed, scoped API token owned by a user, account or organization.
type APIToken struct {
	ID               string
	Name             string
	OwnerType        TokenOwnerType
	OwnerID          string
	Prefix           string
	SecretHash       string
	ResourceScope    string
	PermissionScopes []string
	ExpiresAt        *time.Time
	CreatedAt        time.Time
}

// AuditLogEntry records a control-plane mutation.
type AuditLogEntry struct {
	ID             string
	AccountID      string
	OrganizationID string
	Actor          string
	Action         string
	Target         string
	CreatedAt      time.Time
}

// Store is the control-plane persistence port for users, sessions, accounts,
// organizations, memberships, groups, tokens and audit logs.
type Store interface {
	CreateUser(ctx context.Context, u User) error
	GetUserByID(ctx context.Context, id string) (User, error)
	GetUserByEmail(ctx context.Context, email string) (User, error)

	CreateSession(ctx context.Context, s Session) error
	GetSessionByHash(ctx context.Context, hash string) (Session, error)
	DeleteSessionByHash(ctx context.Context, hash string) error

	CreateAccount(ctx context.Context, a Account) error
	GetAccount(ctx context.Context, id string) (Account, error)
	ListAccounts(ctx context.Context) ([]Account, error)
	ListAccountsByOrganization(ctx context.Context, orgID string) ([]Account, error)
	UpdateAccount(ctx context.Context, a Account) error
	DeleteAccount(ctx context.Context, id string) error

	CreateAccountMember(ctx context.Context, m AccountMember) error
	GetAccountMember(ctx context.Context, accountID, memberID string) (AccountMember, error)
	ListAccountMembers(ctx context.Context, accountID string) ([]AccountMember, error)
	UpdateAccountMember(ctx context.Context, m AccountMember) error
	DeleteAccountMember(ctx context.Context, accountID, memberID string) error
	BindPendingMemberships(ctx context.Context, email, userID, name string) error

	CreateOrganization(ctx context.Context, o Organization) error
	GetOrganization(ctx context.Context, id string) (Organization, error)
	ListOrganizations(ctx context.Context) ([]Organization, error)
	UpdateOrganization(ctx context.Context, o Organization) error
	DeleteOrganization(ctx context.Context, id string) error

	CreateOrganizationMember(ctx context.Context, m OrganizationMember) error
	GetOrganizationMember(ctx context.Context, orgID, memberID string) (OrganizationMember, error)
	ListOrganizationMembers(ctx context.Context, orgID string) ([]OrganizationMember, error)
	UpdateOrganizationMember(ctx context.Context, m OrganizationMember) error
	DeleteOrganizationMember(ctx context.Context, orgID, memberID string) error

	CreateGroup(ctx context.Context, g Group) error
	GetGroup(ctx context.Context, id string) (Group, error)
	ListAccountGroups(ctx context.Context, accountID string) ([]Group, error)
	ListOrganizationGroups(ctx context.Context, orgID string) ([]Group, error)
	UpdateGroup(ctx context.Context, g Group) error
	DeleteGroup(ctx context.Context, id string) error

	CreateAPIToken(ctx context.Context, t APIToken) error
	GetAPITokenByHash(ctx context.Context, hash string) (APIToken, error)
	ListAPITokens(ctx context.Context, ownerType TokenOwnerType, ownerID string) ([]APIToken, error)
	DeleteAPIToken(ctx context.Context, ownerType TokenOwnerType, ownerID, tokenID string) error

	AppendAuditLog(ctx context.Context, e AuditLogEntry) error
	ListAccountAuditLogs(ctx context.Context, accountID string) ([]AuditLogEntry, error)
	ListOrganizationAuditLogs(ctx context.Context, orgID string) ([]AuditLogEntry, error)
}

// Authorizer evaluates permissions against the SpiceDB model (libs/authz/schema.zed)
// and narrows API token / OAuth access by (resource scope, permission scopes).
type Authorizer interface {
	CheckAccount(ctx context.Context, p Principal, accountID, permission, scope string) error
	CheckOrganization(ctx context.Context, p Principal, orgID, permission, scope string) error
	EffectiveAccountRole(ctx context.Context, p Principal, accountID string) (role AccountRole, inherited bool, ok bool)
	EffectiveOrganizationRole(ctx context.Context, p Principal, orgID string) (role OrganizationRole, ok bool)
}
