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
	organizationv1 "github.com/caredai/cared/libs/proto/gen/go/cared/organization/v1"
)

// OrganizationHandler implements cared.organization.v1.OrganizationService.
type OrganizationHandler struct {
	auth  *auth.Service
	authz core.Authorizer
	store core.Store
}

// NewOrganizationHandler creates a new OrganizationService handler.
func NewOrganizationHandler(authSvc *auth.Service, az core.Authorizer, st core.Store) *OrganizationHandler {
	return &OrganizationHandler{auth: authSvc, authz: az, store: st}
}

func (h *OrganizationHandler) childCount(ctx context.Context, orgID string) int {
	accts, err := h.store.ListAccountsByOrganization(ctx, orgID)
	if err != nil {
		return 0
	}
	return len(accts)
}

func (h *OrganizationHandler) ListOrganizations(ctx context.Context, _ *organizationv1.ListOrganizationsRequest) (*organizationv1.ListOrganizationsResponse, error) {
	p, err := h.auth.AuthenticateHeaders(ctx, requestHTTPHeaders(ctx))
	if err != nil {
		return nil, toConnectError(err)
	}
	all, err := h.store.ListOrganizations(ctx)
	if err != nil {
		return nil, toConnectError(err)
	}
	var out []*organizationv1.Organization
	for _, o := range all {
		if err := h.authz.CheckOrganization(ctx, p, o.ID, authz.PermView, "organizations:read"); err != nil {
			continue
		}
		role, _ := h.authz.EffectiveOrganizationRole(ctx, p, o.ID)
		out = append(out, toProtoOrganization(o, h.childCount(ctx, o.ID), role))
	}
	res := new(organizationv1.ListOrganizationsResponse)
	res.SetOrganizations(out)
	return res, nil
}

func (h *OrganizationHandler) GetOrganization(ctx context.Context, req *organizationv1.GetOrganizationRequest) (*organizationv1.GetOrganizationResponse, error) {
	p, err := h.auth.AuthenticateHeaders(ctx, requestHTTPHeaders(ctx))
	if err != nil {
		return nil, toConnectError(err)
	}
	orgID := req.GetOrganizationId()
	if err := h.authz.CheckOrganization(ctx, p, orgID, authz.PermView, "organizations:read"); err != nil {
		return nil, toConnectError(err)
	}
	o, err := h.store.GetOrganization(ctx, orgID)
	if err != nil {
		return nil, toConnectError(err)
	}
	role, _ := h.authz.EffectiveOrganizationRole(ctx, p, o.ID)
	res := new(organizationv1.GetOrganizationResponse)
	res.SetOrganization(toProtoOrganization(o, h.childCount(ctx, o.ID), role))
	return res, nil
}

func (h *OrganizationHandler) CreateOrganization(ctx context.Context, req *organizationv1.CreateOrganizationRequest) (*organizationv1.CreateOrganizationResponse, error) {
	p, err := h.auth.AuthenticateHeaders(ctx, requestHTTPHeaders(ctx))
	if err != nil {
		return nil, toConnectError(err)
	}
	if p.UserID == "" {
		return nil, toConnectError(core.ErrForbidden)
	}
	name := strings.TrimSpace(req.GetName())
	if name == "" {
		return nil, toConnectError(core.ErrInvalidArgument)
	}
	now := time.Now().UTC()
	o := core.Organization{
		ID:             auth.NewID(),
		Name:           name,
		Plan:           "enterprise",
		VerifiedDomain: strings.TrimSpace(req.GetVerifiedDomain()),
		CreatedAt:      now,
	}
	if err := h.store.CreateOrganization(ctx, o); err != nil {
		return nil, toConnectError(err)
	}
	_ = h.store.CreateOrganizationMember(ctx, core.OrganizationMember{
		ID:             auth.NewID(),
		OrganizationID: o.ID,
		UserID:         p.UserID,
		Email:          p.Email,
		Name:           p.Name,
		Role:           core.OrgRoleOwner,
		Status:         "active",
		CreatedAt:      now,
	})
	recordAudit(ctx, h.store, "", o.ID, p, "organization.created", o.Name)
	syncAuthz(ctx, h.authz, "", "")
	res := new(organizationv1.CreateOrganizationResponse)
	res.SetOrganization(toProtoOrganization(o, 0, core.OrgRoleOwner))
	return res, nil
}

