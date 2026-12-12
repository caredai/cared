package auth

import (
	"bytes"
	"context"
	"encoding/json"
	"fmt"
	"io"
	"net/http"
	"net/url"
	"strings"
	"time"

	"github.com/caredai/cared/libs/core"
)

// KratosClient bridges cared's auth service to an Ory Kratos public endpoint
// using Kratos's native API self-service flows (registration, login, logout,
// and /sessions/whoami).
type KratosClient struct {
	publicURL string
	http      *http.Client
}

// NewKratosClient creates a Kratos client targeting the public API base URL
// (for example, http://kratos:4433).
func NewKratosClient(publicURL string) *KratosClient {
	return &KratosClient{
		publicURL: strings.TrimRight(strings.TrimSpace(publicURL), "/"),
		http:      &http.Client{Timeout: 10 * time.Second},
	}
}

type kratosIdentity struct {
	ID     string `json:"id"`
	Traits struct {
		Email string `json:"email"`
		Name  string `json:"name"`
	} `json:"traits"`
}

type kratosFlow struct {
	ID string `json:"id"`
}

type kratosAuthResult struct {
	SessionToken string         `json:"session_token"`
	Identity     kratosIdentity `json:"identity"`
	Session      struct {
		Identity kratosIdentity `json:"identity"`
	} `json:"session"`
}

type kratosWhoAmI struct {
	Active   bool           `json:"active"`
	Identity kratosIdentity `json:"identity"`
}

// Ready checks Ory Kratos's /health/ready endpoint.
func (k *KratosClient) Ready(ctx context.Context) error {
	req, err := http.NewRequestWithContext(ctx, http.MethodGet, k.publicURL+"/health/ready", nil)
	if err != nil {
		return err
	}
	resp, err := k.http.Do(req)
	if err != nil {
		return err
	}
	defer resp.Body.Close()
	if resp.StatusCode != http.StatusOK {
		return fmt.Errorf("kratos /health/ready status %d", resp.StatusCode)
	}
	return nil
}

// Register creates an identity and active session in Ory Kratos via the API
// registration flow.
func (k *KratosClient) Register(ctx context.Context, email, password, name string) (kratosIdentity, string, error) {
	flowID, err := k.initFlow(ctx, "/self-service/registration/api")
	if err != nil {
		return kratosIdentity{}, "", err
	}
	payload := map[string]any{
		"method":   "password",
		"password": password,
		"traits": map[string]string{
			"email": email,
			"name":  name,
		},
	}
	body, err := json.Marshal(payload)
	if err != nil {
		return kratosIdentity{}, "", err
	}
	req, err := http.NewRequestWithContext(ctx, http.MethodPost, k.publicURL+"/self-service/registration?flow="+url.QueryEscape(flowID), bytes.NewReader(body))
	if err != nil {
		return kratosIdentity{}, "", err
	}
	req.Header.Set("Content-Type", "application/json")
	req.Header.Set("Accept", "application/json")

	resp, err := k.http.Do(req)
	if err != nil {
		return kratosIdentity{}, "", fmt.Errorf("kratos register: %w", err)
	}
	defer resp.Body.Close()
	raw, _ := io.ReadAll(resp.Body)

	if resp.StatusCode == http.StatusBadRequest {
		if strings.Contains(strings.ToLower(string(raw)), "already") {
			return kratosIdentity{}, "", core.ErrAlreadyExists
		}
		return kratosIdentity{}, "", fmt.Errorf("%w: kratos registration rejected: %s", core.ErrInvalidArgument, string(raw))
	}
	if resp.StatusCode < 200 || resp.StatusCode >= 300 {
		return kratosIdentity{}, "", fmt.Errorf("kratos register status %d: %s", resp.StatusCode, string(raw))
	}

	var res kratosAuthResult
	if err := json.Unmarshal(raw, &res); err != nil {
		return kratosIdentity{}, "", fmt.Errorf("decode kratos register response: %w", err)
	}
	ident := res.Identity
	if ident.ID == "" {
		ident = res.Session.Identity
	}
	return ident, res.SessionToken, nil
}

