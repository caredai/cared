package authz

import (
	"context"
	_ "embed"
	"fmt"
	"log/slog"
	"strings"

	pb "github.com/authzed/authzed-go/proto/authzed/api/v1"
	"github.com/authzed/authzed-go/v1"
	"google.golang.org/grpc"
	"google.golang.org/grpc/credentials/insecure"

	"github.com/caredai/cared/libs/core"
)

//go:embed schema.zed
var schemaZed string

// SpiceDB implements core.Authorizer against a live SpiceDB instance using
// libs/authz/schema.zed for permission checks, while layering API token
// (resource scope, permission scopes) intersection on top.
type SpiceDB struct {
	client *authzed.Client
	store  core.Store
	local  *Evaluator
}

type presharedKeyCreds string

func (k presharedKeyCreds) GetRequestMetadata(_ context.Context, _ ...string) (map[string]string, error) {
	return map[string]string{"authorization": "Bearer " + string(k)}, nil
}

func (presharedKeyCreds) RequireTransportSecurity() bool { return false }

// NewSpiceDB connects to SpiceDB, writes schema.zed, and syncs existing
// relationships from the control-plane store.
func NewSpiceDB(ctx context.Context, endpoint, presharedKey string, st core.Store) (*SpiceDB, error) {
	client, err := authzed.NewClient(
		endpoint,
		grpc.WithTransportCredentials(insecure.NewCredentials()),
		grpc.WithPerRPCCredentials(presharedKeyCreds(presharedKey)),
	)
	if err != nil {
		return nil, fmt.Errorf("connect spicedb: %w", err)
	}
	if _, err := client.WriteSchema(ctx, &pb.WriteSchemaRequest{Schema: schemaZed}); err != nil {
		return nil, fmt.Errorf("write spicedb schema: %w", err)
	}
	s := &SpiceDB{
		client: client,
		store:  st,
		local:  NewEvaluator(st),
	}
	if err := s.SyncAll(ctx); err != nil {
		return nil, fmt.Errorf("initial spicedb sync: %w", err)
	}
	return s, nil
}

// SyncAll reconciles all organizations, accounts, memberships and groups from
// the store into SpiceDB relationships.
func (s *SpiceDB) SyncAll(ctx context.Context) error {
	var updates []*pb.RelationshipUpdate

	// Build email -> userID map for resolving group member emails.
	orgs, err := s.store.ListOrganizations(ctx)
	if err != nil {
		return err
	}
	for _, o := range orgs {
		members, err := s.store.ListOrganizationMembers(ctx, o.ID)
		if err != nil {
			return err
		}
		for _, m := range members {
			if m.UserID != "" {
				updates = append(updates, touchRel("organization", o.ID, string(m.Role), "user", m.UserID, ""))
			}
		}
		groups, err := s.store.ListOrganizationGroups(ctx, o.ID)
		if err != nil {
			return err
		}
		for _, g := range groups {
			updates = append(updates, touchRel("group", g.ID, "organization", "organization", o.ID, ""))
			for _, email := range g.MemberEmails {
				if u, err := s.store.GetUserByEmail(ctx, email); err == nil {
					updates = append(updates, touchRel("group", g.ID, "member", "user", u.ID, ""))
				}
			}
			for _, aid := range g.GrantedAccountIDs {
				updates = append(updates, touchRel("account", aid, string(g.AccountRole), "group", g.ID, "membership"))
			}
		}
	}

	accounts, err := s.store.ListAccounts(ctx)
	if err != nil {
		return err
	}
	for _, a := range accounts {
		if a.OrganizationID != "" {
			updates = append(updates, touchRel("account", a.ID, "organization", "organization", a.OrganizationID, ""))
		}
		members, err := s.store.ListAccountMembers(ctx, a.ID)
		if err != nil {
			return err
		}
		for _, m := range members {
			if m.UserID != "" {
				updates = append(updates, touchRel("account", a.ID, string(m.Role), "user", m.UserID, ""))
			}
		}
		groups, err := s.store.ListAccountGroups(ctx, a.ID)
		if err != nil {
			return err
		}
		for _, g := range groups {
			updates = append(updates, touchRel("group", g.ID, "account", "account", a.ID, ""))
			updates = append(updates, touchRel("account", a.ID, string(g.AccountRole), "group", g.ID, "membership"))
			for _, email := range g.MemberEmails {
				if u, err := s.store.GetUserByEmail(ctx, email); err == nil {
					updates = append(updates, touchRel("group", g.ID, "member", "user", u.ID, ""))
				}
			}
		}
	}

	if len(updates) == 0 {
		return nil
	}
	_, err = s.client.WriteRelationships(ctx, &pb.WriteRelationshipsRequest{Updates: updates})
	return err
}

