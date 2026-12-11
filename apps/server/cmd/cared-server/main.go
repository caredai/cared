// Command cared-server runs the control plane: the Connect/REST API,
// authentication, accounts, organizations, permissions and audit logs.
package main

import (
	"context"
	"errors"
	"log/slog"
	"net/http"
	"os"
	"os/signal"
	"strings"
	"syscall"
	"time"

	"connectrpc.com/connect/v2"
	"connectrpc.com/connect/v2/connecthttp"
	"connectrpc.com/vanguard"

	"github.com/caredai/cared/apps/server/internal/api"
	"github.com/caredai/cared/libs/auth"
	"github.com/caredai/cared/libs/authz"
	"github.com/caredai/cared/libs/proto/gen/go/cared/account/v1/accountv1connect"
	"github.com/caredai/cared/libs/proto/gen/go/cared/auth/v1/authv1connect"
	"github.com/caredai/cared/libs/proto/gen/go/cared/organization/v1/organizationv1connect"
	"github.com/caredai/cared/libs/proto/gen/go/cared/project/v1/projectv1connect"
	"github.com/caredai/cared/libs/store"
)

func main() {
	if err := run(); err != nil {
		slog.Error("cared-server", "err", err)
		os.Exit(1)
	}
}

func run() error {
	ctx, stop := signal.NotifyContext(context.Background(), os.Interrupt, syscall.SIGTERM)
	defer stop()

	st := store.NewMemoryStore()
	authSvc := auth.NewService(st)
	az := authz.NewEvaluator(st)

	if os.Getenv("CARED_SEED_DEMO") != "0" {
		api.SeedDemo(ctx, authSvc, st)
	}

	// One connect.Server serves Connect, gRPC and gRPC-Web under
	// /<package>.<Service>/, and REST/JSON (from the google.api.http
	// annotations) under /v1/.
	server := connect.NewServer()
	authv1connect.RegisterAuthServiceHandler(server, api.NewAuthHandler(authSvc, st))
	accountv1connect.RegisterAccountServiceHandler(server, api.NewAccountHandler(authSvc, az, st))
	organizationv1connect.RegisterOrganizationServiceHandler(server, api.NewOrganizationHandler(authSvc, az, st))
	projectv1connect.RegisterProjectServiceHandler(server, projectv1connect.UnimplementedProjectServiceHandler{})

	mux := http.NewServeMux()
	connecthttp.Mount(mux, server)
	rest := http.NewServeMux()
	if err := vanguard.Mount(rest, server); err != nil {
		return err
	}
	mux.Handle("/v1/", rest)
	mux.HandleFunc("GET /healthz", func(w http.ResponseWriter, _ *http.Request) { w.WriteHeader(http.StatusNoContent) })

	origins := []string{"http://localhost:3000", "http://127.0.0.1:3000"}
	if extra := os.Getenv("CARED_CORS_ORIGINS"); extra != "" {
		origins = strings.Split(extra, ",")
	}
	handler := api.WithCORS(origins, mux)

	addr := os.Getenv("CARED_LISTEN")
	if addr == "" {
		addr = ":8080"
	}
	protocols := new(http.Protocols)
	protocols.SetHTTP1(true)
	protocols.SetUnencryptedHTTP2(true)
	srv := &http.Server{Addr: addr, Handler: handler, Protocols: protocols, ReadHeaderTimeout: 10 * time.Second}

	errc := make(chan error, 1)
	go func() { errc <- srv.ListenAndServe() }()
	slog.Info("cared-server listening", "addr", addr)

	select {
	case err := <-errc:
		return err
	case <-ctx.Done():
	}
	shutdownCtx, cancel := context.WithTimeout(context.Background(), 30*time.Second)
	defer cancel()
	if err := srv.Shutdown(shutdownCtx); err != nil && !errors.Is(err, http.ErrServerClosed) {
		return err
	}
	return nil
}
