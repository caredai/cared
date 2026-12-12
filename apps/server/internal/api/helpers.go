package api

import (
	"context"
	"errors"
	"net/http"
	"strings"
	"time"

	"connectrpc.com/connect/v2"
	"google.golang.org/protobuf/types/known/timestamppb"

	"github.com/caredai/cared/libs/auth"
	"github.com/caredai/cared/libs/core"
	accountv1 "github.com/caredai/cared/libs/proto/gen/go/cared/account/v1"
	authv1 "github.com/caredai/cared/libs/proto/gen/go/cared/auth/v1"
	organizationv1 "github.com/caredai/cared/libs/proto/gen/go/cared/organization/v1"
)

func requestHTTPHeaders(ctx context.Context) http.Header {
	out := make(http.Header)
	if info, ok := connect.CallInfoForServerContext(ctx); ok && info != nil {
		if rh := info.RequestHeader(); rh != nil {
			for k, vals := range rh.All() {
				out[k] = vals
			}
		}
	}
	return out
}

func addResponseHeader(ctx context.Context, key, val string) {
	if info, ok := connect.CallInfoForServerContext(ctx); ok && info != nil {
		if rh := info.ResponseHeader(); rh != nil {
			rh.Add(key, val)
		}
	}
}

func toConnectError(err error) error {
	if err == nil {
		return nil
	}
	var connectErr *connect.Error
	if errors.As(err, &connectErr) {
		return err
	}
	switch {
	case errors.Is(err, core.ErrUnauthorized):
		return connect.NewError(connect.CodeUnauthenticated, err.Error())
	case errors.Is(err, core.ErrForbidden):
		return connect.NewError(connect.CodePermissionDenied, err.Error())
	case errors.Is(err, core.ErrNotFound):
		return connect.NewError(connect.CodeNotFound, err.Error())
	case errors.Is(err, core.ErrAlreadyExists):
		return connect.NewError(connect.CodeAlreadyExists, err.Error())
	case errors.Is(err, core.ErrInvalidArgument):
		return connect.NewError(connect.CodeInvalidArgument, err.Error())
	case errors.Is(err, core.ErrPreconditionFailed):
		return connect.NewError(connect.CodeFailedPrecondition, err.Error())
	default:
		return connect.NewError(connect.CodeInternal, err.Error())
	}
}

func toProtoUser(u core.User) *authv1.User {
	p := new(authv1.User)
	p.SetId(u.ID)
	p.SetEmail(u.Email)
	p.SetName(u.Name)
	p.SetCreateTime(timestamppb.New(u.CreatedAt))
	return p
}

func toProtoAccountRole(r core.AccountRole) accountv1.AccountRole {
	switch r {
	case core.AccountRoleOwner:
		return accountv1.AccountRole_ACCOUNT_ROLE_OWNER
	case core.AccountRoleAdmin:
		return accountv1.AccountRole_ACCOUNT_ROLE_ADMIN
	case core.AccountRoleBilling:
		return accountv1.AccountRole_ACCOUNT_ROLE_BILLING
	case core.AccountRoleAuditor:
		return accountv1.AccountRole_ACCOUNT_ROLE_AUDITOR
	case core.AccountRoleMember:
		return accountv1.AccountRole_ACCOUNT_ROLE_MEMBER
	default:
		return accountv1.AccountRole_ACCOUNT_ROLE_UNSPECIFIED
	}
}

func fromProtoAccountRole(r accountv1.AccountRole) (core.AccountRole, error) {
	switch r {
	case accountv1.AccountRole_ACCOUNT_ROLE_OWNER:
		return core.AccountRoleOwner, nil
	case accountv1.AccountRole_ACCOUNT_ROLE_ADMIN:
		return core.AccountRoleAdmin, nil
	case accountv1.AccountRole_ACCOUNT_ROLE_BILLING:
		return core.AccountRoleBilling, nil
	case accountv1.AccountRole_ACCOUNT_ROLE_AUDITOR:
		return core.AccountRoleAuditor, nil
	case accountv1.AccountRole_ACCOUNT_ROLE_MEMBER:
		return core.AccountRoleMember, nil
	default:
		return "", core.ErrInvalidArgument
	}
}

