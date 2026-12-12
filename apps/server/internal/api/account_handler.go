package api

import (
	"context"
	"errors"
	"strings"
	"time"

	"connectrpc.com/connect/v2"

	"github.com/caredai/cared/libs/auth"
	"github.com/caredai/cared/libs/authz"
	"github.com/caredai/cared/libs/core"
	accountv1 "github.com/caredai/cared/libs/proto/gen/go/cared/account/v1"
)

// AccountHandler implements cared.account.v1.AccountService.
type AccountHandler struct {
	auth  *auth.Service
	authz core.Authorizer
	store core.Store
}

// NewAccountHandler creates a new AccountService handler.
func NewAccountHandler(authSvc *auth.Service, az core.Authorizer, st core.Store) *AccountHandler {
	return &AccountHandler{auth: authSvc, authz: az, store: st}
}

func (h *AccountHandler) orgName(ctx context.Context, orgID string) string {
	if orgID == "" {
		return ""
	}
	o, err := h.store.GetOrganization(ctx, orgID)
	if err != nil {
		return ""
	}
	return o.Name
}

func (h *AccountHandler) ListAccounts(ctx context.Context, _ *accountv1.ListAccountsRequest) (*accountv1.ListAccountsResponse, error) {
	p, err := h.auth.AuthenticateHeaders(ctx, requestHTTPHeaders(ctx))
	if err != nil {
		return nil, toConnectError(err)
	}
	all, err := h.store.ListAccounts(ctx)
	if err != nil {
		return nil, toConnectError(err)
	}
	var visible []*accountv1.Account
	for _, a := range all {
		if err := h.authz.CheckAccount(ctx, p, a.ID, authz.PermView, "accounts:read"); err != nil {
			continue
		}
		role, inherited, _ := h.authz.EffectiveAccountRole(ctx, p, a.ID)
		visible = append(visible, toProtoAccount(a, h.orgName(ctx, a.OrganizationID), role, inherited))
	}
	res := new(accountv1.ListAccountsResponse)
	res.SetAccounts(visible)
	return res, nil
}

func (h *AccountHandler) GetAccount(ctx context.Context, req *accountv1.GetAccountRequest) (*accountv1.GetAccountResponse, error) {
	p, err := h.auth.AuthenticateHeaders(ctx, requestHTTPHeaders(ctx))
	if err != nil {
		return nil, toConnectError(err)
	}
	accountID := req.GetAccountId()
	if err := h.authz.CheckAccount(ctx, p, accountID, authz.PermView, "accounts:read"); err != nil {
		return nil, toConnectError(err)
	}
	a, err := h.store.GetAccount(ctx, accountID)
	if err != nil {
		return nil, toConnectError(err)
	}
	role, inherited, _ := h.authz.EffectiveAccountRole(ctx, p, a.ID)
	res := new(accountv1.GetAccountResponse)
	res.SetAccount(toProtoAccount(a, h.orgName(ctx, a.OrganizationID), role, inherited))
	return res, nil
}

