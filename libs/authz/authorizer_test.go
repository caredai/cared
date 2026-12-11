package authz_test

import (
	"context"
	"testing"

	"github.com/caredai/cared/libs/authz"
	"github.com/caredai/cared/libs/core"
)

type stubStore struct {
	core.Store
	accounts    map[string]core.Account
	acctMembers map[string][]core.AccountMember
	orgMembers  map[string][]core.OrganizationMember
	acctGroups  map[string][]core.Group
	orgGroups   map[string][]core.Group
}

func (s *stubStore) GetAccount(_ context.Context, id string) (core.Account, error) {
	a, ok := s.accounts[id]
	if !ok {
		return core.Account{}, core.ErrNotFound
	}
	return a, nil
}

func (s *stubStore) ListAccountMembers(_ context.Context, id string) ([]core.AccountMember, error) {
	return s.acctMembers[id], nil
}

func (s *stubStore) ListOrganizationMembers(_ context.Context, id string) ([]core.OrganizationMember, error) {
	return s.orgMembers[id], nil
}

func (s *stubStore) ListAccountGroups(_ context.Context, id string) ([]core.Group, error) {
	return s.acctGroups[id], nil
}

func (s *stubStore) ListOrganizationGroups(_ context.Context, id string) ([]core.Group, error) {
	return s.orgGroups[id], nil
}

func TestEvaluator_StandaloneAndOrgInheritance(t *testing.T) {
	ctx := context.Background()
	st := &stubStore{
		accounts: map[string]core.Account{
			"acct-standalone": {ID: "acct-standalone", Name: "Solo"},
			"acct-child":      {ID: "acct-child", Name: "Prod", OrganizationID: "org-1"},
		},
		acctMembers: map[string][]core.AccountMember{
			"acct-standalone": {
				{ID: "m1", AccountID: "acct-standalone", UserID: "u-owner", Email: "owner@example.com", Role: core.AccountRoleOwner},
				{ID: "m2", AccountID: "acct-standalone", UserID: "u-member", Email: "member@example.com", Role: core.AccountRoleMember},
			},
		},
		orgMembers: map[string][]core.OrganizationMember{
			"org-1": {
				{ID: "om1", OrganizationID: "org-1", UserID: "u-org-admin", Email: "admin@acme.com", Role: core.OrgRoleAdmin},
				{ID: "om2", OrganizationID: "org-1", UserID: "u-org-member", Email: "dev@acme.com", Role: core.OrgRoleMember},
			},
		},
		orgGroups: map[string][]core.Group{
			"org-1": {
				{
					ID:                "og-1",
					Scope:             core.GroupScopeOrganization,
					OrganizationID:    "org-1",
					MemberEmails:      []string{"dev@acme.com"},
					GrantedAccountIDs: []string{"acct-child"},
					AccountRole:       core.AccountRoleAuditor,
				},
			},
		},
	}

	ev := authz.NewEvaluator(st)

	// Standalone owner can manage; standalone member can view but not manage.
	owner := core.Principal{UserID: "u-owner", Email: "owner@example.com"}
	member := core.Principal{UserID: "u-member", Email: "member@example.com"}
	if err := ev.CheckAccount(ctx, owner, "acct-standalone", authz.PermManage, "accounts:write"); err != nil {
		t.Fatalf("expected owner manage to succeed: %v", err)
	}
	if err := ev.CheckAccount(ctx, member, "acct-standalone", authz.PermView, "accounts:read"); err != nil {
		t.Fatalf("expected member view to succeed: %v", err)
	}
	if err := ev.CheckAccount(ctx, member, "acct-standalone", authz.PermManage, "accounts:write"); err == nil {
		t.Fatal("expected member manage to be denied")
	}

	// Org admin inherits manage on child account without direct account membership.
	orgAdmin := core.Principal{UserID: "u-org-admin", Email: "admin@acme.com"}
	role, inherited, ok := ev.EffectiveAccountRole(ctx, orgAdmin, "acct-child")
	if !ok || !inherited || role != core.AccountRoleAdmin {
		t.Fatalf("expected inherited admin role, got role=%q inherited=%v ok=%v", role, inherited, ok)
	}
	if err := ev.CheckAccount(ctx, orgAdmin, "acct-child", authz.PermManage, "accounts:write"); err != nil {
		t.Fatalf("expected org admin to manage child account: %v", err)
	}

	// Org member with an org group grant on acct-child gets auditor (can audit, cannot manage).
	orgMember := core.Principal{UserID: "u-org-member", Email: "dev@acme.com"}
	if err := ev.CheckAccount(ctx, orgMember, "acct-child", authz.PermAudit, "audit:read"); err != nil {
		t.Fatalf("expected org group auditor to read audit logs: %v", err)
	}
	if err := ev.CheckAccount(ctx, orgMember, "acct-child", authz.PermManage, "accounts:write"); err == nil {
		t.Fatal("expected org group auditor manage to be denied")
	}

	// User-owned token intersects user's live permissions with token scopes.
	readOnlyToken := core.Principal{
		UserID:           "u-owner",
		Email:            "owner@example.com",
		TokenID:          "tok-1",
		TokenOwnerType:   core.TokenOwnerUser,
		TokenOwnerID:     "u-owner",
		ResourceScope:    "account:acct-standalone",
		PermissionScopes: []string{"accounts:read"},
	}
	if err := ev.CheckAccount(ctx, readOnlyToken, "acct-standalone", authz.PermView, "accounts:read"); err != nil {
		t.Fatalf("expected scoped user token read to succeed: %v", err)
	}
	if err := ev.CheckAccount(ctx, readOnlyToken, "acct-standalone", authz.PermManage, "accounts:write"); err == nil {
		t.Fatal("expected scoped user token write to be denied by scope intersection")
	}
}
