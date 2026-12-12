package store

import (
	"context"
	"embed"
	"encoding/json"
	"errors"
	"fmt"
	"io/fs"
	"slices"
	"time"

	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgconn"
	"github.com/jackc/pgx/v5/pgtype"
	"github.com/jackc/pgx/v5/pgxpool"

	"github.com/caredai/cared/libs/core"
	"github.com/caredai/cared/libs/store/db"
)

//go:embed migrations/*.sql
var migrationsFS embed.FS

// PostgresStore implements core.Store on PostgreSQL using sqlc + pgx/v5.
type PostgresStore struct {
	pool *pgxpool.Pool
	q    *db.Queries
}

// OpenPostgres connects to PostgreSQL, verifies connectivity and runs the
// embedded SQL migrations idempotently.
func OpenPostgres(ctx context.Context, dsn string) (*PostgresStore, error) {
	pool, err := pgxpool.New(ctx, dsn)
	if err != nil {
		return nil, fmt.Errorf("connect postgres: %w", err)
	}
	if err := pool.Ping(ctx); err != nil {
		pool.Close()
		return nil, fmt.Errorf("ping postgres: %w", err)
	}
	s := &PostgresStore{pool: pool, q: db.New(pool)}
	if err := s.Migrate(ctx); err != nil {
		pool.Close()
		return nil, err
	}
	return s, nil
}

// Close releases the underlying pgx connection pool.
func (s *PostgresStore) Close() {
	s.pool.Close()
}

// Migrate executes all embedded SQL migration files in lexicographical order.
func (s *PostgresStore) Migrate(ctx context.Context) error {
	entries, err := fs.Glob(migrationsFS, "migrations/*.sql")
	if err != nil {
		return fmt.Errorf("list migrations: %w", err)
	}
	slices.Sort(entries)
	for _, path := range entries {
		sqlBytes, err := migrationsFS.ReadFile(path)
		if err != nil {
			return fmt.Errorf("read migration %s: %w", path, err)
		}
		if _, err := s.pool.Exec(ctx, string(sqlBytes)); err != nil {
			return fmt.Errorf("apply migration %s: %w", path, err)
		}
	}
	return nil
}

func pgTS(t time.Time) pgtype.Timestamptz {
	return pgtype.Timestamptz{Time: t.UTC(), Valid: true}
}

func pgNullableTS(t *time.Time) pgtype.Timestamptz {
	if t == nil {
		return pgtype.Timestamptz{}
	}
	return pgtype.Timestamptz{Time: t.UTC(), Valid: true}
}

func mapPGError(err error) error {
	if err == nil {
		return nil
	}
	if errors.Is(err, pgx.ErrNoRows) {
		return core.ErrNotFound
	}
	var pgErr *pgconn.PgError
	if errors.As(err, &pgErr) && pgErr.Code == "23505" {
		return core.ErrAlreadyExists
	}
	return err
}

func encodeTags(tags map[string]string) ([]byte, error) {
	if tags == nil {
		return []byte("{}"), nil
	}
	return json.Marshal(tags)
}

func decodeTags(raw []byte) map[string]string {
	out := map[string]string{}
	if len(raw) > 0 {
		_ = json.Unmarshal(raw, &out)
	}
	return out
}

func nonNilSlice(in []string) []string {
	if in == nil {
		return []string{}
	}
	return in
}

func (s *PostgresStore) CreateUser(ctx context.Context, u core.User) error {
	err := s.q.CreateUser(ctx, db.CreateUserParams{
		ID:           u.ID,
		Email:        normEmail(u.Email),
		Name:         u.Name,
		PasswordHash: u.PasswordHash,
		CreatedAt:    pgTS(u.CreatedAt),
	})
	return mapPGError(err)
}