func (h *OrganizationHandler) UpdateOrganization(ctx context.Context, req *organizationv1.UpdateOrganizationRequest) (*organizationv1.UpdateOrganizationResponse, error) {
	p, err := h.auth.AuthenticateHeaders(ctx, requestHTTPHeaders(ctx))
	if err != nil {
		return nil, toConnectError(err)
	}
	orgID := req.GetOrganizationId()
	if err := h.authz.CheckOrganization(ctx, p, orgID, authz.PermManage, "organizations:write"); err != nil {
		return nil, toConnectError(err)
	}
	o, err := h.store.GetOrganization(ctx, orgID)
	if err != nil {
		return nil, toConnectError(err)
	}
	if name := strings.TrimSpace(req.GetName()); name != "" {
		o.Name = name
	}
	o.EnforceTwoFactor = req.GetEnforceTwoFactor()
	o.VerifiedDomain = strings.TrimSpace(req.GetVerifiedDomain())
	if err := h.store.UpdateOrganization(ctx, o); err != nil {
		return nil, toConnectError(err)
	}
	// Propagate 2FA floor to child accounts when enabled.
	if o.EnforceTwoFactor {
		if children, err := h.store.ListAccountsByOrganization(ctx, orgID); err == nil {
			for _, child := range children {
				if !child.EnforceTwoFactor {
					child.EnforceTwoFactor = true
					_ = h.store.UpdateAccount(ctx, child)
				}
			}
		}
	}
	recordAudit(ctx, h.store, "", orgID, p, "organization.updated", o.Name)
	role, _ := h.authz.EffectiveOrganizationRole(ctx, p, orgID)
	res := new(organizationv1.UpdateOrganizationResponse)
	res.SetOrganization(toProtoOrganization(o, h.childCount(ctx, orgID), role))
	return res, nil
}

func (h *OrganizationHandler) DeleteOrganization(ctx context.Context, req *organizationv1.DeleteOrganizationRequest) (*organizationv1.DeleteOrganizationResponse, error) {
	p, err := h.auth.AuthenticateHeaders(ctx, requestHTTPHeaders(ctx))
	if err != nil {
		return nil, toConnectError(err)
	}
	orgID := req.GetOrganizationId()
	if err := h.authz.CheckOrganization(ctx, p, orgID, authz.PermManage, "organizations:write"); err != nil {
		return nil, toConnectError(err)
	}
	if h.childCount(ctx, orgID) > 0 {
		return nil, connect.NewError(connect.CodeFailedPrecondition, "unlink or delete all child accounts before deleting the organization")
	}
	o, err := h.store.GetOrganization(ctx, orgID)
	if err != nil {
		return nil, toConnectError(err)
	}
	if err := h.store.DeleteOrganization(ctx, orgID); err != nil {
		return nil, toConnectError(err)
	}
	recordAudit(ctx, h.store, "", orgID, p, "organization.deleted", o.Name)
	syncAuthz(ctx, h.authz, "organization", orgID)
	return new(organizationv1.DeleteOrganizationResponse), nil
}

func (h *OrganizationHandler) ListOrganizationAccounts(ctx context.Context, req *organizationv1.ListOrganizationAccountsRequest) (*organizationv1.ListOrganizationAccountsResponse, error) {
	p, err := h.auth.AuthenticateHeaders(ctx, requestHTTPHeaders(ctx))
	if err != nil {
		return nil, toConnectError(err)
	}
	orgID := req.GetOrganizationId()
	if err := h.authz.CheckOrganization(ctx, p, orgID, authz.PermView, "organizations:read"); err != nil {
		return nil, toConnectError(err)
	}
	org, err := h.store.GetOrganization(ctx, orgID)
	if err != nil {
		return nil, toConnectError(err)
	}
	accts, err := h.store.ListAccountsByOrganization(ctx, orgID)
	if err != nil {
		return nil, toConnectError(err)
	}
	out := make([]*accountv1.Account, 0, len(accts))
	for _, a := range accts {
		role, inherited, _ := h.authz.EffectiveAccountRole(ctx, p, a.ID)
		out = append(out, toProtoAccount(a, org.Name, role, inherited))
	}
	res := new(organizationv1.ListOrganizationAccountsResponse)
	res.SetAccounts(out)
	return res, nil
}

