package store

import (
	"cmp"
	"context"
	"maps"
	"slices"
	"strings"
	"sync"

	"github.com/caredai/cared/libs/core"
)

// MemoryStore is an in-memory implementation of core.Store for local
// development and unit tests.
type MemoryStore struct {
	mu           sync.RWMutex
	users        map[string]core.User
	usersByEmail map[string]string
	sessions     map[string]core.Session // keyed by token hash
	accounts     map[string]core.Account
	acctMembers  map[string]map[string]core.AccountMember // accountID -> memberID -> member
	orgs         map[string]core.Organization
	orgMembers   map[string]map[string]core.OrganizationMember // orgID -> memberID -> member
	groups       map[string]core.Group
	tokens       map[string]core.APIToken // keyed by token ID
	tokensByHash map[string]string        // secret hash -> token ID
	auditLogs    []core.AuditLogEntry
}

// NewMemoryStore creates an empty in-memory store.
func NewMemoryStore() *MemoryStore {
	return &MemoryStore{
		users:        make(map[string]core.User),
		usersByEmail: make(map[string]string),
		sessions:     make(map[string]core.Session),
		accounts:     make(map[string]core.Account),
		acctMembers:  make(map[string]map[string]core.AccountMember),
		orgs:         make(map[string]core.Organization),
		orgMembers:   make(map[string]map[string]core.OrganizationMember),
		groups:       make(map[string]core.Group),
		tokens:       make(map[string]core.APIToken),
		tokensByHash: make(map[string]string),
	}
}

func normEmail(email string) string {
	return strings.ToLower(strings.TrimSpace(email))
}

func cloneAccount(a core.Account) core.Account {
	if a.Tags != nil {
		a.Tags = maps.Clone(a.Tags)
	}
	return a
}

func cloneGroup(g core.Group) core.Group {
	g.MemberEmails = slices.Clone(g.MemberEmails)
	g.GrantedAccountIDs = slices.Clone(g.GrantedAccountIDs)
	return g
}

func cloneToken(t core.APIToken) core.APIToken {
	t.PermissionScopes = slices.Clone(t.PermissionScopes)
	if t.ExpiresAt != nil {
		cp := *t.ExpiresAt
		t.ExpiresAt = &cp
	}
	return t
}

func (s *MemoryStore) CreateUser(_ context.Context, u core.User) error {
	s.mu.Lock()
	defer s.mu.Unlock()
	email := normEmail(u.Email)
	if _, exists := s.usersByEmail[email]; exists {
		return core.ErrAlreadyExists
	}
	u.Email = email
	s.users[u.ID] = u
	s.usersByEmail[email] = u.ID
	return nil
}

func (s *MemoryStore) GetUserByID(_ context.Context, id string) (core.User, error) {
	s.mu.RLock()
	defer s.mu.RUnlock()
	u, ok := s.users[id]
	if !ok {
		return core.User{}, core.ErrNotFound
	}
	return u, nil
}

func (s *MemoryStore) GetUserByEmail(_ context.Context, email string) (core.User, error) {
	s.mu.RLock()
	defer s.mu.RUnlock()
	id, ok := s.usersByEmail[normEmail(email)]
	if !ok {
		return core.User{}, core.ErrNotFound
	}
	return s.users[id], nil
}

func (s *MemoryStore) CreateSession(_ context.Context, sess core.Session) error {
	s.mu.Lock()
	defer s.mu.Unlock()
	s.sessions[sess.TokenHash] = sess
	return nil
}

func (s *MemoryStore) GetSessionByHash(_ context.Context, hash string) (core.Session, error) {
	s.mu.RLock()
	defer s.mu.RUnlock()
	sess, ok := s.sessions[hash]
	if !ok {
		return core.Session{}, core.ErrNotFound
	}
	return sess, nil
}

func (s *MemoryStore) DeleteSessionByHash(_ context.Context, hash string) error {
	s.mu.Lock()
	defer s.mu.Unlock()
	delete(s.sessions, hash)
	return nil
}

func (s *MemoryStore) CreateAccount(_ context.Context, a core.Account) error {
	s.mu.Lock()
	defer s.mu.Unlock()
	if _, exists := s.accounts[a.ID]; exists {
		return core.ErrAlreadyExists
	}
	s.accounts[a.ID] = cloneAccount(a)
	return nil
}

func (s *MemoryStore) GetAccount(_ context.Context, id string) (core.Account, error) {
	s.mu.RLock()
	defer s.mu.RUnlock()
	a, ok := s.accounts[id]
	if !ok {
		return core.Account{}, core.ErrNotFound
	}
	return cloneAccount(a), nil
}

