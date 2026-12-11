// Package runtime implements the stateless function runtime on containers,
// modeled on Appwrite Functions (Open Runtimes): per-language runtime images,
// code bundles built once and mounted at cold start, request routing,
// timeouts, concurrency limits and idle reaping. Containers run through
// containerd, sandboxed by gVisor (runsc).
package runtime
