// The Connect transport to cared-server. The console speaks the same
// contracts (libs/proto) as the CLI and the public API.
import { createConnectTransport } from "@connectrpc/connect-web";

export const apiBaseUrl = import.meta.env.VITE_CARED_API_URL ?? "http://localhost:8080";

const credentialedFetch: typeof globalThis.fetch = (input, init) =>
  globalThis.fetch(input, { ...init, credentials: "include" });

export function createTransport() {
  return createConnectTransport({
    baseUrl: apiBaseUrl,
    fetch: credentialedFetch,
  });
}