func (s *PostgresStore) GetUserByID(ctx context.Context, id string) (core.User, error) {
	row, err := s.q.GetUserByID(ctx, id)
	if err != nil {
		return core.User{}, mapPGError(err)
	}
	return core.User{
		ID:           row.ID,
		Email:        row.Email,
		Name:         row.Name,
		PasswordHash: row.PasswordHash,
		CreatedAt:    row.CreatedAt.Time,
	}, nil
}

func (s *PostgresStore) GetUserByEmail(ctx context.Context, email string) (core.User, error) {
	row, err := s.q.GetUserByEmail(ctx, normEmail(email))
	if err != nil {
		return core.User{}, mapPGError(err)
	}
	return core.User{
		ID:           row.ID,
		Email:        row.Email,
		Name:         row.Name,
		PasswordHash: row.PasswordHash,
		CreatedAt:    row.CreatedAt.Time,
	}, nil
}

func (s *PostgresStore) CreateSession(ctx context.Context, sess core.Session) error {
	return mapPGError(s.q.CreateSession(ctx, db.CreateSessionParams{
		ID:        sess.ID,
		UserID:    sess.UserID,
		TokenHash: sess.TokenHash,
		ExpiresAt: pgTS(sess.ExpiresAt),
		CreatedAt: pgTS(sess.CreatedAt),
	}))
}

func (s *PostgresStore) GetSessionByHash(ctx context.Context, hash string) (core.Session, error) {
	row, err := s.q.GetSessionByHash(ctx, hash)
	if err != nil {
		return core.Session{}, mapPGError(err)
	}
	return core.Session{
		ID:        row.ID,
		UserID:    row.UserID,
		TokenHash: row.TokenHash,
		ExpiresAt: row.ExpiresAt.Time,
		CreatedAt: row.CreatedAt.Time,
	}, nil
}

func (s *PostgresStore) DeleteSessionByHash(ctx context.Context, hash string) error {
	return mapPGError(s.q.DeleteSessionByHash(ctx, hash))
}

func (s *PostgresStore) CreateAccount(ctx context.Context, a core.Account) error {
	tags, err := encodeTags(a.Tags)
	if err != nil {
		return err
	}
	return mapPGError(s.q.CreateAccount(ctx, db.CreateAccountParams{
		ID:               a.ID,
		Name:             a.Name,
		Column3:          a.OrganizationID,
		Plan:             a.Plan,
		BillingMode:      string(a.BillingMode),
		Tags:             tags,
		EnforceTwoFactor: a.EnforceTwoFactor,
		CreatedAt:        pgTS(a.CreatedAt),
	}))
}

func (s *PostgresStore) GetAccount(ctx context.Context, id string) (core.Account, error) {
	row, err := s.q.GetAccount(ctx, id)
	if err != nil {
		return core.Account{}, mapPGError(err)
	}
	return core.Account{
		ID:               row.ID,
		Name:             row.Name,
		OrganizationID:   row.OrganizationID,
		Plan:             row.Plan,
		BillingMode:      core.BillingMode(row.BillingMode),
		Tags:             decodeTags(row.Tags),
		EnforceTwoFactor: row.EnforceTwoFactor,
		CreatedAt:        row.CreatedAt.Time,
	}, nil
}

func (s *PostgresStore) ListAccounts(ctx context.Context) ([]core.Account, error) {
	rows, err := s.q.ListAccounts(ctx)
	if err != nil {
		return nil, mapPGError(err)
	}
	out := make([]core.Account, 0, len(rows))
	for _, row := range rows {
		out = append(out, core.Account{
			ID:               row.ID,
			Name:             row.Name,
			OrganizationID:   row.OrganizationID,
			Plan:             row.Plan,
			BillingMode:      core.BillingMode(row.BillingMode),
			Tags:             decodeTags(row.Tags),
			EnforceTwoFactor: row.EnforceTwoFactor,
			CreatedAt:        row.CreatedAt.Time,
		})
	}
	return out, nil
}