func (h *AccountHandler) CreateAccount(ctx context.Context, req *accountv1.CreateAccountRequest) (*accountv1.CreateAccountResponse, error) {
	p, err := h.auth.AuthenticateHeaders(ctx, requestHTTPHeaders(ctx))
	if err != nil {
		return nil, toConnectError(err)
	}
	name := strings.TrimSpace(req.GetName())
	if name == "" {
		return nil, toConnectError(core.ErrInvalidArgument)
	}
	orgID := strings.TrimSpace(req.GetOrganizationId())
	plan := "free"
	billingMode := core.BillingModeStandalone
	var enforce2FA bool
	if orgID != "" {
		if err := h.authz.CheckOrganization(ctx, p, orgID, authz.PermCreateAccount, "accounts:write"); err != nil {
			return nil, toConnectError(err)
		}
		org, err := h.store.GetOrganization(ctx, orgID)
		if err != nil {
			return nil, toConnectError(err)
		}
		plan = org.Plan
		billingMode = core.BillingModeOrganization
		enforce2FA = org.EnforceTwoFactor
	} else if p.UserID == "" {
		return nil, toConnectError(core.ErrForbidden)
	}

	now := time.Now().UTC()
	acct := core.Account{
		ID:               auth.NewID(),
		Name:             name,
		OrganizationID:   orgID,
		Plan:             plan,
		BillingMode:      billingMode,
		Tags:             req.GetTags(),
		EnforceTwoFactor: enforce2FA,
		CreatedAt:        now,
	}
	if err := h.store.CreateAccount(ctx, acct); err != nil {
		return nil, toConnectError(err)
	}
	if orgID == "" && p.UserID != "" {
		_ = h.store.CreateAccountMember(ctx, core.AccountMember{
			ID:        auth.NewID(),
			AccountID: acct.ID,
			UserID:    p.UserID,
			Email:     p.Email,
			Name:      p.Name,
			Role:      core.AccountRoleOwner,
			Status:    "active",
			CreatedAt: now,
		})
	}
	recordAudit(ctx, h.store, acct.ID, orgID, p, "account.created", acct.Name)
	syncAuthz(ctx, h.authz, "", "")
	role, inherited, _ := h.authz.EffectiveAccountRole(ctx, p, acct.ID)
	res := new(accountv1.CreateAccountResponse)
	res.SetAccount(toProtoAccount(acct, h.orgName(ctx, orgID), role, inherited))
	return res, nil
}

func (h *AccountHandler) UpdateAccount(ctx context.Context, req *accountv1.UpdateAccountRequest) (*accountv1.UpdateAccountResponse, error) {
	p, err := h.auth.AuthenticateHeaders(ctx, requestHTTPHeaders(ctx))
	if err != nil {
		return nil, toConnectError(err)
	}
	accountID := req.GetAccountId()
	if err := h.authz.CheckAccount(ctx, p, accountID, authz.PermManage, "accounts:write"); err != nil {
		return nil, toConnectError(err)
	}
	acct, err := h.store.GetAccount(ctx, accountID)
	if err != nil {
		return nil, toConnectError(err)
	}
	if name := strings.TrimSpace(req.GetName()); name != "" {
		acct.Name = name
	}
	if req.GetTags() != nil {
		acct.Tags = req.GetTags()
	}
	// Organization 2FA guardrail sets a floor child accounts cannot weaken.
	enforce2FA := req.GetEnforceTwoFactor()
	if acct.OrganizationID != "" {
		if org, err := h.store.GetOrganization(ctx, acct.OrganizationID); err == nil && org.EnforceTwoFactor {
			enforce2FA = true
		}
	}
	acct.EnforceTwoFactor = enforce2FA
	if err := h.store.UpdateAccount(ctx, acct); err != nil {
		return nil, toConnectError(err)
	}
	recordAudit(ctx, h.store, acct.ID, acct.OrganizationID, p, "account.updated", acct.Name)
	role, inherited, _ := h.authz.EffectiveAccountRole(ctx, p, acct.ID)
	res := new(accountv1.UpdateAccountResponse)
	res.SetAccount(toProtoAccount(acct, h.orgName(ctx, acct.OrganizationID), role, inherited))
	return res, nil
}

func (h *AccountHandler) DeleteAccount(ctx context.Context, req *accountv1.DeleteAccountRequest) (*accountv1.DeleteAccountResponse, error) {
	p, err := h.auth.AuthenticateHeaders(ctx, requestHTTPHeaders(ctx))
	if err != nil {
		return nil, toConnectError(err)
	}
	accountID := req.GetAccountId()
	if err := h.authz.CheckAccount(ctx, p, accountID, authz.PermManage, "accounts:write"); err != nil {
		return nil, toConnectError(err)
	}
	acct, err := h.store.GetAccount(ctx, accountID)
	if err != nil {
		return nil, toConnectError(err)
	}
	if err := h.store.DeleteAccount(ctx, accountID); err != nil {
		return nil, toConnectError(err)
	}
	recordAudit(ctx, h.store, accountID, acct.OrganizationID, p, "account.deleted", acct.Name)
	syncAuthz(ctx, h.authz, "account", accountID)
	return new(accountv1.DeleteAccountResponse), nil
}