func (s *MemoryStore) ListAccounts(_ context.Context) ([]core.Account, error) {
	s.mu.RLock()
	defer s.mu.RUnlock()
	out := make([]core.Account, 0, len(s.accounts))
	for _, a := range s.accounts {
		out = append(out, cloneAccount(a))
	}
	slices.SortFunc(out, func(a, b core.Account) int {
		return cmp.Compare(a.CreatedAt.UnixNano(), b.CreatedAt.UnixNano())
	})
	return out, nil
}

func (s *MemoryStore) ListAccountsByOrganization(_ context.Context, orgID string) ([]core.Account, error) {
	s.mu.RLock()
	defer s.mu.RUnlock()
	var out []core.Account
	for _, a := range s.accounts {
		if a.OrganizationID == orgID {
			out = append(out, cloneAccount(a))
		}
	}
	slices.SortFunc(out, func(a, b core.Account) int {
		return cmp.Compare(a.CreatedAt.UnixNano(), b.CreatedAt.UnixNano())
	})
	return out, nil
}

func (s *MemoryStore) UpdateAccount(_ context.Context, a core.Account) error {
	s.mu.Lock()
	defer s.mu.Unlock()
	if _, ok := s.accounts[a.ID]; !ok {
		return core.ErrNotFound
	}
	s.accounts[a.ID] = cloneAccount(a)
	return nil
}

func (s *MemoryStore) DeleteAccount(_ context.Context, id string) error {
	s.mu.Lock()
	defer s.mu.Unlock()
	if _, ok := s.accounts[id]; !ok {
		return core.ErrNotFound
	}
	delete(s.accounts, id)
	delete(s.acctMembers, id)
	for gid, g := range s.groups {
		if g.Scope == core.GroupScopeAccount && g.AccountID == id {
			delete(s.groups, gid)
		}
	}
	for tid, t := range s.tokens {
		if t.OwnerType == core.TokenOwnerAccount && t.OwnerID == id {
			delete(s.tokensByHash, t.SecretHash)
			delete(s.tokens, tid)
		}
	}
	return nil
}

func (s *MemoryStore) CreateAccountMember(_ context.Context, m core.AccountMember) error {
	s.mu.Lock()
	defer s.mu.Unlock()
	m.Email = normEmail(m.Email)
	members := s.acctMembers[m.AccountID]
	if members == nil {
		members = make(map[string]core.AccountMember)
		s.acctMembers[m.AccountID] = members
	}
	for _, existing := range members {
		if existing.Email == m.Email {
			return core.ErrAlreadyExists
		}
	}
	members[m.ID] = m
	return nil
}

func (s *MemoryStore) GetAccountMember(_ context.Context, accountID, memberID string) (core.AccountMember, error) {
	s.mu.RLock()
	defer s.mu.RUnlock()
	m, ok := s.acctMembers[accountID][memberID]
	if !ok {
		return core.AccountMember{}, core.ErrNotFound
	}
	return m, nil
}

func (s *MemoryStore) ListAccountMembers(_ context.Context, accountID string) ([]core.AccountMember, error) {
	s.mu.RLock()
	defer s.mu.RUnlock()
	members := s.acctMembers[accountID]
	out := make([]core.AccountMember, 0, len(members))
	for _, m := range members {
		out = append(out, m)
	}
	slices.SortFunc(out, func(a, b core.AccountMember) int {
		return cmp.Compare(a.CreatedAt.UnixNano(), b.CreatedAt.UnixNano())
	})
	return out, nil
}

func (s *MemoryStore) UpdateAccountMember(_ context.Context, m core.AccountMember) error {
	s.mu.Lock()
	defer s.mu.Unlock()
	if _, ok := s.acctMembers[m.AccountID][m.ID]; !ok {
		return core.ErrNotFound
	}
	s.acctMembers[m.AccountID][m.ID] = m
	return nil
}

func (s *MemoryStore) DeleteAccountMember(_ context.Context, accountID, memberID string) error {
	s.mu.Lock()
	defer s.mu.Unlock()
	if _, ok := s.acctMembers[accountID][memberID]; !ok {
		return core.ErrNotFound
	}
	delete(s.acctMembers[accountID], memberID)
	return nil
}

func (s *MemoryStore) BindPendingMemberships(_ context.Context, email, userID, name string) error {
	s.mu.Lock()
	defer s.mu.Unlock()
	target := normEmail(email)
	for aid, members := range s.acctMembers {
		for mid, m := range members {
			if m.Email == target && m.UserID == "" {
				m.UserID = userID
				m.Name = name
				m.Status = "active"
				s.acctMembers[aid][mid] = m
			}
		}
	}
	for oid, members := range s.orgMembers {
		for mid, m := range members {
			if m.Email == target && m.UserID == "" {
				m.UserID = userID
				m.Name = name
				m.Status = "active"
				s.orgMembers[oid][mid] = m
			}
		}
	}
	return nil
}

