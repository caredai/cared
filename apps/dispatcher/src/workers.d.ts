// The parts of the Workers runtime the dispatcher uses. Replace with
// @cloudflare/workers-types once the deployment tooling is chosen.

/** A dispatch namespace binding of Workers for Platforms. */
export interface DispatchNamespace {
  get(
    name: string,
    args?: Record<string, unknown>,
    options?: {
      limits?: { cpuMs?: number; subRequests?: number };
      outbound?: Record<string, unknown>;
    },
  ): { fetch(request: Request): Promise<Response> };
}