func (s *PostgresStore) ListAccountsByOrganization(ctx context.Context, orgID string) ([]core.Account, error) {
	rows, err := s.q.ListAccountsByOrganization(ctx, pgtype.Text{String: orgID, Valid: true})
	if err != nil {
		return nil, mapPGError(err)
	}
	out := make([]core.Account, 0, len(rows))
	for _, row := range rows {
		out = append(out, core.Account{
			ID:               row.ID,
			Name:             row.Name,
			OrganizationID:   row.OrganizationID,
			Plan:             row.Plan,
			BillingMode:      core.BillingMode(row.BillingMode),
			Tags:             decodeTags(row.Tags),
			EnforceTwoFactor: row.EnforceTwoFactor,
			CreatedAt:        row.CreatedAt.Time,
		})
	}
	return out, nil
}

func (s *PostgresStore) UpdateAccount(ctx context.Context, a core.Account) error {
	tags, err := encodeTags(a.Tags)
	if err != nil {
		return err
	}
	n, err := s.q.UpdateAccount(ctx, db.UpdateAccountParams{
		ID:               a.ID,
		Name:             a.Name,
		Column3:          a.OrganizationID,
		Plan:             a.Plan,
		BillingMode:      string(a.BillingMode),
		Tags:             tags,
		EnforceTwoFactor: a.EnforceTwoFactor,
	})
	if err != nil {
		return mapPGError(err)
	}
	if n == 0 {
		return core.ErrNotFound
	}
	return nil
}

func (s *PostgresStore) DeleteAccount(ctx context.Context, id string) error {
	_ = s.q.DeleteAPITokensByOwner(ctx, db.DeleteAPITokensByOwnerParams{
		OwnerType: string(core.TokenOwnerAccount),
		OwnerID:   id,
	})
	n, err := s.q.DeleteAccount(ctx, id)
	if err != nil {
		return mapPGError(err)
	}
	if n == 0 {
		return core.ErrNotFound
	}
	return nil
}

func (s *PostgresStore) CreateAccountMember(ctx context.Context, m core.AccountMember) error {
	return mapPGError(s.q.CreateAccountMember(ctx, db.CreateAccountMemberParams{
		ID:        m.ID,
		AccountID: m.AccountID,
		UserID:    m.UserID,
		Email:     normEmail(m.Email),
		Name:      m.Name,
		Role:      string(m.Role),
		Status:    m.Status,
		CreatedAt: pgTS(m.CreatedAt),
	}))
}

func (s *PostgresStore) GetAccountMember(ctx context.Context, accountID, memberID string) (core.AccountMember, error) {
	row, err := s.q.GetAccountMember(ctx, db.GetAccountMemberParams{AccountID: accountID, ID: memberID})
	if err != nil {
		return core.AccountMember{}, mapPGError(err)
	}
	return core.AccountMember{
		ID:        row.ID,
		AccountID: row.AccountID,
		UserID:    row.UserID,
		Email:     row.Email,
		Name:      row.Name,
		Role:      core.AccountRole(row.Role),
		Status:    row.Status,
		CreatedAt: row.CreatedAt.Time,
	}, nil
}

func (s *PostgresStore) ListAccountMembers(ctx context.Context, accountID string) ([]core.AccountMember, error) {
	rows, err := s.q.ListAccountMembers(ctx, accountID)
	if err != nil {
		return nil, mapPGError(err)
	}
	out := make([]core.AccountMember, 0, len(rows))
	for _, row := range rows {
		out = append(out, core.AccountMember{
			ID:        row.ID,
			AccountID: row.AccountID,
			UserID:    row.UserID,
			Email:     row.Email,
			Name:      row.Name,
			Role:      core.AccountRole(row.Role),
			Status:    row.Status,
			CreatedAt: row.CreatedAt.Time,
		})
	}
	return out, nil
}