func (h *AccountHandler) ListAccountMembers(ctx context.Context, req *accountv1.ListAccountMembersRequest) (*accountv1.ListAccountMembersResponse, error) {
	p, err := h.auth.AuthenticateHeaders(ctx, requestHTTPHeaders(ctx))
	if err != nil {
		return nil, toConnectError(err)
	}
	accountID := req.GetAccountId()
	if err := h.authz.CheckAccount(ctx, p, accountID, authz.PermView, "members:read"); err != nil {
		return nil, toConnectError(err)
	}
	members, err := h.store.ListAccountMembers(ctx, accountID)
	if err != nil {
		return nil, toConnectError(err)
	}
	out := make([]*accountv1.AccountMember, 0, len(members))
	for _, m := range members {
		out = append(out, toProtoAccountMember(m))
	}
	res := new(accountv1.ListAccountMembersResponse)
	res.SetMembers(out)
	return res, nil
}

func (h *AccountHandler) InviteAccountMember(ctx context.Context, req *accountv1.InviteAccountMemberRequest) (*accountv1.InviteAccountMemberResponse, error) {
	p, err := h.auth.AuthenticateHeaders(ctx, requestHTTPHeaders(ctx))
	if err != nil {
		return nil, toConnectError(err)
	}
	accountID := req.GetAccountId()
	if err := h.authz.CheckAccount(ctx, p, accountID, authz.PermManage, "members:write"); err != nil {
		return nil, toConnectError(err)
	}
	acct, err := h.store.GetAccount(ctx, accountID)
	if err != nil {
		return nil, toConnectError(err)
	}
	role, err := fromProtoAccountRole(req.GetRole())
	if err != nil {
		return nil, toConnectError(err)
	}
	email := strings.ToLower(strings.TrimSpace(req.GetEmail()))
	if email == "" {
		return nil, toConnectError(core.ErrInvalidArgument)
	}

	m := core.AccountMember{
		ID:        auth.NewID(),
		AccountID: accountID,
		Email:     email,
		Role:      role,
		Status:    "pending",
		CreatedAt: time.Now().UTC(),
	}
	if u, err := h.store.GetUserByEmail(ctx, email); err == nil {
		m.UserID = u.ID
		m.Name = u.Name
		m.Status = "active"
	} else if !errors.Is(err, core.ErrNotFound) {
		return nil, toConnectError(err)
	}
	if err := h.store.CreateAccountMember(ctx, m); err != nil {
		return nil, toConnectError(err)
	}
	recordAudit(ctx, h.store, accountID, acct.OrganizationID, p, "member.invited", email+" ("+string(role)+")")
	syncAuthz(ctx, h.authz, "", "")
	res := new(accountv1.InviteAccountMemberResponse)
	res.SetMember(toProtoAccountMember(m))
	return res, nil
}