// ClearResource removes all SpiceDB relationships attached to a resource before
// re-syncing (used on role updates, unlinks, and deletions).
func (s *SpiceDB) ClearResource(ctx context.Context, objectType, objectID string) {
	_, err := s.client.DeleteRelationships(ctx, &pb.DeleteRelationshipsRequest{
		RelationshipFilter: &pb.RelationshipFilter{
			ResourceType:       objectType,
			OptionalResourceId: objectID,
		},
	})
	if err != nil {
		slog.Warn("spicedb delete relationships", "type", objectType, "id", objectID, "err", err)
	}
}

func (s *SpiceDB) CheckAccount(ctx context.Context, p core.Principal, accountID, permission, scope string) error {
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
		acct, err := s.store.GetAccount(ctx, accountID)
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
	if p.TokenOwnerType == core.TokenOwnerUser {
		if !tokenMatchesResource(p.ResourceScope, "account:"+accountID) || !tokenHasScope(p.PermissionScopes, scope) {
			return core.ErrForbidden
		}
	}
	if p.UserID == "" {
		return core.ErrForbidden
	}

	return s.checkPermission(ctx, "account", accountID, permission, p.UserID)
}

func (s *SpiceDB) CheckOrganization(ctx context.Context, p core.Principal, orgID, permission, scope string) error {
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
	if p.UserID == "" {
		return core.ErrForbidden
	}

	spicedbPerm := permission
	if spicedbPerm == PermView {
		spicedbPerm = "membership"
	}
	return s.checkPermission(ctx, "organization", orgID, spicedbPerm, p.UserID)
}

func (s *SpiceDB) EffectiveAccountRole(ctx context.Context, p core.Principal, accountID string) (core.AccountRole, bool, bool) {
	return s.local.EffectiveAccountRole(ctx, p, accountID)
}

func (s *SpiceDB) EffectiveOrganizationRole(ctx context.Context, p core.Principal, orgID string) (core.OrganizationRole, bool) {
	return s.local.EffectiveOrganizationRole(ctx, p, orgID)
}

func (s *SpiceDB) checkPermission(ctx context.Context, objectType, objectID, permission, userID string) error {
	resp, err := s.client.CheckPermission(ctx, &pb.CheckPermissionRequest{
		Consistency: &pb.Consistency{
			Requirement: &pb.Consistency_FullyConsistent{FullyConsistent: true},
		},
		Resource:   &pb.ObjectReference{ObjectType: objectType, ObjectId: objectID},
		Permission: permission,
		Subject: &pb.SubjectReference{
			Object: &pb.ObjectReference{ObjectType: "user", ObjectId: strings.TrimSpace(userID)},
		},
	})
	if err != nil {
		return fmt.Errorf("spicedb check permission: %w", err)
	}
	if resp.GetPermissionship() != pb.CheckPermissionResponse_PERMISSIONSHIP_HAS_PERMISSION {
		return core.ErrForbidden
	}
	return nil
}

func touchRel(resType, resID, rel, subType, subID, subRel string) *pb.RelationshipUpdate {
	return &pb.RelationshipUpdate{
		Operation: pb.RelationshipUpdate_OPERATION_TOUCH,
		Relationship: &pb.Relationship{
			Resource: &pb.ObjectReference{ObjectType: resType, ObjectId: resID},
			Relation: rel,
			Subject: &pb.SubjectReference{
				Object:           &pb.ObjectReference{ObjectType: subType, ObjectId: subID},
				OptionalRelation: subRel,
			},
		},
	}
}
