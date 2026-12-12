package api

import (
	"context"

	"github.com/caredai/cared/libs/auth"
	"github.com/caredai/cared/libs/core"
	authv1 "github.com/caredai/cared/libs/proto/gen/go/cared/auth/v1"
)

// AuthHandler implements cared.auth.v1.AuthService.
type AuthHandler struct {
	auth  *auth.Service
	authz core.Authorizer
	store core.Store
}

// NewAuthHandler creates a new AuthService handler.
func NewAuthHandler(authSvc *auth.Service, az core.Authorizer, st core.Store) *AuthHandler {
	return &AuthHandler{auth: authSvc, authz: az, store: st}
}

func (h *AuthHandler) SignUp(ctx context.Context, req *authv1.SignUpRequest) (*authv1.SignUpResponse, error) {
	user, account, token, err := h.auth.SignUp(ctx, req.GetEmail(), req.GetPassword(), req.GetName())
	if err != nil {
		return nil, toConnectError(err)
	}
	syncAuthz(ctx, h.authz, "", "")
	addResponseHeader(ctx, "Set-Cookie", auth.SessionCookieHeader(token, false))
	res := new(authv1.SignUpResponse)
	res.SetUser(toProtoUser(user))
	res.SetDefaultAccountId(account.ID)
	return res, nil
}

func (h *AuthHandler) SignIn(ctx context.Context, req *authv1.SignInRequest) (*authv1.SignInResponse, error) {
	user, token, err := h.auth.SignIn(ctx, req.GetEmail(), req.GetPassword())
	if err != nil {
		return nil, toConnectError(err)
	}
	addResponseHeader(ctx, "Set-Cookie", auth.SessionCookieHeader(token, false))
	res := new(authv1.SignInResponse)
	res.SetUser(toProtoUser(user))
	return res, nil
}

func (h *AuthHandler) SignOut(ctx context.Context, _ *authv1.SignOutRequest) (*authv1.SignOutResponse, error) {
	raw := auth.ExtractSessionToken(requestHTTPHeaders(ctx))
	_ = h.auth.SignOut(ctx, raw)
	addResponseHeader(ctx, "Set-Cookie", auth.SessionCookieHeader("", true))
	return new(authv1.SignOutResponse), nil
}

func (h *AuthHandler) GetSession(ctx context.Context, _ *authv1.GetSessionRequest) (*authv1.GetSessionResponse, error) {
	res := new(authv1.GetSessionResponse)
	p, err := h.auth.AuthenticateHeaders(ctx, requestHTTPHeaders(ctx))
	if err != nil || p.UserID == "" {
		res.SetAuthenticated(false)
		return res, nil
	}
	user, err := h.store.GetUserByID(ctx, p.UserID)
	if err != nil {
		res.SetAuthenticated(false)
		return res, nil
	}
	res.SetAuthenticated(true)
	res.SetUser(toProtoUser(user))
	return res, nil
}