func (s *PostgresStore) UpdateAccountMember(ctx context.Context, m core.AccountMember) error {
	n, err := s.q.UpdateAccountMember(ctx, db.UpdateAccountMemberParams{
		AccountID: m.AccountID,
		ID:        m.ID,
		UserID:    m.UserID,
		Name:      m.Name,
		Role:      string(m.Role),
		Status:    m.Status,
	})
	if err != nil {
		return mapPGError(err)
	}
	if n == 0 {
		return core.ErrNotFound
	}
	return nil
}

func (s *PostgresStore) DeleteAccountMember(ctx context.Context, accountID, memberID string) error {
	n, err := s.q.DeleteAccountMember(ctx, db.DeleteAccountMemberParams{AccountID: accountID, ID: memberID})
	if err != nil {
		return mapPGError(err)
	}
	if n == 0 {
		return core.ErrNotFound
	}
	return nil
}

func (s *PostgresStore) BindPendingMemberships(ctx context.Context, email, userID, name string) error {
	target := normEmail(email)
	if err := s.q.BindPendingAccountMembers(ctx, db.BindPendingAccountMembersParams{
		Email:  target,
		UserID: userID,
		Name:   name,
	}); err != nil {
		return mapPGError(err)
	}
	return mapPGError(s.q.BindPendingOrganizationMembers(ctx, db.BindPendingOrganizationMembersParams{
		Email:  target,
		UserID: userID,
		Name:   name,
	}))
}

func (s *PostgresStore) CreateOrganization(ctx context.Context, o core.Organization) error {
	return mapPGError(s.q.CreateOrganization(ctx, db.CreateOrganizationParams{
		ID:               o.ID,
		Name:             o.Name,
		Plan:             o.Plan,
		EnforceTwoFactor: o.EnforceTwoFactor,
		VerifiedDomain:   o.VerifiedDomain,
		CreatedAt:        pgTS(o.CreatedAt),
	}))
}

func (s *PostgresStore) GetOrganization(ctx context.Context, id string) (core.Organization, error) {
	row, err := s.q.GetOrganization(ctx, id)
	if err != nil {
		return core.Organization{}, mapPGError(err)
	}
	return core.Organization{
		ID:               row.ID,
		Name:             row.Name,
		Plan:             row.Plan,
		EnforceTwoFactor: row.EnforceTwoFactor,
		VerifiedDomain:   row.VerifiedDomain,
		CreatedAt:        row.CreatedAt.Time,
	}, nil
}

func (s *PostgresStore) ListOrganizations(ctx context.Context) ([]core.Organization, error) {
	rows, err := s.q.ListOrganizations(ctx)
	if err != nil {
		return nil, mapPGError(err)
	}
	out := make([]core.Organization, 0, len(rows))
	for _, row := range rows {
		out = append(out, core.Organization{
			ID:               row.ID,
			Name:             row.Name,
			Plan:             row.Plan,
			EnforceTwoFactor: row.EnforceTwoFactor,
			VerifiedDomain:   row.VerifiedDomain,
			CreatedAt:        row.CreatedAt.Time,
		})
	}
	return out, nil
}

func (s *PostgresStore) UpdateOrganization(ctx context.Context, o core.Organization) error {
	n, err := s.q.UpdateOrganization(ctx, db.UpdateOrganizationParams{
		ID:               o.ID,
		Name:             o.Name,
		Plan:             o.Plan,
		EnforceTwoFactor: o.EnforceTwoFactor,
		VerifiedDomain:   o.VerifiedDomain,
	})
	if err != nil {
		return mapPGError(err)
	}
	if n == 0 {
		return core.ErrNotFound
	}
	return nil
}

func (s *PostgresStore) DeleteOrganization(ctx context.Context, id string) error {
	_ = s.q.DeleteAPITokensByOwner(ctx, db.DeleteAPITokensByOwnerParams{
		OwnerType: string(core.TokenOwnerOrganization),
		OwnerID:   id,
	})
	n, err := s.q.DeleteOrganization(ctx, id)
	if err != nil {
		return mapPGError(err)
	}
	if n == 0 {
		return core.ErrNotFound
	}
	return nil
}