func (h *AccountHandler) UpdateAccountMember(ctx context.Context, req *accountv1.UpdateAccountMemberRequest) (*accountv1.UpdateAccountMemberResponse, error) {
	p, err := h.auth.AuthenticateHeaders(ctx, requestHTTPHeaders(ctx))
	if err != nil {
		return nil, toConnectError(err)
	}
	accountID := req.GetAccountId()
	if err := h.authz.CheckAccount(ctx, p, accountID, authz.PermManage, "members:write"); err != nil {
		return nil, toConnectError(err)
	}
	acct, err := h.store.GetAccount(ctx, accountID)
	if err != nil {
		return nil, toConnectError(err)
	}
	newRole, err := fromProtoAccountRole(req.GetRole())
	if err != nil {
		return nil, toConnectError(err)
	}
	m, err := h.store.GetAccountMember(ctx, accountID, req.GetMemberId())
	if err != nil {
		return nil, toConnectError(err)
	}
	// Standalone accounts must always retain at least one direct owner.
	if acct.OrganizationID == "" && m.Role == core.AccountRoleOwner && newRole != core.AccountRoleOwner {
		if err := h.ensureAnotherDirectOwner(ctx, accountID, m.ID); err != nil {
			return nil, toConnectError(err)
		}
	}
	m.Role = newRole
	if err := h.store.UpdateAccountMember(ctx, m); err != nil {
		return nil, toConnectError(err)
	}
	recordAudit(ctx, h.store, accountID, acct.OrganizationID, p, "member.role_updated", m.Email+" -> "+string(newRole))
	syncAuthz(ctx, h.authz, "account", accountID)
	res := new(accountv1.UpdateAccountMemberResponse)
	res.SetMember(toProtoAccountMember(m))
	return res, nil
}

func (h *AccountHandler) RemoveAccountMember(ctx context.Context, req *accountv1.RemoveAccountMemberRequest) (*accountv1.RemoveAccountMemberResponse, error) {
	p, err := h.auth.AuthenticateHeaders(ctx, requestHTTPHeaders(ctx))
	if err != nil {
		return nil, toConnectError(err)
	}
	accountID := req.GetAccountId()
	if err := h.authz.CheckAccount(ctx, p, accountID, authz.PermManage, "members:write"); err != nil {
		return nil, toConnectError(err)
	}
	acct, err := h.store.GetAccount(ctx, accountID)
	if err != nil {
		return nil, toConnectError(err)
	}
	m, err := h.store.GetAccountMember(ctx, accountID, req.GetMemberId())
	if err != nil {
		return nil, toConnectError(err)
	}
	if acct.OrganizationID == "" && m.Role == core.AccountRoleOwner {
		if err := h.ensureAnotherDirectOwner(ctx, accountID, m.ID); err != nil {
			return nil, toConnectError(err)
		}
	}
	if err := h.store.DeleteAccountMember(ctx, accountID, m.ID); err != nil {
		return nil, toConnectError(err)
	}
	recordAudit(ctx, h.store, accountID, acct.OrganizationID, p, "member.removed", m.Email)
	syncAuthz(ctx, h.authz, "account", accountID)
	return new(accountv1.RemoveAccountMemberResponse), nil
}

func (h *AccountHandler) ensureAnotherDirectOwner(ctx context.Context, accountID, excludingMemberID string) error {
	members, err := h.store.ListAccountMembers(ctx, accountID)
	if err != nil {
		return err
	}
	for _, other := range members {
		if other.ID != excludingMemberID && other.Role == core.AccountRoleOwner {
			return nil
		}
	}
	return connect.NewError(connect.CodeFailedPrecondition, "standalone account must keep at least one owner")
}

func (h *AccountHandler) ListAccountGroups(ctx context.Context, req *accountv1.ListAccountGroupsRequest) (*accountv1.ListAccountGroupsResponse, error) {
	p, err := h.auth.AuthenticateHeaders(ctx, requestHTTPHeaders(ctx))
	if err != nil {
		return nil, toConnectError(err)
	}
	accountID := req.GetAccountId()
	if err := h.authz.CheckAccount(ctx, p, accountID, authz.PermView, "groups:read"); err != nil {
		return nil, toConnectError(err)
	}
	groups, err := h.store.ListAccountGroups(ctx, accountID)
	if err != nil {
		return nil, toConnectError(err)
	}
	out := make([]*accountv1.AccountGroup, 0, len(groups))
	for _, g := range groups {
		out = append(out, toProtoAccountGroup(g))
	}
	res := new(accountv1.ListAccountGroupsResponse)
	res.SetGroups(out)
	return res, nil
}