func (h *OrganizationHandler) LinkAccount(ctx context.Context, req *organizationv1.LinkAccountRequest) (*organizationv1.LinkAccountResponse, error) {
	p, err := h.auth.AuthenticateHeaders(ctx, requestHTTPHeaders(ctx))
	if err != nil {
		return nil, toConnectError(err)
	}
	orgID := req.GetOrganizationId()
	accountID := req.GetAccountId()
	if err := h.authz.CheckOrganization(ctx, p, orgID, authz.PermManage, "organizations:write"); err != nil {
		return nil, toConnectError(err)
	}
	if err := h.authz.CheckAccount(ctx, p, accountID, authz.PermManage, "accounts:write"); err != nil {
		return nil, toConnectError(err)
	}
	org, err := h.store.GetOrganization(ctx, orgID)
	if err != nil {
		return nil, toConnectError(err)
	}
	acct, err := h.store.GetAccount(ctx, accountID)
	if err != nil {
		return nil, toConnectError(err)
	}
	if acct.OrganizationID != "" && acct.OrganizationID != orgID {
		return nil, connect.NewError(connect.CodeFailedPrecondition, "account already belongs to another organization")
	}
	acct.OrganizationID = orgID
	acct.BillingMode = core.BillingModeOrganization
	acct.Plan = org.Plan
	if org.EnforceTwoFactor {
		acct.EnforceTwoFactor = true
	}
	if err := h.store.UpdateAccount(ctx, acct); err != nil {
		return nil, toConnectError(err)
	}
	recordAudit(ctx, h.store, acct.ID, orgID, p, "account.linked", acct.Name+" -> "+org.Name)
	syncAuthz(ctx, h.authz, "account", acct.ID)
	role, inherited, _ := h.authz.EffectiveAccountRole(ctx, p, acct.ID)
	res := new(organizationv1.LinkAccountResponse)
	res.SetAccount(toProtoAccount(acct, org.Name, role, inherited))
	return res, nil
}

func (h *OrganizationHandler) UnlinkAccount(ctx context.Context, req *organizationv1.UnlinkAccountRequest) (*organizationv1.UnlinkAccountResponse, error) {
	p, err := h.auth.AuthenticateHeaders(ctx, requestHTTPHeaders(ctx))
	if err != nil {
		return nil, toConnectError(err)
	}
	orgID := req.GetOrganizationId()
	accountID := req.GetAccountId()
	if err := h.authz.CheckOrganization(ctx, p, orgID, authz.PermManage, "organizations:write"); err != nil {
		return nil, toConnectError(err)
	}
	acct, err := h.store.GetAccount(ctx, accountID)
	if err != nil {
		return nil, toConnectError(err)
	}
	if acct.OrganizationID != orgID {
		return nil, toConnectError(core.ErrNotFound)
	}
	// Unlinking requires at least one direct owner on the account.
	members, err := h.store.ListAccountMembers(ctx, accountID)
	if err != nil {
		return nil, toConnectError(err)
	}
	hasDirectOwner := false
	for _, m := range members {
		if m.Role == core.AccountRoleOwner {
			hasDirectOwner = true
			break
		}
	}
	if !hasDirectOwner {
		return nil, connect.NewError(connect.CodeFailedPrecondition, "assign at least one direct account owner before unlinking from the organization")
	}
	acct.OrganizationID = ""
	acct.BillingMode = core.BillingModeStandalone
	acct.Plan = "free"
	if err := h.store.UpdateAccount(ctx, acct); err != nil {
		return nil, toConnectError(err)
	}
	recordAudit(ctx, h.store, acct.ID, orgID, p, "account.unlinked", acct.Name)
	syncAuthz(ctx, h.authz, "account", acct.ID)
	role, inherited, _ := h.authz.EffectiveAccountRole(ctx, p, acct.ID)
	res := new(organizationv1.UnlinkAccountResponse)
	res.SetAccount(toProtoAccount(acct, "", role, inherited))
	return res, nil
}