// Login verifies email/password against Ory Kratos via the API login flow and
// returns the identity and Kratos session token.
func (k *KratosClient) Login(ctx context.Context, email, password string) (kratosIdentity, string, error) {
	flowID, err := k.initFlow(ctx, "/self-service/login/api")
	if err != nil {
		return kratosIdentity{}, "", err
	}
	payload := map[string]any{
		"method":     "password",
		"identifier": email,
		"password":   password,
	}
	body, err := json.Marshal(payload)
	if err != nil {
		return kratosIdentity{}, "", err
	}
	req, err := http.NewRequestWithContext(ctx, http.MethodPost, k.publicURL+"/self-service/login?flow="+url.QueryEscape(flowID), bytes.NewReader(body))
	if err != nil {
		return kratosIdentity{}, "", err
	}
	req.Header.Set("Content-Type", "application/json")
	req.Header.Set("Accept", "application/json")

	resp, err := k.http.Do(req)
	if err != nil {
		return kratosIdentity{}, "", fmt.Errorf("kratos login: %w", err)
	}
	defer resp.Body.Close()
	raw, _ := io.ReadAll(resp.Body)

	if resp.StatusCode == http.StatusBadRequest || resp.StatusCode == http.StatusUnauthorized {
		return kratosIdentity{}, "", core.ErrUnauthorized
	}
	if resp.StatusCode < 200 || resp.StatusCode >= 300 {
		return kratosIdentity{}, "", fmt.Errorf("kratos login status %d: %s", resp.StatusCode, string(raw))
	}

	var res kratosAuthResult
	if err := json.Unmarshal(raw, &res); err != nil {
		return kratosIdentity{}, "", fmt.Errorf("decode kratos login response: %w", err)
	}
	ident := res.Session.Identity
	if ident.ID == "" {
		ident = res.Identity
	}
	return ident, res.SessionToken, nil
}

// Logout revokes a Kratos session token via the API logout endpoint.
func (k *KratosClient) Logout(ctx context.Context, sessionToken string) error {
	if sessionToken == "" {
		return nil
	}
	body, _ := json.Marshal(map[string]string{"session_token": sessionToken})
	req, err := http.NewRequestWithContext(ctx, http.MethodDelete, k.publicURL+"/self-service/logout/api", bytes.NewReader(body))
	if err != nil {
		return err
	}
	req.Header.Set("Content-Type", "application/json")
	resp, err := k.http.Do(req)
	if err != nil {
		return err
	}
	defer resp.Body.Close()
	return nil
}

// WhoAmI validates a Kratos session token (or raw Cookie header) against
// /sessions/whoami and returns the identity.
func (k *KratosClient) WhoAmI(ctx context.Context, sessionToken, cookieHeader string) (kratosIdentity, error) {
	req, err := http.NewRequestWithContext(ctx, http.MethodGet, k.publicURL+"/sessions/whoami", nil)
	if err != nil {
		return kratosIdentity{}, err
	}
	req.Header.Set("Accept", "application/json")
	if sessionToken != "" {
		req.Header.Set("X-Session-Token", sessionToken)
	} else if cookieHeader != "" {
		req.Header.Set("Cookie", cookieHeader)
	} else {
		return kratosIdentity{}, core.ErrUnauthorized
	}

	resp, err := k.http.Do(req)
	if err != nil {
		return kratosIdentity{}, fmt.Errorf("kratos whoami: %w", err)
	}
	defer resp.Body.Close()
	if resp.StatusCode == http.StatusUnauthorized || resp.StatusCode == http.StatusForbidden {
		return kratosIdentity{}, core.ErrUnauthorized
	}
	if resp.StatusCode < 200 || resp.StatusCode >= 300 {
		return kratosIdentity{}, core.ErrUnauthorized
	}
	var out kratosWhoAmI
	if err := json.NewDecoder(resp.Body).Decode(&out); err != nil {
		return kratosIdentity{}, err
	}
	if !out.Active || out.Identity.ID == "" {
		return kratosIdentity{}, core.ErrUnauthorized
	}
	return out.Identity, nil
}

func (k *KratosClient) initFlow(ctx context.Context, path string) (string, error) {
	req, err := http.NewRequestWithContext(ctx, http.MethodGet, k.publicURL+path, nil)
	if err != nil {
		return "", err
	}
	req.Header.Set("Accept", "application/json")
	resp, err := k.http.Do(req)
	if err != nil {
		return "", fmt.Errorf("kratos init flow %s: %w", path, err)
	}
	defer resp.Body.Close()
	if resp.StatusCode < 200 || resp.StatusCode >= 300 {
		raw, _ := io.ReadAll(resp.Body)
		return "", fmt.Errorf("kratos init flow %s status %d: %s", path, resp.StatusCode, string(raw))
	}
	var flow kratosFlow
	if err := json.NewDecoder(resp.Body).Decode(&flow); err != nil {
		return "", err
	}
	if flow.ID == "" {
		return "", fmt.Errorf("kratos init flow %s: empty flow id", path)
	}
	return flow.ID, nil
}