func (s *PostgresStore) CreateOrganizationMember(ctx context.Context, m core.OrganizationMember) error {
	return mapPGError(s.q.CreateOrganizationMember(ctx, db.CreateOrganizationMemberParams{
		ID:             m.ID,
		OrganizationID: m.OrganizationID,
		UserID:         m.UserID,
		Email:          normEmail(m.Email),
		Name:           m.Name,
		Role:           string(m.Role),
		Status:         m.Status,
		CreatedAt:      pgTS(m.CreatedAt),
	}))
}

func (s *PostgresStore) GetOrganizationMember(ctx context.Context, orgID, memberID string) (core.OrganizationMember, error) {
	row, err := s.q.GetOrganizationMember(ctx, db.GetOrganizationMemberParams{OrganizationID: orgID, ID: memberID})
	if err != nil {
		return core.OrganizationMember{}, mapPGError(err)
	}
	return core.OrganizationMember{
		ID:             row.ID,
		OrganizationID: row.OrganizationID,
		UserID:         row.UserID,
		Email:          row.Email,
		Name:           row.Name,
		Role:           core.OrganizationRole(row.Role),
		Status:         row.Status,
		CreatedAt:      row.CreatedAt.Time,
	}, nil
}

func (s *PostgresStore) ListOrganizationMembers(ctx context.Context, orgID string) ([]core.OrganizationMember, error) {
	rows, err := s.q.ListOrganizationMembers(ctx, orgID)
	if err != nil {
		return nil, mapPGError(err)
	}
	out := make([]core.OrganizationMember, 0, len(rows))
	for _, row := range rows {
		out = append(out, core.OrganizationMember{
			ID:             row.ID,
			OrganizationID: row.OrganizationID,
			UserID:         row.UserID,
			Email:          row.Email,
			Name:           row.Name,
			Role:           core.OrganizationRole(row.Role),
			Status:         row.Status,
			CreatedAt:      row.CreatedAt.Time,
		})
	}
	return out, nil
}

func (s *PostgresStore) UpdateOrganizationMember(ctx context.Context, m core.OrganizationMember) error {
	n, err := s.q.UpdateOrganizationMember(ctx, db.UpdateOrganizationMemberParams{
		OrganizationID: m.OrganizationID,
		ID:             m.ID,
		UserID:         m.UserID,
		Name:           m.Name,
		Role:           string(m.Role),
		Status:         m.Status,
	})
	if err != nil {
		return mapPGError(err)
	}
	if n == 0 {
		return core.ErrNotFound
	}
	return nil
}

func (s *PostgresStore) DeleteOrganizationMember(ctx context.Context, orgID, memberID string) error {
	n, err := s.q.DeleteOrganizationMember(ctx, db.DeleteOrganizationMemberParams{OrganizationID: orgID, ID: memberID})
	if err != nil {
		return mapPGError(err)
	}
	if n == 0 {
		return core.ErrNotFound
	}
	return nil
}

func (s *PostgresStore) CreateGroup(ctx context.Context, g core.Group) error {
	return mapPGError(s.q.CreateGroup(ctx, db.CreateGroupParams{
		ID:                g.ID,
		Scope:             string(g.Scope),
		Column3:           g.AccountID,
		Column4:           g.OrganizationID,
		Name:              g.Name,
		Description:       g.Description,
		MemberEmails:      nonNilSlice(g.MemberEmails),
		AccountRole:       string(g.AccountRole),
		GrantedAccountIds: nonNilSlice(g.GrantedAccountIDs),
		CreatedAt:         pgTS(g.CreatedAt),
	}))
}