func (h *OrganizationHandler) ListOrganizationMembers(ctx context.Context, req *organizationv1.ListOrganizationMembersRequest) (*organizationv1.ListOrganizationMembersResponse, error) {
	p, err := h.auth.AuthenticateHeaders(ctx, requestHTTPHeaders(ctx))
	if err != nil {
		return nil, toConnectError(err)
	}
	orgID := req.GetOrganizationId()
	if err := h.authz.CheckOrganization(ctx, p, orgID, authz.PermView, "members:read"); err != nil {
		return nil, toConnectError(err)
	}
	members, err := h.store.ListOrganizationMembers(ctx, orgID)
	if err != nil {
		return nil, toConnectError(err)
	}
	out := make([]*organizationv1.OrganizationMember, 0, len(members))
	for _, m := range members {
		out = append(out, toProtoOrgMember(m))
	}
	res := new(organizationv1.ListOrganizationMembersResponse)
	res.SetMembers(out)
	return res, nil
}

func (h *OrganizationHandler) InviteOrganizationMember(ctx context.Context, req *organizationv1.InviteOrganizationMemberRequest) (*organizationv1.InviteOrganizationMemberResponse, error) {
	p, err := h.auth.AuthenticateHeaders(ctx, requestHTTPHeaders(ctx))
	if err != nil {
		return nil, toConnectError(err)
	}
	orgID := req.GetOrganizationId()
	if err := h.authz.CheckOrganization(ctx, p, orgID, authz.PermManage, "members:write"); err != nil {
		return nil, toConnectError(err)
	}
	role, err := fromProtoOrgRole(req.GetRole())
	if err != nil {
		return nil, toConnectError(err)
	}
	email := strings.ToLower(strings.TrimSpace(req.GetEmail()))
	if email == "" {
		return nil, toConnectError(core.ErrInvalidArgument)
	}
	m := core.OrganizationMember{
		ID:             auth.NewID(),
		OrganizationID: orgID,
		Email:          email,
		Role:           role,
		Status:         "pending",
		CreatedAt:      time.Now().UTC(),
	}
	if u, err := h.store.GetUserByEmail(ctx, email); err == nil {
		m.UserID = u.ID
		m.Name = u.Name
		m.Status = "active"
	} else if !errors.Is(err, core.ErrNotFound) {
		return nil, toConnectError(err)
	}
	if err := h.store.CreateOrganizationMember(ctx, m); err != nil {
		return nil, toConnectError(err)
	}
	recordAudit(ctx, h.store, "", orgID, p, "org.member.invited", email+" ("+string(role)+")")
	syncAuthz(ctx, h.authz, "", "")
	res := new(organizationv1.InviteOrganizationMemberResponse)
	res.SetMember(toProtoOrgMember(m))
	return res, nil
}

func (h *OrganizationHandler) UpdateOrganizationMember(ctx context.Context, req *organizationv1.UpdateOrganizationMemberRequest) (*organizationv1.UpdateOrganizationMemberResponse, error) {
	p, err := h.auth.AuthenticateHeaders(ctx, requestHTTPHeaders(ctx))
	if err != nil {
		return nil, toConnectError(err)
	}
	orgID := req.GetOrganizationId()
	if err := h.authz.CheckOrganization(ctx, p, orgID, authz.PermManage, "members:write"); err != nil {
		return nil, toConnectError(err)
	}
	newRole, err := fromProtoOrgRole(req.GetRole())
	if err != nil {
		return nil, toConnectError(err)
	}
	m, err := h.store.GetOrganizationMember(ctx, orgID, req.GetMemberId())
	if err != nil {
		return nil, toConnectError(err)
	}
	if m.Role == core.OrgRoleOwner && newRole != core.OrgRoleOwner {
		if err := h.ensureAnotherOrgOwner(ctx, orgID, m.ID); err != nil {
			return nil, toConnectError(err)
		}
	}
	m.Role = newRole
	if err := h.store.UpdateOrganizationMember(ctx, m); err != nil {
		return nil, toConnectError(err)
	}
	recordAudit(ctx, h.store, "", orgID, p, "org.member.role_updated", m.Email+" -> "+string(newRole))
	syncAuthz(ctx, h.authz, "organization", orgID)
	res := new(organizationv1.UpdateOrganizationMemberResponse)
	res.SetMember(toProtoOrgMember(m))
	return res, nil
}

