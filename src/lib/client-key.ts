import { createHmac } from "node:crypto";

/**
 * A key for the caller's connection, for the per-IP limit on new audits (SPEC 11, "Protecting the
 * live site"). The address itself is never stored: only an HMAC of it under a server secret, so
 * the key cannot be turned back into an IP address by trying them all. On Vercel `x-real-ip` and
 * `x-forwarded-for` are set by the platform from the connection, not taken from the client.
 */
export function clientKey(headers: Headers, secret = process.env.COLLECT_SECRET ?? ""): string {
  const ip = headers.get("x-real-ip")?.trim() || headers.get("x-forwarded-for")?.split(",")[0]?.trim() || "unknown";
  return createHmac("sha256", `quibble-client|${secret}`).update(ip).digest("hex").slice(0, 32);
}
