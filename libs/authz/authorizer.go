package authz

import (
	"context"
	"slices"
	"strings"

	"github.com/caredai/cared/libs/core"
)

// Permissions matching libs/authz/schema.zed.
const (
	PermManage        = "manage"
	PermManageBilling = "manage_billing"
	PermAudit         = "audit"
	PermView          = "view"
	PermCreateAccount = "create_account"
)

// Evaluator implements core.Authorizer following the exact inheritance rules in
// libs/authz/schema.zed, plus API token (resource scope, permission scopes)
// intersection.
type Evaluator struct {
	store core.Store
}

// NewEvaluator creates a schema.zed-compatible authorizer backed by the control-plane store.
func NewEvaluator(store core.Store) *Evaluator {
	return &Evaluator{store: store}
}

func (e *Evaluator) CheckAccount(ctx context.Context, p core.Principal, accountID, permission, scope string) error {
	if p.TokenOwnerType == core.TokenOwnerAccount {
		if p.TokenOwnerID != accountID {
			return core.ErrForbidden
		}
		if !tokenMatchesResource(p.ResourceScope, "account:"+accountID) || !tokenHasScope(p.PermissionScopes, scope) {
			return core.ErrForbidden
		}
		return nil
	}
	if p.TokenOwnerType == core.TokenOwnerOrganization {
		acct, err := e.store.GetAccount(ctx, accountID)
		if err != nil {
			return err
		}
		if acct.OrganizationID == "" || acct.OrganizationID != p.TokenOwnerID {
			return core.ErrForbidden
		}
		if !tokenMatchesResource(p.ResourceScope, "account:"+accountID) && !tokenMatchesResource(p.ResourceScope, "organization:"+acct.OrganizationID) {
			return core.ErrForbidden
		}
		if !tokenHasScope(p.PermissionScopes, scope) {
			return core.ErrForbidden
		}
		return nil
	}

	// Human user (session or user-owned API token).
	if p.TokenOwnerType == core.TokenOwnerUser {
		if !tokenMatchesResource(p.ResourceScope, "account:"+accountID) || !tokenHasScope(p.PermissionScopes, scope) {
			return core.ErrForbidden
		}
	}

	role, _, ok := e.EffectiveAccountRole(ctx, p, accountID)
	if !ok || !accountRoleSatisfies(role, permission) {
		return core.ErrForbidden
	}
	return nil
}

func (e *Evaluator) CheckOrganization(ctx context.Context, p core.Principal, orgID, permission, scope string) error {
	if p.TokenOwnerType == core.TokenOwnerAccount {
		return core.ErrForbidden
	}
	if p.TokenOwnerType == core.TokenOwnerOrganization {
		if p.TokenOwnerID != orgID {
			return core.ErrForbidden
		}
		if !tokenMatchesResource(p.ResourceScope, "organization:"+orgID) || !tokenHasScope(p.PermissionScopes, scope) {
			return core.ErrForbidden
		}
		return nil
	}
	if p.TokenOwnerType == core.TokenOwnerUser {
		if !tokenMatchesResource(p.ResourceScope, "organization:"+orgID) || !tokenHasScope(p.PermissionScopes, scope) {
			return core.ErrForbidden
		}
	}

	role, ok := e.EffectiveOrganizationRole(ctx, p, orgID)
	if !ok || !orgRoleSatisfies(role, permission) {
		return core.ErrForbidden
	}
	return nil
}