func (h *OrganizationHandler) RemoveOrganizationMember(ctx context.Context, req *organizationv1.RemoveOrganizationMemberRequest) (*organizationv1.RemoveOrganizationMemberResponse, error) {
	p, err := h.auth.AuthenticateHeaders(ctx, requestHTTPHeaders(ctx))
	if err != nil {
		return nil, toConnectError(err)
	}
	orgID := req.GetOrganizationId()
	if err := h.authz.CheckOrganization(ctx, p, orgID, authz.PermManage, "members:write"); err != nil {
		return nil, toConnectError(err)
	}
	m, err := h.store.GetOrganizationMember(ctx, orgID, req.GetMemberId())
	if err != nil {
		return nil, toConnectError(err)
	}
	if m.Role == core.OrgRoleOwner {
		if err := h.ensureAnotherOrgOwner(ctx, orgID, m.ID); err != nil {
			return nil, toConnectError(err)
		}
	}
	if err := h.store.DeleteOrganizationMember(ctx, orgID, m.ID); err != nil {
		return nil, toConnectError(err)
	}
	recordAudit(ctx, h.store, "", orgID, p, "org.member.removed", m.Email)
	syncAuthz(ctx, h.authz, "organization", orgID)
	return new(organizationv1.RemoveOrganizationMemberResponse), nil
}

func (h *OrganizationHandler) ensureAnotherOrgOwner(ctx context.Context, orgID, excludingMemberID string) error {
	members, err := h.store.ListOrganizationMembers(ctx, orgID)
	if err != nil {
		return err
	}
	for _, other := range members {
		if other.ID != excludingMemberID && other.Role == core.OrgRoleOwner {
			return nil
		}
	}
	return connect.NewError(connect.CodeFailedPrecondition, "organization must keep at least one owner")
}

func (h *OrganizationHandler) ListOrganizationGroups(ctx context.Context, req *organizationv1.ListOrganizationGroupsRequest) (*organizationv1.ListOrganizationGroupsResponse, error) {
	p, err := h.auth.AuthenticateHeaders(ctx, requestHTTPHeaders(ctx))
	if err != nil {
		return nil, toConnectError(err)
	}
	orgID := req.GetOrganizationId()
	if err := h.authz.CheckOrganization(ctx, p, orgID, authz.PermView, "groups:read"); err != nil {
		return nil, toConnectError(err)
	}
	groups, err := h.store.ListOrganizationGroups(ctx, orgID)
	if err != nil {
		return nil, toConnectError(err)
	}
	out := make([]*organizationv1.OrganizationGroup, 0, len(groups))
	for _, g := range groups {
		out = append(out, toProtoOrgGroup(g))
	}
	res := new(organizationv1.ListOrganizationGroupsResponse)
	res.SetGroups(out)
	return res, nil
}