func (h *AccountHandler) CreateAccountGroup(ctx context.Context, req *accountv1.CreateAccountGroupRequest) (*accountv1.CreateAccountGroupResponse, error) {
	p, err := h.auth.AuthenticateHeaders(ctx, requestHTTPHeaders(ctx))
	if err != nil {
		return nil, toConnectError(err)
	}
	accountID := req.GetAccountId()
	if err := h.authz.CheckAccount(ctx, p, accountID, authz.PermManage, "groups:write"); err != nil {
		return nil, toConnectError(err)
	}
	acct, err := h.store.GetAccount(ctx, accountID)
	if err != nil {
		return nil, toConnectError(err)
	}
	role, err := fromProtoAccountRole(req.GetRole())
	if err != nil {
		return nil, toConnectError(err)
	}
	g := core.Group{
		ID:           auth.NewID(),
		Scope:        core.GroupScopeAccount,
		AccountID:    accountID,
		Name:         strings.TrimSpace(req.GetName()),
		Description:  strings.TrimSpace(req.GetDescription()),
		AccountRole:  role,
		MemberEmails: cleanEmails(req.GetMemberEmails()),
		CreatedAt:    time.Now().UTC(),
	}
	if err := h.store.CreateGroup(ctx, g); err != nil {
		return nil, toConnectError(err)
	}
	recordAudit(ctx, h.store, accountID, acct.OrganizationID, p, "group.created", g.Name)
	syncAuthz(ctx, h.authz, "", "")
	res := new(accountv1.CreateAccountGroupResponse)
	res.SetGroup(toProtoAccountGroup(g))
	return res, nil
}

func (h *AccountHandler) UpdateAccountGroup(ctx context.Context, req *accountv1.UpdateAccountGroupRequest) (*accountv1.UpdateAccountGroupResponse, error) {
	p, err := h.auth.AuthenticateHeaders(ctx, requestHTTPHeaders(ctx))
	if err != nil {
		return nil, toConnectError(err)
	}
	accountID := req.GetAccountId()
	if err := h.authz.CheckAccount(ctx, p, accountID, authz.PermManage, "groups:write"); err != nil {
		return nil, toConnectError(err)
	}
	acct, err := h.store.GetAccount(ctx, accountID)
	if err != nil {
		return nil, toConnectError(err)
	}
	g, err := h.store.GetGroup(ctx, req.GetGroupId())
	if err != nil || g.Scope != core.GroupScopeAccount || g.AccountID != accountID {
		return nil, toConnectError(core.ErrNotFound)
	}
	role, err := fromProtoAccountRole(req.GetRole())
	if err != nil {
		return nil, toConnectError(err)
	}
	g.Name = strings.TrimSpace(req.GetName())
	g.Description = strings.TrimSpace(req.GetDescription())
	g.AccountRole = role
	g.MemberEmails = cleanEmails(req.GetMemberEmails())
	if err := h.store.UpdateGroup(ctx, g); err != nil {
		return nil, toConnectError(err)
	}
	recordAudit(ctx, h.store, accountID, acct.OrganizationID, p, "group.updated", g.Name)
	syncAuthz(ctx, h.authz, "group", g.ID)
	syncAuthz(ctx, h.authz, "account", accountID)
	res := new(accountv1.UpdateAccountGroupResponse)
	res.SetGroup(toProtoAccountGroup(g))
	return res, nil
}