// EffectiveAccountRole computes the caller's highest role in an account, taking
// into account direct membership, account-level groups, organization-level groups
// granted on the account, and inherited organization roles (owner/admin/billing/auditor).
func (e *Evaluator) EffectiveAccountRole(ctx context.Context, p core.Principal, accountID string) (core.AccountRole, bool, bool) {
	acct, err := e.store.GetAccount(ctx, accountID)
	if err != nil {
		return "", false, false
	}

	var best core.AccountRole
	var inherited bool

	pick := func(r core.AccountRole, fromOrg bool) {
		if accountRoleRank(r) > accountRoleRank(best) {
			best = r
			inherited = fromOrg
		}
	}

	// 1. Direct account membership.
	if members, err := e.store.ListAccountMembers(ctx, accountID); err == nil {
		for _, m := range members {
			if matchesPrincipal(m.UserID, m.Email, p) {
				pick(m.Role, false)
			}
		}
	}

	// 2. Account-level groups.
	if groups, err := e.store.ListAccountGroups(ctx, accountID); err == nil {
		for _, g := range groups {
			if emailInList(p.Email, g.MemberEmails) {
				pick(g.AccountRole, false)
			}
		}
	}

	// 3. Optional organization inheritance & organization-level groups.
	if acct.OrganizationID != "" {
		if orgRole, ok := e.EffectiveOrganizationRole(ctx, p, acct.OrganizationID); ok {
			switch orgRole {
			case core.OrgRoleOwner:
				pick(core.AccountRoleOwner, true)
			case core.OrgRoleAdmin:
				pick(core.AccountRoleAdmin, true)
			case core.OrgRoleBilling:
				pick(core.AccountRoleBilling, true)
			case core.OrgRoleAuditor:
				pick(core.AccountRoleAuditor, true)
			case core.OrgRoleMember:
				// Org member receives no implicit child account access.
			}
		}

		if orgGroups, err := e.store.ListOrganizationGroups(ctx, acct.OrganizationID); err == nil {
			for _, g := range orgGroups {
				if emailInList(p.Email, g.MemberEmails) && slices.Contains(g.GrantedAccountIDs, accountID) {
					pick(g.AccountRole, true)
				}
			}
		}
	}

	if best == "" {
		return "", false, false
	}
	return best, inherited, true
}

func (e *Evaluator) EffectiveOrganizationRole(ctx context.Context, p core.Principal, orgID string) (core.OrganizationRole, bool) {
	members, err := e.store.ListOrganizationMembers(ctx, orgID)
	if err != nil {
		return "", false
	}
	var best core.OrganizationRole
	for _, m := range members {
		if matchesPrincipal(m.UserID, m.Email, p) && orgRoleRank(m.Role) > orgRoleRank(best) {
			best = m.Role
		}
	}
	if best == "" {
		return "", false
	}
	return best, true
}

func matchesPrincipal(userID, email string, p core.Principal) bool {
	if p.UserID != "" && userID != "" && p.UserID == userID {
		return true
	}
	if p.Email != "" && email != "" && strings.EqualFold(p.Email, email) {
		return true
	}
	return false
}

func emailInList(email string, list []string) bool {
	if email == "" {
		return false
	}
	for _, item := range list {
		if strings.EqualFold(strings.TrimSpace(item), email) {
			return true
		}
	}
	return false
}

func accountRoleRank(r core.AccountRole) int {
	switch r {
	case core.AccountRoleOwner:
		return 5
	case core.AccountRoleAdmin:
		return 4
	case core.AccountRoleBilling:
		return 3
	case core.AccountRoleAuditor:
		return 2
	case core.AccountRoleMember:
		return 1
	default:
		return 0
	}
}

func orgRoleRank(r core.OrganizationRole) int {
	switch r {
	case core.OrgRoleOwner:
		return 5
	case core.OrgRoleAdmin:
		return 4
	case core.OrgRoleBilling:
		return 3
	case core.OrgRoleAuditor:
		return 2
	case core.OrgRoleMember:
		return 1
	default:
		return 0
	}
}

func accountRoleSatisfies(r core.AccountRole, perm string) bool {
	switch perm {
	case PermManage:
		return r == core.AccountRoleOwner || r == core.AccountRoleAdmin
	case PermManageBilling:
		return r == core.AccountRoleOwner || r == core.AccountRoleBilling
	case PermAudit:
		return r == core.AccountRoleOwner || r == core.AccountRoleAdmin || r == core.AccountRoleAuditor
	case PermView:
		return r != ""
	default:
		return false
	}
}

func orgRoleSatisfies(r core.OrganizationRole, perm string) bool {
	switch perm {
	case PermManage, PermCreateAccount:
		return r == core.OrgRoleOwner || r == core.OrgRoleAdmin
	case PermManageBilling:
		return r == core.OrgRoleOwner || r == core.OrgRoleBilling
	case PermAudit:
		return r == core.OrgRoleOwner || r == core.OrgRoleAdmin || r == core.OrgRoleAuditor
	case PermView:
		return r != ""
	default:
		return false
	}
}

func tokenMatchesResource(tokenScope, target string) bool {
	s := strings.TrimSpace(tokenScope)
	return s == "" || s == "*" || s == "all" || s == target
}

func tokenHasScope(scopes []string, required string) bool {
	if required == "" {
		return true
	}
	for _, s := range scopes {
		if s == "*" || s == required {
			return true
		}
	}
	return false
}