func (h *OrganizationHandler) CreateOrganizationGroup(ctx context.Context, req *organizationv1.CreateOrganizationGroupRequest) (*organizationv1.CreateOrganizationGroupResponse, error) {
	p, err := h.auth.AuthenticateHeaders(ctx, requestHTTPHeaders(ctx))
	if err != nil {
		return nil, toConnectError(err)
	}
	orgID := req.GetOrganizationId()
	if err := h.authz.CheckOrganization(ctx, p, orgID, authz.PermManage, "groups:write"); err != nil {
		return nil, toConnectError(err)
	}
	role := core.AccountRoleMember
	if req.GetGrantedAccountRole() != accountv1.AccountRole_ACCOUNT_ROLE_UNSPECIFIED {
		var rErr error
		role, rErr = fromProtoAccountRole(req.GetGrantedAccountRole())
		if rErr != nil {
			return nil, toConnectError(rErr)
		}
	}
	g := core.Group{
		ID:                auth.NewID(),
		Scope:             core.GroupScopeOrganization,
		OrganizationID:    orgID,
		Name:              strings.TrimSpace(req.GetName()),
		Description:       strings.TrimSpace(req.GetDescription()),
		MemberEmails:      cleanEmails(req.GetMemberEmails()),
		GrantedAccountIDs: req.GetGrantedAccountIds(),
		AccountRole:       role,
		CreatedAt:         time.Now().UTC(),
	}
	if err := h.store.CreateGroup(ctx, g); err != nil {
		return nil, toConnectError(err)
	}
	recordAudit(ctx, h.store, "", orgID, p, "org.group.created", g.Name)
	syncAuthz(ctx, h.authz, "", "")
	res := new(organizationv1.CreateOrganizationGroupResponse)
	res.SetGroup(toProtoOrgGroup(g))
	return res, nil
}

func (h *OrganizationHandler) UpdateOrganizationGroup(ctx context.Context, req *organizationv1.UpdateOrganizationGroupRequest) (*organizationv1.UpdateOrganizationGroupResponse, error) {
	p, err := h.auth.AuthenticateHeaders(ctx, requestHTTPHeaders(ctx))
	if err != nil {
		return nil, toConnectError(err)
	}
	orgID := req.GetOrganizationId()
	if err := h.authz.CheckOrganization(ctx, p, orgID, authz.PermManage, "groups:write"); err != nil {
		return nil, toConnectError(err)
	}
	g, err := h.store.GetGroup(ctx, req.GetGroupId())
	if err != nil || g.Scope != core.GroupScopeOrganization || g.OrganizationID != orgID {
		return nil, toConnectError(core.ErrNotFound)
	}
	if req.GetGrantedAccountRole() != accountv1.AccountRole_ACCOUNT_ROLE_UNSPECIFIED {
		role, rErr := fromProtoAccountRole(req.GetGrantedAccountRole())
		if rErr != nil {
			return nil, toConnectError(rErr)
		}
		g.AccountRole = role
	}
	g.Name = strings.TrimSpace(req.GetName())
	g.Description = strings.TrimSpace(req.GetDescription())
	g.MemberEmails = cleanEmails(req.GetMemberEmails())
	g.GrantedAccountIDs = req.GetGrantedAccountIds()
	if err := h.store.UpdateGroup(ctx, g); err != nil {
		return nil, toConnectError(err)
	}
	recordAudit(ctx, h.store, "", orgID, p, "org.group.updated", g.Name)
	syncAuthz(ctx, h.authz, "group", g.ID)
	res := new(organizationv1.UpdateOrganizationGroupResponse)
	res.SetGroup(toProtoOrgGroup(g))
	return res, nil
}

func (h *OrganizationHandler) DeleteOrganizationGroup(ctx context.Context, req *organizationv1.DeleteOrganizationGroupRequest) (*organizationv1.DeleteOrganizationGroupResponse, error) {
	p, err := h.auth.AuthenticateHeaders(ctx, requestHTTPHeaders(ctx))
	if err != nil {
		return nil, toConnectError(err)
	}
	orgID := req.GetOrganizationId()
	if err := h.authz.CheckOrganization(ctx, p, orgID, authz.PermManage, "groups:write"); err != nil {
		return nil, toConnectError(err)
	}
	g, err := h.store.GetGroup(ctx, req.GetGroupId())
	if err != nil || g.Scope != core.GroupScopeOrganization || g.OrganizationID != orgID {
		return nil, toConnectError(core.ErrNotFound)
	}
	if err := h.store.DeleteGroup(ctx, g.ID); err != nil {
		return nil, toConnectError(err)
	}
	recordAudit(ctx, h.store, "", orgID, p, "org.group.deleted", g.Name)
	syncAuthz(ctx, h.authz, "group", g.ID)
	return new(organizationv1.DeleteOrganizationGroupResponse), nil
}

