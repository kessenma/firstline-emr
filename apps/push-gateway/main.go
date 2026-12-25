// Firstline push gateway: signs and forwards pushes and call rings to Apple for
// self-hosted Firstline installs. Spec: docs/features/push-gateway/contract.md.
//
// Without arguments the binary runs the server; `push-gateway installs ...` is
// the admin CLI (cli.go).
package main

import (
	"context"
	"errors"
	"log"
	"net/http"
	"os"
	"os/signal"
	"syscall"
	"time"
)

// version is set at build time (-ldflags "-X main.version=<git sha>").
var version = "dev"

func main() {
	if len(os.Args) > 1 {
		os.Exit(runCLI(os.Args[1:], os.Getenv, os.Stdout, os.Stderr))
	}

	log.SetFlags(log.LstdFlags | log.LUTC)
	cfg, err := loadConfig(os.Getenv)
	if err != nil {
		log.Fatalf("push-gateway: config: %v", err)
	}
	log.SetOutput(newSecretRedactor(cfg.secrets()...).Writer(os.Stderr))

	srv, err := newServer(cfg)
	if err != nil {
		log.Fatalf("push-gateway: %v", err)
	}

	httpServer := &http.Server{
		Addr:              ":" + cfg.Port,
		Handler:           srv.Handler(),
		ReadHeaderTimeout: 10 * time.Second,
		ReadTimeout:       30 * time.Second,
		WriteTimeout:      90 * time.Second,
		IdleTimeout:       120 * time.Second,
		MaxHeaderBytes:    16 << 10,
	}

	ctx, stop := signal.NotifyContext(context.Background(), syscall.SIGINT, syscall.SIGTERM)
	defer stop()

	go func() {
		<-ctx.Done()
		shutdownCtx, cancel := context.WithTimeout(context.Background(), 10*time.Second)
		defer cancel()
		_ = httpServer.Shutdown(shutdownCtx)
	}()

	log.Printf("push-gateway %s listening on :%s (%s)", version, cfg.Port, srv.describe())
	if err := httpServer.ListenAndServe(); err != nil && !errors.Is(err, http.ErrServerClosed) {
		log.Fatalf("push-gateway: %v", err)
	}
	log.Printf("push-gateway stopped")
}