func (s *PostgresStore) GetGroup(ctx context.Context, id string) (core.Group, error) {
	row, err := s.q.GetGroup(ctx, id)
	if err != nil {
		return core.Group{}, mapPGError(err)
	}
	return core.Group{
		ID:                row.ID,
		Scope:             core.GroupScope(row.Scope),
		AccountID:         row.AccountID,
		OrganizationID:    row.OrganizationID,
		Name:              row.Name,
		Description:       row.Description,
		MemberEmails:      row.MemberEmails,
		AccountRole:       core.AccountRole(row.AccountRole),
		GrantedAccountIDs: row.GrantedAccountIds,
		CreatedAt:         row.CreatedAt.Time,
	}, nil
}

func (s *PostgresStore) ListAccountGroups(ctx context.Context, accountID string) ([]core.Group, error) {
	rows, err := s.q.ListAccountGroups(ctx, pgtype.Text{String: accountID, Valid: true})
	if err != nil {
		return nil, mapPGError(err)
	}
	out := make([]core.Group, 0, len(rows))
	for _, row := range rows {
		out = append(out, core.Group{
			ID:                row.ID,
			Scope:             core.GroupScope(row.Scope),
			AccountID:         row.AccountID,
			OrganizationID:    row.OrganizationID,
			Name:              row.Name,
			Description:       row.Description,
			MemberEmails:      row.MemberEmails,
			AccountRole:       core.AccountRole(row.AccountRole),
			GrantedAccountIDs: row.GrantedAccountIds,
			CreatedAt:         row.CreatedAt.Time,
		})
	}
	return out, nil
}

func (s *PostgresStore) ListOrganizationGroups(ctx context.Context, orgID string) ([]core.Group, error) {
	rows, err := s.q.ListOrganizationGroups(ctx, pgtype.Text{String: orgID, Valid: true})
	if err != nil {
		return nil, mapPGError(err)
	}
	out := make([]core.Group, 0, len(rows))
	for _, row := range rows {
		out = append(out, core.Group{
			ID:                row.ID,
			Scope:             core.GroupScope(row.Scope),
			AccountID:         row.AccountID,
			OrganizationID:    row.OrganizationID,
			Name:              row.Name,
			Description:       row.Description,
			MemberEmails:      row.MemberEmails,
			AccountRole:       core.AccountRole(row.AccountRole),
			GrantedAccountIDs: row.GrantedAccountIds,
			CreatedAt:         row.CreatedAt.Time,
		})
	}
	return out, nil
}

func (s *PostgresStore) UpdateGroup(ctx context.Context, g core.Group) error {
	n, err := s.q.UpdateGroup(ctx, db.UpdateGroupParams{
		ID:                g.ID,
		Name:              g.Name,
		Description:       g.Description,
		MemberEmails:      nonNilSlice(g.MemberEmails),
		AccountRole:       string(g.AccountRole),
		GrantedAccountIds: nonNilSlice(g.GrantedAccountIDs),
	})
	if err != nil {
		return mapPGError(err)
	}
	if n == 0 {
		return core.ErrNotFound
	}
	return nil
}

func (s *PostgresStore) DeleteGroup(ctx context.Context, id string) error {
	n, err := s.q.DeleteGroup(ctx, id)
	if err != nil {
		return mapPGError(err)
	}
	if n == 0 {
		return core.ErrNotFound
	}
	return nil
}

func (s *PostgresStore) CreateAPIToken(ctx context.Context, t core.APIToken) error {
	return mapPGError(s.q.CreateAPIToken(ctx, db.CreateAPITokenParams{
		ID:               t.ID,
		Name:             t.Name,
		OwnerType:        string(t.OwnerType),
		OwnerID:          t.OwnerID,
		Prefix:           t.Prefix,
		SecretHash:       t.SecretHash,
		ResourceScope:    t.ResourceScope,
		PermissionScopes: nonNilSlice(t.PermissionScopes),
		ExpiresAt:        pgNullableTS(t.ExpiresAt),
		CreatedAt:        pgTS(t.CreatedAt),
	}))
}

