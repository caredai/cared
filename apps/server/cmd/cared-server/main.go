// Command cared-server runs the control plane: the Connect/REST API,
// authentication, accounts and the resources of every product (projects,
// deployments, domains, buckets), git webhooks and background jobs.
package main

import (
	"context"
	"errors"
	"log/slog"
	"net/http"
	"os"
	"os/signal"
	"syscall"
	"time"

	"connectrpc.com/connect/v2"
	"connectrpc.com/connect/v2/connecthttp"
	"connectrpc.com/vanguard"

	"github.com/caredai/cared/libs/proto/gen/go/cared/project/v1/projectv1connect"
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

	// One connect.Server serves Connect, gRPC and gRPC-Web under
	// /<package>.<Service>/, and REST/JSON (from the google.api.http
	// annotations) under /v1/.
	server := connect.NewServer()
	projectv1connect.RegisterProjectServiceHandler(server, projectv1connect.UnimplementedProjectServiceHandler{})

	mux := http.NewServeMux()
	connecthttp.Mount(mux, server)
	rest := http.NewServeMux()
	if err := vanguard.Mount(rest, server); err != nil {
		return err
	}
	mux.Handle("/v1/", rest)
	mux.HandleFunc("GET /healthz", func(w http.ResponseWriter, _ *http.Request) { w.WriteHeader(http.StatusNoContent) })

	addr := os.Getenv("CARED_LISTEN")
	if addr == "" {
		addr = ":8080"
	}
	protocols := new(http.Protocols)
	protocols.SetHTTP1(true)
	protocols.SetUnencryptedHTTP2(true)
	srv := &http.Server{Addr: addr, Handler: mux, Protocols: protocols, ReadHeaderTimeout: 10 * time.Second}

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
