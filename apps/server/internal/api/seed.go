package api

import (
	"context"
	"log/slog"
	"time"

	"github.com/caredai/cared/libs/auth"
	"github.com/caredai/cared/libs/core"
)

// SeedDemo populates a ready-to-explore local dataset (demo@cared.dev / password123)
// showing both a standalone account and an enterprise organization with child accounts.
func SeedDemo(ctx context.Context, authSvc *auth.Service, st core.Store) {
	user, personalAcct, _, err := authSvc.SignUp(ctx, "demo@cared.dev", "password123", "Alex Chen")
	if err != nil {
		slog.Warn("seed demo user failed", "err", err)
		return
	}
	now := time.Now().UTC()

	// Add a collaborator and a group to the standalone personal account.
	_ = st.CreateAccountMember(ctx, core.AccountMember{
		ID:        auth.NewID(),
		AccountID: personalAcct.ID,
		Email:     "teammate@cared.dev",
		Name:      "Sam Rivera",
		Role:      core.AccountRoleAdmin,
		Status:    "pending",
		CreatedAt: now,
	})
	_ = st.CreateGroup(ctx, core.Group{
		ID:           auth.NewID(),
		Scope:        core.GroupScopeAccount,
		AccountID:    personalAcct.ID,
		Name:         "Security Auditors",
		Description:  "Read-only audit log reviewers for this standalone account.",
		AccountRole:  core.AccountRoleAuditor,
		MemberEmails: []string{"audit@cared.dev"},
		CreatedAt:    now,
	})

	// Create an optional enterprise organization with two child accounts.
	org := core.Organization{
		ID:               auth.NewID(),
		Name:             "Acme Corp",
		Plan:             "enterprise",
		EnforceTwoFactor: true,
		VerifiedDomain:   "acme.dev",
		CreatedAt:        now,
	}
	_ = st.CreateOrganization(ctx, org)
	_ = st.CreateOrganizationMember(ctx, core.OrganizationMember{
		ID:             auth.NewID(),
		OrganizationID: org.ID,
		UserID:         user.ID,
		Email:          user.Email,
		Name:           user.Name,
		Role:           core.OrgRoleOwner,
		Status:         "active",
		CreatedAt:      now,
	})
	_ = st.CreateOrganizationMember(ctx, core.OrganizationMember{
		ID:             auth.NewID(),
		OrganizationID: org.ID,
		Email:          "finance@acme.dev",
		Name:           "Jordan Lee",
		Role:           core.OrgRoleBilling,
		Status:         "pending",
		CreatedAt:      now,
	})

	prod := core.Account{
		ID:               auth.NewID(),
		Name:             "Acme Production",
		OrganizationID:   org.ID,
		Plan:             org.Plan,
		BillingMode:      core.BillingModeOrganization,
		Tags:             map[string]string{"env": "prod", "region": "global"},
		EnforceTwoFactor: true,
		CreatedAt:        now,
	}
	staging := core.Account{
		ID:               auth.NewID(),
		Name:             "Acme Staging",
		OrganizationID:   org.ID,
		Plan:             org.Plan,
		BillingMode:      core.BillingModeOrganization,
		Tags:             map[string]string{"env": "staging"},
		EnforceTwoFactor: true,
		CreatedAt:        now,
	}
	_ = st.CreateAccount(ctx, prod)
	_ = st.CreateAccount(ctx, staging)

	_ = st.CreateGroup(ctx, core.Group{
		ID:                auth.NewID(),
		Scope:             core.GroupScopeOrganization,
		OrganizationID:    org.ID,
		Name:              "Platform SRE",
		Description:       "Cross-account administrators for production and staging.",
		MemberEmails:      []string{"sre@acme.dev"},
		GrantedAccountIDs: []string{prod.ID, staging.ID},
		AccountRole:       core.AccountRoleAdmin,
		CreatedAt:         now,
	})

	_ = st.AppendAuditLog(ctx, core.AuditLogEntry{
		ID:             auth.NewID(),
		OrganizationID: org.ID,
		Actor:          user.Email,
		Action:         "organization.created",
		Target:         org.Name,
		CreatedAt:      now,
	})
	_ = st.AppendAuditLog(ctx, core.AuditLogEntry{
		ID:             auth.NewID(),
		AccountID:      prod.ID,
		OrganizationID: org.ID,
		Actor:          user.Email,
		Action:         "account.created",
		Target:         prod.Name,
		CreatedAt:      now,
	})
}