func (h *OrganizationHandler) ListOrganizationTokens(ctx context.Context, req *organizationv1.ListOrganizationTokensRequest) (*organizationv1.ListOrganizationTokensResponse, error) {
	p, err := h.auth.AuthenticateHeaders(ctx, requestHTTPHeaders(ctx))
	if err != nil {
		return nil, toConnectError(err)
	}
	orgID := req.GetOrganizationId()
	if err := h.authz.CheckOrganization(ctx, p, orgID, authz.PermManage, "tokens:read"); err != nil {
		return nil, toConnectError(err)
	}
	tokens, err := h.store.ListAPITokens(ctx, core.TokenOwnerOrganization, orgID)
	if err != nil {
		return nil, toConnectError(err)
	}
	out := make([]*accountv1.ApiToken, 0, len(tokens))
	for _, t := range tokens {
		out = append(out, toProtoToken(t))
	}
	res := new(organizationv1.ListOrganizationTokensResponse)
	res.SetTokens(out)
	return res, nil
}

func (h *OrganizationHandler) CreateOrganizationToken(ctx context.Context, req *organizationv1.CreateOrganizationTokenRequest) (*organizationv1.CreateOrganizationTokenResponse, error) {
	p, err := h.auth.AuthenticateHeaders(ctx, requestHTTPHeaders(ctx))
	if err != nil {
		return nil, toConnectError(err)
	}
	orgID := req.GetOrganizationId()
	if err := h.authz.CheckOrganization(ctx, p, orgID, authz.PermManage, "tokens:write"); err != nil {
		return nil, toConnectError(err)
	}
	scope := strings.TrimSpace(req.GetResourceScope())
	if scope == "" {
		scope = "organization:" + orgID
	}
	tok, secret, err := h.auth.MintAPIToken(ctx, core.TokenOwnerOrganization, orgID, req.GetName(), scope, req.GetPermissionScopes(), req.GetExpireDays())
	if err != nil {
		return nil, toConnectError(err)
	}
	recordAudit(ctx, h.store, "", orgID, p, "org.token.created", tok.Name)
	res := new(organizationv1.CreateOrganizationTokenResponse)
	res.SetToken(toProtoToken(tok))
	res.SetSecret(secret)
	return res, nil
}

func (h *OrganizationHandler) RevokeOrganizationToken(ctx context.Context, req *organizationv1.RevokeOrganizationTokenRequest) (*organizationv1.RevokeOrganizationTokenResponse, error) {
	p, err := h.auth.AuthenticateHeaders(ctx, requestHTTPHeaders(ctx))
	if err != nil {
		return nil, toConnectError(err)
	}
	orgID := req.GetOrganizationId()
	if err := h.authz.CheckOrganization(ctx, p, orgID, authz.PermManage, "tokens:write"); err != nil {
		return nil, toConnectError(err)
	}
	if err := h.store.DeleteAPIToken(ctx, core.TokenOwnerOrganization, orgID, req.GetTokenId()); err != nil {
		return nil, toConnectError(err)
	}
	recordAudit(ctx, h.store, "", orgID, p, "org.token.revoked", req.GetTokenId())
	return new(organizationv1.RevokeOrganizationTokenResponse), nil
}

func (h *OrganizationHandler) ListOrganizationAuditLogs(ctx context.Context, req *organizationv1.ListOrganizationAuditLogsRequest) (*organizationv1.ListOrganizationAuditLogsResponse, error) {
	p, err := h.auth.AuthenticateHeaders(ctx, requestHTTPHeaders(ctx))
	if err != nil {
		return nil, toConnectError(err)
	}
	orgID := req.GetOrganizationId()
	if err := h.authz.CheckOrganization(ctx, p, orgID, authz.PermAudit, "audit:read"); err != nil {
		return nil, toConnectError(err)
	}
	entries, err := h.store.ListOrganizationAuditLogs(ctx, orgID)
	if err != nil {
		return nil, toConnectError(err)
	}
	out := make([]*accountv1.AuditLogEntry, 0, len(entries))
	for _, e := range entries {
		out = append(out, toProtoAuditEntry(e))
	}
	res := new(organizationv1.ListOrganizationAuditLogsResponse)
	res.SetEntries(out)
	return res, nil
}
