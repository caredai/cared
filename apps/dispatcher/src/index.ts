// The dynamic dispatch Worker. cared-edge forwards each edge-function request
// here with the user Worker's script name (one script per deployment) and its
// plan's limits; the dispatcher invokes that script from the dispatch
// namespace. Requests that do not come from cared-edge are rejected.
import type { DispatchNamespace } from "./workers.d.ts";

export interface Env {
  /** The dispatch namespace holding the user Workers. */
  USER_WORKERS: DispatchNamespace;
  /** The secret cared-edge presents in x-cared-dispatch-token. */
  DISPATCH_TOKEN: string;
}

export default {
  async fetch(request: Request, env: Env): Promise<Response> {
    if (!timingSafeEqual(request.headers.get("x-cared-dispatch-token") ?? "", env.DISPATCH_TOKEN)) {
      return new Response("forbidden", { status: 403 });
    }
    const script = request.headers.get("x-cared-script");
    if (!script) {
      return new Response("missing script", { status: 400 });
    }
    const forwarded = new Request(request);
    for (const name of ["x-cared-dispatch-token", "x-cared-script", "x-cared-cpu-ms", "x-cared-subrequests"]) {
      forwarded.headers.delete(name);
    }
    const worker = env.USER_WORKERS.get(
      script,
      {},
      {
        limits: {
          cpuMs: positive(request.headers.get("x-cared-cpu-ms")),
          subRequests: positive(request.headers.get("x-cared-subrequests")),
        },
        outbound: { script },
      },
    );
    try {
      return await worker.fetch(forwarded);
    } catch (error) {
      if (error instanceof Error && error.message.startsWith("Worker not found")) {
        return new Response("not found", { status: 404 });
      }
      throw error;
    }
  },
};

function positive(value: string | null): number | undefined {
  const n = Number(value);
  return Number.isInteger(n) && n > 0 ? n : undefined;
}

function timingSafeEqual(a: string, b: string): boolean {
  if (b === "" || a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i++) diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return diff === 0;
}