func (s *MemoryStore) CreateOrganization(_ context.Context, o core.Organization) error {
	s.mu.Lock()
	defer s.mu.Unlock()
	if _, exists := s.orgs[o.ID]; exists {
		return core.ErrAlreadyExists
	}
	s.orgs[o.ID] = o
	return nil
}

func (s *MemoryStore) GetOrganization(_ context.Context, id string) (core.Organization, error) {
	s.mu.RLock()
	defer s.mu.RUnlock()
	o, ok := s.orgs[id]
	if !ok {
		return core.Organization{}, core.ErrNotFound
	}
	return o, nil
}

func (s *MemoryStore) ListOrganizations(_ context.Context) ([]core.Organization, error) {
	s.mu.RLock()
	defer s.mu.RUnlock()
	out := make([]core.Organization, 0, len(s.orgs))
	for _, o := range s.orgs {
		out = append(out, o)
	}
	slices.SortFunc(out, func(a, b core.Organization) int {
		return cmp.Compare(a.CreatedAt.UnixNano(), b.CreatedAt.UnixNano())
	})
	return out, nil
}

func (s *MemoryStore) UpdateOrganization(_ context.Context, o core.Organization) error {
	s.mu.Lock()
	defer s.mu.Unlock()
	if _, ok := s.orgs[o.ID]; !ok {
		return core.ErrNotFound
	}
	s.orgs[o.ID] = o
	return nil
}

func (s *MemoryStore) DeleteOrganization(_ context.Context, id string) error {
	s.mu.Lock()
	defer s.mu.Unlock()
	if _, ok := s.orgs[id]; !ok {
		return core.ErrNotFound
	}
	delete(s.orgs, id)
	delete(s.orgMembers, id)
	for gid, g := range s.groups {
		if g.Scope == core.GroupScopeOrganization && g.OrganizationID == id {
			delete(s.groups, gid)
		}
	}
	for tid, t := range s.tokens {
		if t.OwnerType == core.TokenOwnerOrganization && t.OwnerID == id {
			delete(s.tokensByHash, t.SecretHash)
			delete(s.tokens, tid)
		}
	}
	return nil
}

func (s *MemoryStore) CreateOrganizationMember(_ context.Context, m core.OrganizationMember) error {
	s.mu.Lock()
	defer s.mu.Unlock()
	m.Email = normEmail(m.Email)
	members := s.orgMembers[m.OrganizationID]
	if members == nil {
		members = make(map[string]core.OrganizationMember)
		s.orgMembers[m.OrganizationID] = members
	}
	for _, existing := range members {
		if existing.Email == m.Email {
			return core.ErrAlreadyExists
		}
	}
	members[m.ID] = m
	return nil
}

func (s *MemoryStore) GetOrganizationMember(_ context.Context, orgID, memberID string) (core.OrganizationMember, error) {
	s.mu.RLock()
	defer s.mu.RUnlock()
	m, ok := s.orgMembers[orgID][memberID]
	if !ok {
		return core.OrganizationMember{}, core.ErrNotFound
	}
	return m, nil
}

func (s *MemoryStore) ListOrganizationMembers(_ context.Context, orgID string) ([]core.OrganizationMember, error) {
	s.mu.RLock()
	defer s.mu.RUnlock()
	members := s.orgMembers[orgID]
	out := make([]core.OrganizationMember, 0, len(members))
	for _, m := range members {
		out = append(out, m)
	}
	slices.SortFunc(out, func(a, b core.OrganizationMember) int {
		return cmp.Compare(a.CreatedAt.UnixNano(), b.CreatedAt.UnixNano())
	})
	return out, nil
}

func (s *MemoryStore) UpdateOrganizationMember(_ context.Context, m core.OrganizationMember) error {
	s.mu.Lock()
	defer s.mu.Unlock()
	if _, ok := s.orgMembers[m.OrganizationID][m.ID]; !ok {
		return core.ErrNotFound
	}
	s.orgMembers[m.OrganizationID][m.ID] = m
	return nil
}

func (s *MemoryStore) DeleteOrganizationMember(_ context.Context, orgID, memberID string) error {
	s.mu.Lock()
	defer s.mu.Unlock()
	if _, ok := s.orgMembers[orgID][memberID]; !ok {
		return core.ErrNotFound
	}
	delete(s.orgMembers[orgID], memberID)
	return nil
}

func (s *MemoryStore) CreateGroup(_ context.Context, g core.Group) error {
	s.mu.Lock()
	defer s.mu.Unlock()
	s.groups[g.ID] = cloneGroup(g)
	return nil
}

func (s *MemoryStore) GetGroup(_ context.Context, id string) (core.Group, error) {
	s.mu.RLock()
	defer s.mu.RUnlock()
	g, ok := s.groups[id]
	if !ok {
		return core.Group{}, core.ErrNotFound
	}
	return cloneGroup(g), nil
}

