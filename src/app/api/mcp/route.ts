// /api/mcp (owner, 13 Dec 2026): quibble as an MCP server over Streamable HTTP, stateless (a new server per
// request, JSON answers, no sessions). Read-only tools; each answers through the site's own routes, with
// the caller's connection, so the per-IP limits and the daily call budget are the site's (SPEC 11).
import { WebStandardStreamableHTTPServerTransport } from "@modelcontextprotocol/sdk/server/webStandardStreamableHttp.js";
import { connection } from "next/server";
import { mcpServer } from "./server";

/** get_wallet_report may start the site's audit job, which runs after the answer inside this function. */
export const maxDuration = 300;

async function handle(request: Request): Promise<Response> {
  await connection();
  const server = mcpServer(request.headers);
  const transport = new WebStandardStreamableHTTPServerTransport({ sessionIdGenerator: undefined, enableJsonResponse: true });
  await server.connect(transport);
  return transport.handleRequest(request);
}

export { handle as GET, handle as POST, handle as DELETE };