func toProtoOrgRole(r core.OrganizationRole) organizationv1.OrganizationRole {
	switch r {
	case core.OrgRoleOwner:
		return organizationv1.OrganizationRole_ORGANIZATION_ROLE_OWNER
	case core.OrgRoleAdmin:
		return organizationv1.OrganizationRole_ORGANIZATION_ROLE_ADMIN
	case core.OrgRoleBilling:
		return organizationv1.OrganizationRole_ORGANIZATION_ROLE_BILLING
	case core.OrgRoleAuditor:
		return organizationv1.OrganizationRole_ORGANIZATION_ROLE_AUDITOR
	case core.OrgRoleMember:
		return organizationv1.OrganizationRole_ORGANIZATION_ROLE_MEMBER
	default:
		return organizationv1.OrganizationRole_ORGANIZATION_ROLE_UNSPECIFIED
	}
}

func fromProtoOrgRole(r organizationv1.OrganizationRole) (core.OrganizationRole, error) {
	switch r {
	case organizationv1.OrganizationRole_ORGANIZATION_ROLE_OWNER:
		return core.OrgRoleOwner, nil
	case organizationv1.OrganizationRole_ORGANIZATION_ROLE_ADMIN:
		return core.OrgRoleAdmin, nil
	case organizationv1.OrganizationRole_ORGANIZATION_ROLE_BILLING:
		return core.OrgRoleBilling, nil
	case organizationv1.OrganizationRole_ORGANIZATION_ROLE_AUDITOR:
		return core.OrgRoleAuditor, nil
	case organizationv1.OrganizationRole_ORGANIZATION_ROLE_MEMBER:
		return core.OrgRoleMember, nil
	default:
		return "", core.ErrInvalidArgument
	}
}

func toProtoBillingMode(m core.BillingMode) accountv1.BillingMode {
	switch m {
	case core.BillingModeOrganization:
		return accountv1.BillingMode_BILLING_MODE_ORGANIZATION
	default:
		return accountv1.BillingMode_BILLING_MODE_STANDALONE
	}
}

func toProtoAccount(a core.Account, orgName string, role core.AccountRole, inherited bool) *accountv1.Account {
	p := new(accountv1.Account)
	p.SetId(a.ID)
	p.SetName(a.Name)
	p.SetOrganizationId(a.OrganizationID)
	p.SetOrganizationName(orgName)
	p.SetPlan(a.Plan)
	p.SetBillingMode(toProtoBillingMode(a.BillingMode))
	if a.Tags != nil {
		p.SetTags(a.Tags)
	}
	p.SetEnforceTwoFactor(a.EnforceTwoFactor)
	p.SetCallerRole(toProtoAccountRole(role))
	p.SetInheritedFromOrganization(inherited)
	p.SetCreateTime(timestamppb.New(a.CreatedAt))
	return p
}

func toProtoAccountMember(m core.AccountMember) *accountv1.AccountMember {
	p := new(accountv1.AccountMember)
	p.SetId(m.ID)
	p.SetAccountId(m.AccountID)
	p.SetUserId(m.UserID)
	p.SetEmail(m.Email)
	p.SetName(m.Name)
	p.SetRole(toProtoAccountRole(m.Role))
	p.SetStatus(m.Status)
	p.SetCreateTime(timestamppb.New(m.CreatedAt))
	return p
}

func toProtoAccountGroup(g core.Group) *accountv1.AccountGroup {
	p := new(accountv1.AccountGroup)
	p.SetId(g.ID)
	p.SetAccountId(g.AccountID)
	p.SetName(g.Name)
	p.SetDescription(g.Description)
	p.SetRole(toProtoAccountRole(g.AccountRole))
	p.SetMemberEmails(g.MemberEmails)
	p.SetCreateTime(timestamppb.New(g.CreatedAt))
	return p
}

func toProtoToken(t core.APIToken) *accountv1.ApiToken {
	p := new(accountv1.ApiToken)
	p.SetId(t.ID)
	p.SetName(t.Name)
	p.SetOwnerType(string(t.OwnerType))
	p.SetOwnerId(t.OwnerID)
	p.SetPrefix(t.Prefix)
	p.SetResourceScope(t.ResourceScope)
	p.SetPermissionScopes(t.PermissionScopes)
	if t.ExpiresAt != nil {
		p.SetExpireTime(timestamppb.New(*t.ExpiresAt))
	}
	p.SetCreateTime(timestamppb.New(t.CreatedAt))
	return p
}

func toProtoAuditEntry(e core.AuditLogEntry) *accountv1.AuditLogEntry {
	p := new(accountv1.AuditLogEntry)
	p.SetId(e.ID)
	p.SetAccountId(e.AccountID)
	p.SetOrganizationId(e.OrganizationID)
	p.SetActor(e.Actor)
	p.SetAction(e.Action)
	p.SetTarget(e.Target)
	p.SetCreateTime(timestamppb.New(e.CreatedAt))
	return p
}