func (s *MemoryStore) ListAccountGroups(_ context.Context, accountID string) ([]core.Group, error) {
	s.mu.RLock()
	defer s.mu.RUnlock()
	var out []core.Group
	for _, g := range s.groups {
		if g.Scope == core.GroupScopeAccount && g.AccountID == accountID {
			out = append(out, cloneGroup(g))
		}
	}
	slices.SortFunc(out, func(a, b core.Group) int {
		return cmp.Compare(a.CreatedAt.UnixNano(), b.CreatedAt.UnixNano())
	})
	return out, nil
}

func (s *MemoryStore) ListOrganizationGroups(_ context.Context, orgID string) ([]core.Group, error) {
	s.mu.RLock()
	defer s.mu.RUnlock()
	var out []core.Group
	for _, g := range s.groups {
		if g.Scope == core.GroupScopeOrganization && g.OrganizationID == orgID {
			out = append(out, cloneGroup(g))
		}
	}
	slices.SortFunc(out, func(a, b core.Group) int {
		return cmp.Compare(a.CreatedAt.UnixNano(), b.CreatedAt.UnixNano())
	})
	return out, nil
}

func (s *MemoryStore) UpdateGroup(_ context.Context, g core.Group) error {
	s.mu.Lock()
	defer s.mu.Unlock()
	if _, ok := s.groups[g.ID]; !ok {
		return core.ErrNotFound
	}
	s.groups[g.ID] = cloneGroup(g)
	return nil
}

func (s *MemoryStore) DeleteGroup(_ context.Context, id string) error {
	s.mu.Lock()
	defer s.mu.Unlock()
	if _, ok := s.groups[id]; !ok {
		return core.ErrNotFound
	}
	delete(s.groups, id)
	return nil
}

func (s *MemoryStore) CreateAPIToken(_ context.Context, t core.APIToken) error {
	s.mu.Lock()
	defer s.mu.Unlock()
	s.tokens[t.ID] = cloneToken(t)
	s.tokensByHash[t.SecretHash] = t.ID
	return nil
}

func (s *MemoryStore) GetAPITokenByHash(_ context.Context, hash string) (core.APIToken, error) {
	s.mu.RLock()
	defer s.mu.RUnlock()
	id, ok := s.tokensByHash[hash]
	if !ok {
		return core.APIToken{}, core.ErrNotFound
	}
	return cloneToken(s.tokens[id]), nil
}

func (s *MemoryStore) ListAPITokens(_ context.Context, ownerType core.TokenOwnerType, ownerID string) ([]core.APIToken, error) {
	s.mu.RLock()
	defer s.mu.RUnlock()
	var out []core.APIToken
	for _, t := range s.tokens {
		if t.OwnerType == ownerType && t.OwnerID == ownerID {
			out = append(out, cloneToken(t))
		}
	}
	slices.SortFunc(out, func(a, b core.APIToken) int {
		return cmp.Compare(b.CreatedAt.UnixNano(), a.CreatedAt.UnixNano())
	})
	return out, nil
}

func (s *MemoryStore) DeleteAPIToken(_ context.Context, ownerType core.TokenOwnerType, ownerID, tokenID string) error {
	s.mu.Lock()
	defer s.mu.Unlock()
	t, ok := s.tokens[tokenID]
	if !ok || t.OwnerType != ownerType || t.OwnerID != ownerID {
		return core.ErrNotFound
	}
	delete(s.tokensByHash, t.SecretHash)
	delete(s.tokens, tokenID)
	return nil
}

func (s *MemoryStore) AppendAuditLog(_ context.Context, e core.AuditLogEntry) error {
	s.mu.Lock()
	defer s.mu.Unlock()
	s.auditLogs = append(s.auditLogs, e)
	return nil
}

func (s *MemoryStore) ListAccountAuditLogs(_ context.Context, accountID string) ([]core.AuditLogEntry, error) {
	s.mu.RLock()
	defer s.mu.RUnlock()
	var out []core.AuditLogEntry
	for i := len(s.auditLogs) - 1; i >= 0; i-- {
		if s.auditLogs[i].AccountID == accountID {
			out = append(out, s.auditLogs[i])
		}
	}
	return out, nil
}

func (s *MemoryStore) ListOrganizationAuditLogs(_ context.Context, orgID string) ([]core.AuditLogEntry, error) {
	s.mu.RLock()
	defer s.mu.RUnlock()
	var out []core.AuditLogEntry
	for i := len(s.auditLogs) - 1; i >= 0; i-- {
		if s.auditLogs[i].OrganizationID == orgID {
			out = append(out, s.auditLogs[i])
		}
	}
	return out, nil
}
