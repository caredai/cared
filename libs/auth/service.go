package auth

import (
	"context"
	"crypto/pbkdf2"
	"crypto/rand"
	"crypto/sha256"
	"crypto/subtle"
	"encoding/base64"
	"encoding/hex"
	"errors"
	"fmt"
	"net/http"
	"strings"
	"time"

	"github.com/google/uuid"

	"github.com/caredai/cared/libs/core"
)

const (
	// SessionCookieName is the HTTP-only session cookie set by SignIn and SignUp.
	SessionCookieName = "cared_session"

	sessionTTL     = 14 * 24 * time.Hour
	pbkdf2Iter     = 100_000
	pbkdf2KeyLen   = 32
	pbkdf2SaltLen  = 16
	tokenRandBytes = 24
)

// NewID generates a time-ordered UUIDv7 string.
func NewID() string {
	id, err := uuid.NewV7()
	if err != nil {
		return uuid.NewString()
	}
	return id.String()
}

// Service handles user authentication, sessions and prefixed API tokens.
type Service struct {
	store core.Store
}

// NewService creates an auth service backed by the control-plane store.
func NewService(store core.Store) *Service {
	return &Service{store: store}
}

// SignUp creates a user, binds any pending invitations for their email,
// creates their first standalone account (no organization), and starts a session.
func (s *Service) SignUp(ctx context.Context, email, password, name string) (core.User, core.Account, string, error) {
	email = strings.ToLower(strings.TrimSpace(email))
	name = strings.TrimSpace(name)
	if email == "" || len(password) < 8 || name == "" {
		return core.User{}, core.Account{}, "", core.ErrInvalidArgument
	}

	hash, err := hashPassword(password)
	if err != nil {
		return core.User{}, core.Account{}, "", fmt.Errorf("hash password: %w", err)
	}

	now := time.Now().UTC()
	user := core.User{
		ID:           NewID(),
		Email:        email,
		Name:         name,
		PasswordHash: hash,
		CreatedAt:    now,
	}
	if err := s.store.CreateUser(ctx, user); err != nil {
		return core.User{}, core.Account{}, "", err
	}

	_ = s.store.BindPendingMemberships(ctx, email, user.ID, user.Name)

	// Signing up creates one standalone account (organization_id empty, Free plan).
	account := core.Account{
		ID:          NewID(),
		Name:        name + "'s Account",
		Plan:        "free",
		BillingMode: core.BillingModeStandalone,
		Tags:        map[string]string{},
		CreatedAt:   now,
	}
	if err := s.store.CreateAccount(ctx, account); err != nil {
		return core.User{}, core.Account{}, "", fmt.Errorf("create default account: %w", err)
	}
	member := core.AccountMember{
		ID:        NewID(),
		AccountID: account.ID,
		UserID:    user.ID,
		Email:     user.Email,
		Name:      user.Name,
		Role:      core.AccountRoleOwner,
		Status:    "active",
		CreatedAt: now,
	}
	if err := s.store.CreateAccountMember(ctx, member); err != nil {
		return core.User{}, core.Account{}, "", fmt.Errorf("create default owner: %w", err)
	}
	_ = s.store.AppendAuditLog(ctx, core.AuditLogEntry{
		ID:        NewID(),
		AccountID: account.ID,
		Actor:     user.Email,
		Action:    "account.created",
		Target:    account.Name,
		CreatedAt: now,
	})

	sessionToken, err := s.createSession(ctx, user.ID)
	if err != nil {
		return core.User{}, core.Account{}, "", err
	}
	return user, account, sessionToken, nil
}

// SignIn verifies credentials and starts a new session.
func (s *Service) SignIn(ctx context.Context, email, password string) (core.User, string, error) {
	user, err := s.store.GetUserByEmail(ctx, email)
	if err != nil {
		if errors.Is(err, core.ErrNotFound) {
			return core.User{}, "", core.ErrUnauthorized
		}
		return core.User{}, "", err
	}
	if !verifyPassword(password, user.PasswordHash) {
		return core.User{}, "", core.ErrUnauthorized
	}
	token, err := s.createSession(ctx, user.ID)
	if err != nil {
		return core.User{}, "", err
	}
	return user, token, nil
}