func toProtoOrganization(o core.Organization, accountCount int, role core.OrganizationRole) *organizationv1.Organization {
	p := new(organizationv1.Organization)
	p.SetId(o.ID)
	p.SetName(o.Name)
	p.SetPlan(o.Plan)
	p.SetEnforceTwoFactor(o.EnforceTwoFactor)
	p.SetVerifiedDomain(o.VerifiedDomain)
	p.SetAccountCount(int32(accountCount))
	p.SetCallerRole(toProtoOrgRole(role))
	p.SetCreateTime(timestamppb.New(o.CreatedAt))
	return p
}

func toProtoOrgMember(m core.OrganizationMember) *organizationv1.OrganizationMember {
	p := new(organizationv1.OrganizationMember)
	p.SetId(m.ID)
	p.SetOrganizationId(m.OrganizationID)
	p.SetUserId(m.UserID)
	p.SetEmail(m.Email)
	p.SetName(m.Name)
	p.SetRole(toProtoOrgRole(m.Role))
	p.SetStatus(m.Status)
	p.SetCreateTime(timestamppb.New(m.CreatedAt))
	return p
}

func toProtoOrgGroup(g core.Group) *organizationv1.OrganizationGroup {
	p := new(organizationv1.OrganizationGroup)
	p.SetId(g.ID)
	p.SetOrganizationId(g.OrganizationID)
	p.SetName(g.Name)
	p.SetDescription(g.Description)
	p.SetMemberEmails(g.MemberEmails)
	p.SetGrantedAccountIds(g.GrantedAccountIDs)
	p.SetGrantedAccountRole(toProtoAccountRole(g.AccountRole))
	p.SetCreateTime(timestamppb.New(g.CreatedAt))
	return p
}

type relationshipSyncer interface {
	SyncAll(ctx context.Context) error
	ClearResource(ctx context.Context, objectType, objectID string)
}

func syncAuthz(ctx context.Context, az core.Authorizer, clearType, clearID string) {
	s, ok := az.(relationshipSyncer)
	if !ok {
		return
	}
	if clearType != "" && clearID != "" {
		s.ClearResource(ctx, clearType, clearID)
	}
	_ = s.SyncAll(ctx)
}

func recordAudit(ctx context.Context, st core.Store, accountID, orgID string, p core.Principal, action, target string) {
	_ = st.AppendAuditLog(ctx, core.AuditLogEntry{
		ID:             auth.NewID(),
		AccountID:      accountID,
		OrganizationID: orgID,
		Actor:          p.ActorLabel(),
		Action:         action,
		Target:         target,
		CreatedAt:      time.Now().UTC(),
	})
}

func cleanEmails(in []string) []string {
	var out []string
	seen := make(map[string]struct{}, len(in))
	for _, raw := range in {
		e := strings.ToLower(strings.TrimSpace(raw))
		if e == "" {
			continue
		}
		if _, ok := seen[e]; ok {
			continue
		}
		seen[e] = struct{}{}
		out = append(out, e)
	}
	return out
}

// WithCORS wraps an HTTP handler with permissive local-development CORS headers
// supporting credentialed Connect and REST requests from the web console.
func WithCORS(allowedOrigins []string, next http.Handler) http.Handler {
	allowed := make(map[string]struct{}, len(allowedOrigins))
	for _, o := range allowedOrigins {
		allowed[strings.TrimSpace(o)] = struct{}{}
	}
	return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		origin := r.Header.Get("Origin")
		if origin != "" {
			if _, ok := allowed[origin]; ok || len(allowed) == 0 {
				w.Header().Set("Access-Control-Allow-Origin", origin)
				w.Header().Set("Access-Control-Allow-Credentials", "true")
				w.Header().Set("Vary", "Origin")
				w.Header().Set("Access-Control-Allow-Methods", "GET, POST, PUT, PATCH, DELETE, OPTIONS")
				w.Header().Set("Access-Control-Allow-Headers", "Content-Type, Authorization, Connect-Protocol-Version, Connect-Timeout-Ms, X-Grpc-Web, X-User-Agent")
				w.Header().Set("Access-Control-Expose-Headers", "Grpc-Status, Grpc-Message, Connect-Error-Code")
			}
		}
		if r.Method == http.MethodOptions {
			w.WriteHeader(http.StatusNoContent)
			return
		}
		next.ServeHTTP(w, r)
	})
}
