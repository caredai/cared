// Package cloudflare is cared's access to the Cloudflare API: the account and
// API token configuration, the API client built from them, and the errors,
// retries and rate limits common to every call. It knows nothing of cared's
// products; libraries such as libs/edge build on it.
package cloudflare