func (h *AccountHandler) DeleteAccountGroup(ctx context.Context, req *accountv1.DeleteAccountGroupRequest) (*accountv1.DeleteAccountGroupResponse, error) {
	p, err := h.auth.AuthenticateHeaders(ctx, requestHTTPHeaders(ctx))
	if err != nil {
		return nil, toConnectError(err)
	}
	accountID := req.GetAccountId()
	if err := h.authz.CheckAccount(ctx, p, accountID, authz.PermManage, "groups:write"); err != nil {
		return nil, toConnectError(err)
	}
	acct, err := h.store.GetAccount(ctx, accountID)
	if err != nil {
		return nil, toConnectError(err)
	}
	g, err := h.store.GetGroup(ctx, req.GetGroupId())
	if err != nil || g.Scope != core.GroupScopeAccount || g.AccountID != accountID {
		return nil, toConnectError(core.ErrNotFound)
	}
	if err := h.store.DeleteGroup(ctx, g.ID); err != nil {
		return nil, toConnectError(err)
	}
	recordAudit(ctx, h.store, accountID, acct.OrganizationID, p, "group.deleted", g.Name)
	syncAuthz(ctx, h.authz, "group", g.ID)
	syncAuthz(ctx, h.authz, "account", accountID)
	return new(accountv1.DeleteAccountGroupResponse), nil
}

func (h *AccountHandler) ListAccountTokens(ctx context.Context, req *accountv1.ListAccountTokensRequest) (*accountv1.ListAccountTokensResponse, error) {
	p, err := h.auth.AuthenticateHeaders(ctx, requestHTTPHeaders(ctx))
	if err != nil {
		return nil, toConnectError(err)
	}
	accountID := req.GetAccountId()
	if err := h.authz.CheckAccount(ctx, p, accountID, authz.PermManage, "tokens:read"); err != nil {
		return nil, toConnectError(err)
	}
	tokens, err := h.store.ListAPITokens(ctx, core.TokenOwnerAccount, accountID)
	if err != nil {
		return nil, toConnectError(err)
	}
	out := make([]*accountv1.ApiToken, 0, len(tokens))
	for _, t := range tokens {
		out = append(out, toProtoToken(t))
	}
	res := new(accountv1.ListAccountTokensResponse)
	res.SetTokens(out)
	return res, nil
}

func (h *AccountHandler) CreateAccountToken(ctx context.Context, req *accountv1.CreateAccountTokenRequest) (*accountv1.CreateAccountTokenResponse, error) {
	p, err := h.auth.AuthenticateHeaders(ctx, requestHTTPHeaders(ctx))
	if err != nil {
		return nil, toConnectError(err)
	}
	accountID := req.GetAccountId()
	if err := h.authz.CheckAccount(ctx, p, accountID, authz.PermManage, "tokens:write"); err != nil {
		return nil, toConnectError(err)
	}
	acct, err := h.store.GetAccount(ctx, accountID)
	if err != nil {
		return nil, toConnectError(err)
	}
	scope := strings.TrimSpace(req.GetResourceScope())
	if scope == "" {
		scope = "account:" + accountID
	}
	tok, secret, err := h.auth.MintAPIToken(ctx, core.TokenOwnerAccount, accountID, req.GetName(), scope, req.GetPermissionScopes(), req.GetExpireDays())
	if err != nil {
		return nil, toConnectError(err)
	}
	recordAudit(ctx, h.store, accountID, acct.OrganizationID, p, "token.created", tok.Name)
	res := new(accountv1.CreateAccountTokenResponse)
	res.SetToken(toProtoToken(tok))
	res.SetSecret(secret)
	return res, nil
}

func (h *AccountHandler) RevokeAccountToken(ctx context.Context, req *accountv1.RevokeAccountTokenRequest) (*accountv1.RevokeAccountTokenResponse, error) {
	p, err := h.auth.AuthenticateHeaders(ctx, requestHTTPHeaders(ctx))
	if err != nil {
		return nil, toConnectError(err)
	}
	accountID := req.GetAccountId()
	if err := h.authz.CheckAccount(ctx, p, accountID, authz.PermManage, "tokens:write"); err != nil {
		return nil, toConnectError(err)
	}
	acct, err := h.store.GetAccount(ctx, accountID)
	if err != nil {
		return nil, toConnectError(err)
	}
	if err := h.store.DeleteAPIToken(ctx, core.TokenOwnerAccount, accountID, req.GetTokenId()); err != nil {
		return nil, toConnectError(err)
	}
	recordAudit(ctx, h.store, accountID, acct.OrganizationID, p, "token.revoked", req.GetTokenId())
	return new(accountv1.RevokeAccountTokenResponse), nil
}