// SignOut revokes the session associated with the raw session token.
func (s *Service) SignOut(ctx context.Context, rawToken string) error {
	if rawToken == "" {
		return nil
	}
	return s.store.DeleteSessionByHash(ctx, hashSecret(rawToken))
}

// MintAPIToken creates a prefixed, hashed API token and returns the metadata and
// the one-time secret value.
func (s *Service) MintAPIToken(
	ctx context.Context,
	ownerType core.TokenOwnerType,
	ownerID, name, resourceScope string,
	permissionScopes []string,
	expireDays int32,
) (core.APIToken, string, error) {
	prefixCode := "crd_ut_"
	switch ownerType {
	case core.TokenOwnerAccount:
		prefixCode = "crd_at_"
	case core.TokenOwnerOrganization:
		prefixCode = "crd_ot_"
	case core.TokenOwnerUser:
		prefixCode = "crd_ut_"
	}

	raw, err := randomSecret(tokenRandBytes)
	if err != nil {
		return core.APIToken{}, "", fmt.Errorf("generate token: %w", err)
	}
	secret := prefixCode + raw
	now := time.Now().UTC()

	var exp *time.Time
	if expireDays > 0 {
		t := now.Add(time.Duration(expireDays) * 24 * time.Hour)
		exp = &t
	}

	tok := core.APIToken{
		ID:               NewID(),
		Name:             strings.TrimSpace(name),
		OwnerType:        ownerType,
		OwnerID:          ownerID,
		Prefix:           secret[:min(len(secret), 12)],
		SecretHash:       hashSecret(secret),
		ResourceScope:    strings.TrimSpace(resourceScope),
		PermissionScopes: permissionScopes,
		ExpiresAt:        exp,
		CreatedAt:        now,
	}
	if err := s.store.CreateAPIToken(ctx, tok); err != nil {
		return core.APIToken{}, "", err
	}
	return tok, secret, nil
}

// AuthenticateHeaders resolves a Principal from HTTP headers (Bearer token or session cookie).
func (s *Service) AuthenticateHeaders(ctx context.Context, headers http.Header) (core.Principal, error) {
	if authz := headers.Get("Authorization"); strings.HasPrefix(authz, "Bearer ") {
		raw := strings.TrimSpace(strings.TrimPrefix(authz, "Bearer "))
		if raw != "" {
			return s.authenticateBearer(ctx, raw)
		}
	}
	if raw := extractCookie(headers.Get("Cookie"), SessionCookieName); raw != "" {
		return s.authenticateSession(ctx, raw)
	}
	return core.Principal{}, core.ErrUnauthorized
}

// ExtractSessionToken reads the session cookie from HTTP headers.
func ExtractSessionToken(headers http.Header) string {
	return extractCookie(headers.Get("Cookie"), SessionCookieName)
}

// SessionCookieHeader builds a Set-Cookie header value for a session token.
func SessionCookieHeader(token string, clear bool) string {
	if clear {
		return fmt.Sprintf("%s=; Path=/; HttpOnly; SameSite=Lax; Max-Age=0", SessionCookieName)
	}
	return fmt.Sprintf("%s=%s; Path=/; HttpOnly; SameSite=Lax; Max-Age=%d", SessionCookieName, token, int(sessionTTL.Seconds()))
}

