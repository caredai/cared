// Command cared-seed populates local PostgreSQL, Ory Kratos and SpiceDB with
// sample test data on demand. Run it against a running Compose stack:
//
//	go run ./apps/server/cmd/cared-seed
package main

import (
	"context"
	"errors"
	"flag"
	"fmt"
	"log/slog"
	"os"
	"time"

	"github.com/caredai/cared/libs/auth"
	"github.com/caredai/cared/libs/authz"
	"github.com/caredai/cared/libs/core"
	"github.com/caredai/cared/libs/store"
)

func main() {
	if err := run(); err != nil {
		slog.Error("cared-seed", "err", err)
		os.Exit(1)
	}
}

func envOr(key, fallback string) string {
	if v := os.Getenv(key); v != "" {
		return v
	}
	return fallback
}

func run() error {
	var (
		dsn        = flag.String("database-url", envOr("CARED_DATABASE_URL", "postgres://cared:cared@127.0.0.1:5432/cared?sslmode=disable"), "PostgreSQL DSN")
		kratosURL  = flag.String("kratos-url", envOr("CARED_KRATOS_PUBLIC_URL", "http://127.0.0.1:4433"), "Ory Kratos public URL (empty to use local passwords)")
		spicedb    = flag.String("spicedb-addr", envOr("CARED_SPICEDB_ADDR", "127.0.0.1:50051"), "SpiceDB gRPC address (empty to skip)")
		spicedbKey = flag.String("spicedb-key", envOr("CARED_SPICEDB_KEY", "dev"), "SpiceDB preshared key")
		email      = flag.String("email", "demo@cared.dev", "Seed user email")
		password   = flag.String("password", "password123", "Seed user password")
		name       = flag.String("name", "Alex Chen", "Seed user display name")
		orgName    = flag.String("org", "Acme Corp", "Seed organization name")
	)
	flag.Parse()

	ctx, cancel := context.WithTimeout(context.Background(), 30*time.Second)
	defer cancel()

	pg, err := store.OpenPostgres(ctx, *dsn)
	if err != nil {
		return fmt.Errorf("open postgres: %w", err)
	}
	defer pg.Close()

	authSvc := auth.NewService(pg)
	if *kratosURL != "" {
		kc := auth.NewKratosClient(*kratosURL)
		if err := kc.Ready(ctx); err != nil {
			return fmt.Errorf("kratos not ready: %w", err)
		}
		authSvc.WithKratos(kc)
	}

	if _, err := pg.GetUserByEmail(ctx, *email); err == nil {
		slog.Info("seed user already exists, skipping creation", "email", *email)
	} else if !errors.Is(err, core.ErrNotFound) {
		return err
	} else {
		if err := seedDataset(ctx, authSvc, pg, *email, *password, *name, *orgName); err != nil {
			return err
		}
		slog.Info("seeded test data", "email", *email, "org", *orgName)
	}

	if *spicedb != "" {
		if _, err := authz.NewSpiceDB(ctx, *spicedb, *spicedbKey, pg); err != nil {
			return fmt.Errorf("sync spicedb: %w", err)
		}
		slog.Info("synced SpiceDB schema and relationships", "addr", *spicedb)
	}
	return nil
}

func seedDataset(ctx context.Context, authSvc *auth.Service, st core.Store, email, password, name, orgName string) error {
	user, personalAcct, _, err := authSvc.SignUp(ctx, email, password, name)
	if err != nil {
		return fmt.Errorf("signup seed user: %w", err)
	}
	now := time.Now().UTC()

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

	org := core.Organization{
		ID:               auth.NewID(),
		Name:             orgName,
		Plan:             "enterprise",
		EnforceTwoFactor: true,
		VerifiedDomain:   "acme.dev",
		CreatedAt:        now,
	}
	if err := st.CreateOrganization(ctx, org); err != nil {
		return err
	}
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
		Name:             orgName + " Production",
		OrganizationID:   org.ID,
		Plan:             org.Plan,
		BillingMode:      core.BillingModeOrganization,
		Tags:             map[string]string{"env": "prod", "region": "global"},
		EnforceTwoFactor: true,
		CreatedAt:        now,
	}
	staging := core.Account{
		ID:               auth.NewID(),
		Name:             orgName + " Staging",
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
	return nil
}