func (h *AccountHandler) ListUserTokens(ctx context.Context, _ *accountv1.ListUserTokensRequest) (*accountv1.ListUserTokensResponse, error) {
	p, err := h.auth.AuthenticateHeaders(ctx, requestHTTPHeaders(ctx))
	if err != nil {
		return nil, toConnectError(err)
	}
	if p.UserID == "" {
		return nil, toConnectError(core.ErrForbidden)
	}
	tokens, err := h.store.ListAPITokens(ctx, core.TokenOwnerUser, p.UserID)
	if err != nil {
		return nil, toConnectError(err)
	}
	out := make([]*accountv1.ApiToken, 0, len(tokens))
	for _, t := range tokens {
		out = append(out, toProtoToken(t))
	}
	res := new(accountv1.ListUserTokensResponse)
	res.SetTokens(out)
	return res, nil
}

func (h *AccountHandler) CreateUserToken(ctx context.Context, req *accountv1.CreateUserTokenRequest) (*accountv1.CreateUserTokenResponse, error) {
	p, err := h.auth.AuthenticateHeaders(ctx, requestHTTPHeaders(ctx))
	if err != nil {
		return nil, toConnectError(err)
	}
	if p.UserID == "" {
		return nil, toConnectError(core.ErrForbidden)
	}
	scope := strings.TrimSpace(req.GetResourceScope())
	if scope == "" {
		scope = "all"
	}
	tok, secret, err := h.auth.MintAPIToken(ctx, core.TokenOwnerUser, p.UserID, req.GetName(), scope, req.GetPermissionScopes(), req.GetExpireDays())
	if err != nil {
		return nil, toConnectError(err)
	}
	res := new(accountv1.CreateUserTokenResponse)
	res.SetToken(toProtoToken(tok))
	res.SetSecret(secret)
	return res, nil
}

func (h *AccountHandler) RevokeUserToken(ctx context.Context, req *accountv1.RevokeUserTokenRequest) (*accountv1.RevokeUserTokenResponse, error) {
	p, err := h.auth.AuthenticateHeaders(ctx, requestHTTPHeaders(ctx))
	if err != nil {
		return nil, toConnectError(err)
	}
	if p.UserID == "" {
		return nil, toConnectError(core.ErrForbidden)
	}
	if err := h.store.DeleteAPIToken(ctx, core.TokenOwnerUser, p.UserID, req.GetTokenId()); err != nil {
		return nil, toConnectError(err)
	}
	return new(accountv1.RevokeUserTokenResponse), nil
}

func (h *AccountHandler) ListAccountAuditLogs(ctx context.Context, req *accountv1.ListAccountAuditLogsRequest) (*accountv1.ListAccountAuditLogsResponse, error) {
	p, err := h.auth.AuthenticateHeaders(ctx, requestHTTPHeaders(ctx))
	if err != nil {
		return nil, toConnectError(err)
	}
	accountID := req.GetAccountId()
	if err := h.authz.CheckAccount(ctx, p, accountID, authz.PermAudit, "audit:read"); err != nil {
		return nil, toConnectError(err)
	}
	entries, err := h.store.ListAccountAuditLogs(ctx, accountID)
	if err != nil {
		return nil, toConnectError(err)
	}
	out := make([]*accountv1.AuditLogEntry, 0, len(entries))
	for _, e := range entries {
		out = append(out, toProtoAuditEntry(e))
	}
	res := new(accountv1.ListAccountAuditLogsResponse)
	res.SetEntries(out)
	return res, nil
}