func (s *PostgresStore) GetAPITokenByHash(ctx context.Context, hash string) (core.APIToken, error) {
	row, err := s.q.GetAPITokenByHash(ctx, hash)
	if err != nil {
		return core.APIToken{}, mapPGError(err)
	}
	return toCoreToken(row), nil
}

func (s *PostgresStore) ListAPITokens(ctx context.Context, ownerType core.TokenOwnerType, ownerID string) ([]core.APIToken, error) {
	rows, err := s.q.ListAPITokens(ctx, db.ListAPITokensParams{
		OwnerType: string(ownerType),
		OwnerID:   ownerID,
	})
	if err != nil {
		return nil, mapPGError(err)
	}
	out := make([]core.APIToken, 0, len(rows))
	for _, row := range rows {
		out = append(out, toCoreToken(row))
	}
	return out, nil
}

func (s *PostgresStore) DeleteAPIToken(ctx context.Context, ownerType core.TokenOwnerType, ownerID, tokenID string) error {
	n, err := s.q.DeleteAPIToken(ctx, db.DeleteAPITokenParams{
		OwnerType: string(ownerType),
		OwnerID:   ownerID,
		ID:        tokenID,
	})
	if err != nil {
		return mapPGError(err)
	}
	if n == 0 {
		return core.ErrNotFound
	}
	return nil
}

func (s *PostgresStore) AppendAuditLog(ctx context.Context, e core.AuditLogEntry) error {
	return mapPGError(s.q.AppendAuditLog(ctx, db.AppendAuditLogParams{
		ID:             e.ID,
		AccountID:      e.AccountID,
		OrganizationID: e.OrganizationID,
		Actor:          e.Actor,
		Action:         e.Action,
		Target:         e.Target,
		CreatedAt:      pgTS(e.CreatedAt),
	}))
}

func (s *PostgresStore) ListAccountAuditLogs(ctx context.Context, accountID string) ([]core.AuditLogEntry, error) {
	rows, err := s.q.ListAccountAuditLogs(ctx, accountID)
	if err != nil {
		return nil, mapPGError(err)
	}
	out := make([]core.AuditLogEntry, 0, len(rows))
	for _, row := range rows {
		out = append(out, core.AuditLogEntry{
			ID:             row.ID,
			AccountID:      row.AccountID,
			OrganizationID: row.OrganizationID,
			Actor:          row.Actor,
			Action:         row.Action,
			Target:         row.Target,
			CreatedAt:      row.CreatedAt.Time,
		})
	}
	return out, nil
}

func (s *PostgresStore) ListOrganizationAuditLogs(ctx context.Context, orgID string) ([]core.AuditLogEntry, error) {
	rows, err := s.q.ListOrganizationAuditLogs(ctx, orgID)
	if err != nil {
		return nil, mapPGError(err)
	}
	out := make([]core.AuditLogEntry, 0, len(rows))
	for _, row := range rows {
		out = append(out, core.AuditLogEntry{
			ID:             row.ID,
			AccountID:      row.AccountID,
			OrganizationID: row.OrganizationID,
			Actor:          row.Actor,
			Action:         row.Action,
			Target:         row.Target,
			CreatedAt:      row.CreatedAt.Time,
		})
	}
	return out, nil
}

func toCoreToken(row db.ApiToken) core.APIToken {
	var exp *time.Time
	if row.ExpiresAt.Valid {
		t := row.ExpiresAt.Time
		exp = &t
	}
	return core.APIToken{
		ID:               row.ID,
		Name:             row.Name,
		OwnerType:        core.TokenOwnerType(row.OwnerType),
		OwnerID:          row.OwnerID,
		Prefix:           row.Prefix,
		SecretHash:       row.SecretHash,
		ResourceScope:    row.ResourceScope,
		PermissionScopes: row.PermissionScopes,
		ExpiresAt:        exp,
		CreatedAt:        row.CreatedAt.Time,
	}
}