func (s *Service) authenticateSession(ctx context.Context, raw string) (core.Principal, error) {
	sess, err := s.store.GetSessionByHash(ctx, hashSecret(raw))
	if err != nil {
		return core.Principal{}, core.ErrUnauthorized
	}
	if time.Now().UTC().After(sess.ExpiresAt) {
		_ = s.store.DeleteSessionByHash(ctx, sess.TokenHash)
		return core.Principal{}, core.ErrUnauthorized
	}
	user, err := s.store.GetUserByID(ctx, sess.UserID)
	if err != nil {
		return core.Principal{}, core.ErrUnauthorized
	}
	return core.Principal{
		UserID: user.ID,
		Email:  user.Email,
		Name:   user.Name,
	}, nil
}

func (s *Service) authenticateBearer(ctx context.Context, raw string) (core.Principal, error) {
	if strings.HasPrefix(raw, "crd_ses_") {
		return s.authenticateSession(ctx, raw)
	}
	tok, err := s.store.GetAPITokenByHash(ctx, hashSecret(raw))
	if err != nil {
		return core.Principal{}, core.ErrUnauthorized
	}
	if tok.ExpiresAt != nil && time.Now().UTC().After(*tok.ExpiresAt) {
		return core.Principal{}, core.ErrUnauthorized
	}
	p := core.Principal{
		TokenID:          tok.ID,
		TokenOwnerType:   tok.OwnerType,
		TokenOwnerID:     tok.OwnerID,
		ResourceScope:    tok.ResourceScope,
		PermissionScopes: tok.PermissionScopes,
	}
	if tok.OwnerType == core.TokenOwnerUser {
		user, err := s.store.GetUserByID(ctx, tok.OwnerID)
		if err != nil {
			return core.Principal{}, core.ErrUnauthorized
		}
		p.UserID = user.ID
		p.Email = user.Email
		p.Name = user.Name
	}
	return p, nil
}

func (s *Service) createSession(ctx context.Context, userID string) (string, error) {
	raw, err := randomSecret(tokenRandBytes)
	if err != nil {
		return "", fmt.Errorf("generate session token: %w", err)
	}
	token := "crd_ses_" + raw
	now := time.Now().UTC()
	sess := core.Session{
		ID:        NewID(),
		UserID:    userID,
		TokenHash: hashSecret(token),
		ExpiresAt: now.Add(sessionTTL),
		CreatedAt: now,
	}
	if err := s.store.CreateSession(ctx, sess); err != nil {
		return "", err
	}
	return token, nil
}

func hashPassword(password string) (string, error) {
	salt := make([]byte, pbkdf2SaltLen)
	if _, err := rand.Read(salt); err != nil {
		return "", err
	}
	key, err := pbkdf2.Key(sha256.New, password, salt, pbkdf2Iter, pbkdf2KeyLen)
	if err != nil {
		return "", err
	}
	return base64.RawStdEncoding.EncodeToString(salt) + "$" + base64.RawStdEncoding.EncodeToString(key), nil
}

func verifyPassword(password, encoded string) bool {
	saltB64, keyB64, ok := strings.Cut(encoded, "$")
	if !ok {
		return false
	}
	salt, err := base64.RawStdEncoding.DecodeString(saltB64)
	if err != nil {
		return false
	}
	want, err := base64.RawStdEncoding.DecodeString(keyB64)
	if err != nil {
		return false
	}
	got, err := pbkdf2.Key(sha256.New, password, salt, pbkdf2Iter, len(want))
	if err != nil {
		return false
	}
	return subtle.ConstantTimeCompare(got, want) == 1
}

func hashSecret(raw string) string {
	sum := sha256.Sum256([]byte(raw))
	return hex.EncodeToString(sum[:])
}

func randomSecret(n int) (string, error) {
	b := make([]byte, n)
	if _, err := rand.Read(b); err != nil {
		return "", err
	}
	return base64.RawURLEncoding.EncodeToString(b), nil
}

func extractCookie(cookieHeader, name string) string {
	for part := range strings.SplitSeq(cookieHeader, ";") {
		k, v, ok := strings.Cut(strings.TrimSpace(part), "=")
		if ok && k == name {
			return v
		}
	}
	return ""
}
