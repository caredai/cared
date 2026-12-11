// Package edge runs edge functions. It implements the EdgeRuntime port of
// libs/core on Cloudflare Workers for Platforms: it uploads each deployment's
// Worker scripts into the dispatch namespace, under names derived from the
// deployment so that deployments stay immutable, and deletes the scripts of
// expired deployments. It reaches Cloudflare through libs/cloudflare; a
// self-hosted runtime (workerd) would be another implementation here.
package edge
