// Command cared-server runs the control plane: the Connect/REST API,
// authentication, accounts, organizations, permissions and audit logs.
package main

import (
	"context"
	"errors"
	"fmt"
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
	"github.com/caredai/cared/libs/core"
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

	// 1. Persistence: PostgreSQL when CARED_DATABASE_URL is set, else in-memory.
	var st core.Store
	if dsn := strings.TrimSpace(os.Getenv("CARED_DATABASE_URL")); dsn != "" {
		pg, err := retry(ctx, "postgres", 20, time.Second, func() (*store.PostgresStore, error) {
			return store.OpenPostgres(ctx, dsn)
		})
		if err != nil {
			return err
		}
		defer pg.Close()
		st = pg
		slog.Info("connected to PostgreSQL")
	} else {
		st = store.NewMemoryStore()
		slog.Info("using in-memory store (set CARED_DATABASE_URL for PostgreSQL)")
	}

	// 2. Identity: Ory Kratos when CARED_KRATOS_PUBLIC_URL is set, else built-in.
	authSvc := auth.NewService(st)
	if kratosURL := strings.TrimSpace(os.Getenv("CARED_KRATOS_PUBLIC_URL")); kratosURL != "" {
		kratosClient := auth.NewKratosClient(kratosURL)
		if _, err := retry(ctx, "kratos", 20, time.Second, func() (struct{}, error) {
			return struct{}{}, kratosClient.Ready(ctx)
		}); err != nil {
			return err
		}
		authSvc.WithKratos(kratosClient)
		slog.Info("connected to Ory Kratos for identity and sessions", "url", kratosURL)
	}

	// 3. Demo seed (idempotent: skipped if demo@cared.dev already exists).
	if os.Getenv("CARED_SEED_DEMO") != "0" {
		if _, err := st.GetUserByEmail(ctx, "demo@cared.dev"); errors.Is(err, core.ErrNotFound) {
			api.SeedDemo(ctx, authSvc, st)
		}
	}

	// 4. Authorization: SpiceDB when CARED_SPICEDB_ADDR is set, else in-memory evaluator.
	var az core.Authorizer
	if spicedbAddr := strings.TrimSpace(os.Getenv("CARED_SPICEDB_ADDR")); spicedbAddr != "" {
		spicedbKey := os.Getenv("CARED_SPICEDB_KEY")
		if spicedbKey == "" {
			spicedbKey = "dev"
		}
		sdb, err := retry(ctx, "spicedb", 20, time.Second, func() (*authz.SpiceDB, error) {
			return authz.NewSpiceDB(ctx, spicedbAddr, spicedbKey, st)
		})
		if err != nil {
			return err
		}
		az = sdb
		slog.Info("connected to SpiceDB and synced schema.zed", "addr", spicedbAddr)
	} else {
		az = authz.NewEvaluator(st)
		slog.Info("using in-memory authorizer (set CARED_SPICEDB_ADDR for SpiceDB)")
	}

	// One connect.Server serves Connect, gRPC and gRPC-Web under
	// /<package>.<Service>/, and REST/JSON (from the google.api.http
	// annotations) under /v1/.
	server := connect.NewServer()
	authv1connect.RegisterAuthServiceHandler(server, api.NewAuthHandler(authSvc, az, st))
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

	origins := []string{"http://localhost:3000", "http://127.0.0.1:3000", "http://localhost:3100", "http://127.0.0.1:3100"}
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

func retry[T any](ctx context.Context, name string, attempts int, delay time.Duration, fn func() (T, error)) (T, error) {
	var zero T
	var lastErr error
	for i := range attempts {
		val, err := fn()
		if err == nil {
			return val, nil
		}
		lastErr = err
		slog.Warn("waiting for dependency", "service", name, "attempt", i+1, "err", err)
		select {
		case <-ctx.Done():
			return zero, ctx.Err()
		case <-time.After(delay):
		}
	}
	return zero, fmt.Errorf("%s not ready after %d attempts: %w", name, attempts, lastErr)
}
