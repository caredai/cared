package api_test

import (
	"context"
	"net/http"
	"net/http/httptest"
	"testing"

	"connectrpc.com/connect/v2"
	"connectrpc.com/connect/v2/connecthttp"

	"github.com/caredai/cared/apps/server/internal/api"
	"github.com/caredai/cared/libs/auth"
	"github.com/caredai/cared/libs/authz"
	accountv1 "github.com/caredai/cared/libs/proto/gen/go/cared/account/v1"
	"github.com/caredai/cared/libs/proto/gen/go/cared/account/v1/accountv1connect"
	authv1 "github.com/caredai/cared/libs/proto/gen/go/cared/auth/v1"
	"github.com/caredai/cared/libs/proto/gen/go/cared/auth/v1/authv1connect"
	organizationv1 "github.com/caredai/cared/libs/proto/gen/go/cared/organization/v1"
	"github.com/caredai/cared/libs/proto/gen/go/cared/organization/v1/organizationv1connect"
	"github.com/caredai/cared/libs/store"
)

func TestEndToEndAuthAccountAndOrgFlow(t *testing.T) {
	st := store.NewMemoryStore()
	authSvc := auth.NewService(st)
	az := authz.NewEvaluator(st)

	srv := connect.NewServer()
	authv1connect.RegisterAuthServiceHandler(srv, api.NewAuthHandler(authSvc, az, st))
	accountv1connect.RegisterAccountServiceHandler(srv, api.NewAccountHandler(authSvc, az, st))
	organizationv1connect.RegisterOrganizationServiceHandler(srv, api.NewOrganizationHandler(authSvc, az, st))

	mux := http.NewServeMux()
	connecthttp.Mount(mux, srv)
	ts := httptest.NewServer(mux)
	defer ts.Close()

	client := connect.NewClient(connecthttp.NewTransport(ts.Client(), ts.URL))
	authClient := authv1connect.NewAuthServiceClient(client)
	acctClient := accountv1connect.NewAccountServiceClient(client)
	orgClient := organizationv1connect.NewOrganizationServiceClient(client)

	// 1. SignUp creates a user and 1 standalone account (no organization).
	signUpCtx, signUpCall := connect.NewClientContext(context.Background())
	signUpReq := new(authv1.SignUpRequest)
	signUpReq.SetEmail("alice@example.com")
	signUpReq.SetPassword("password123")
	signUpReq.SetName("Alice")
	signUpRes, err := authClient.SignUp(signUpCtx, signUpReq)
	if err != nil {
		t.Fatalf("SignUp failed: %v", err)
	}
	if signUpRes.GetDefaultAccountId() == "" {
		t.Fatal("expected default standalone account ID")
	}
	cookie := signUpCall.ResponseHeader().Get("Set-Cookie")
	if cookie == "" {
		t.Fatal("expected Set-Cookie header from SignUp")
	}

	authedCtx := func() context.Context {
		ctx, info := connect.NewClientContext(context.Background())
		info.RequestHeader().Set("Cookie", cookie)
		return ctx
	}

	// 2. GetSession reports authenticated.
	sessRes, err := authClient.GetSession(authedCtx(), new(authv1.GetSessionRequest))
	if err != nil || !sessRes.GetAuthenticated() {
		t.Fatalf("expected authenticated session, err=%v", err)
	}

	// 3. ListAccounts returns the 1 standalone account.
	listRes, err := acctClient.ListAccounts(authedCtx(), new(accountv1.ListAccountsRequest))
	if err != nil {
		t.Fatalf("ListAccounts failed: %v", err)
	}
	if len(listRes.GetAccounts()) != 1 || listRes.GetAccounts()[0].GetOrganizationId() != "" {
		t.Fatalf("expected 1 standalone account, got %d", len(listRes.GetAccounts()))
	}

	// 4. Create an optional organization and link the standalone account into it.
	createOrgReq := new(organizationv1.CreateOrganizationRequest)
	createOrgReq.SetName("Acme Inc")
	orgRes, err := orgClient.CreateOrganization(authedCtx(), createOrgReq)
	if err != nil {
		t.Fatalf("CreateOrganization failed: %v", err)
	}
	orgID := orgRes.GetOrganization().GetId()

	linkReq := new(organizationv1.LinkAccountRequest)
	linkReq.SetOrganizationId(orgID)
	linkReq.SetAccountId(signUpRes.GetDefaultAccountId())
	linkedRes, err := orgClient.LinkAccount(authedCtx(), linkReq)
	if err != nil {
		t.Fatalf("LinkAccount failed: %v", err)
	}
	if linkedRes.GetAccount().GetBillingMode() != accountv1.BillingMode_BILLING_MODE_ORGANIZATION {
		t.Fatalf("expected consolidated organization billing mode after linking")
	}

	// 5. Mint a read-only account token and verify scope intersection blocks writes.
	tokReq := new(accountv1.CreateAccountTokenRequest)
	tokReq.SetAccountId(signUpRes.GetDefaultAccountId())
	tokReq.SetName("RO Token")
	tokReq.SetPermissionScopes([]string{"accounts:read"})
	tokRes, err := acctClient.CreateAccountToken(authedCtx(), tokReq)
	if err != nil || tokRes.GetSecret() == "" {
		t.Fatalf("CreateAccountToken failed: %v", err)
	}

	tokenCtx := func() context.Context {
		ctx, info := connect.NewClientContext(context.Background())
		info.RequestHeader().Set("Authorization", "Bearer "+tokRes.GetSecret())
		return ctx
	}

	getAcctReq := new(accountv1.GetAccountRequest)
	getAcctReq.SetAccountId(signUpRes.GetDefaultAccountId())
	if _, err := acctClient.GetAccount(tokenCtx(), getAcctReq); err != nil {
		t.Fatalf("expected read-only account token to read account: %v", err)
	}
	updAcctReq := new(accountv1.UpdateAccountRequest)
	updAcctReq.SetAccountId(signUpRes.GetDefaultAccountId())
	updAcctReq.SetName("Should Fail")
	if _, err := acctClient.UpdateAccount(tokenCtx(), updAcctReq); err == nil {
		t.Fatal("expected read-only account token to be denied on write")
	}
}
