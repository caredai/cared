// The TypeScript client of the cared API, over Connect.
import { ProjectService } from "@cared/proto/cared/project/v1/project_pb";
import { type Client, createClient } from "@connectrpc/connect";
import { createConnectTransport } from "@connectrpc/connect-web";

export interface CaredOptions {
  /** The API's base URL, such as https://api.cared.dev. */
  baseUrl: string;
  /** An API token; sent as a bearer credential. */
  token: string;
}

export interface Cared {
  projects: Client<typeof ProjectService>;
}

export function createCared({ baseUrl, token }: CaredOptions): Cared {
  const transport = createConnectTransport({
    baseUrl,
    interceptors: [
      (next) => (req) => {
        req.header.set("Authorization", `Bearer ${token}`);
        return next(req);
      },
    ],
  });
  return { projects: createClient(ProjectService, transport) };
}
