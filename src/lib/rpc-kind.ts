// Which kind of Solana RPC the server uses (owner, 13 Dec 2026), from the URL's host only: never the URL, a path or a
// key. "public": Solana's own public mainnet-beta endpoint, which rate-limits per IP; "private": any other host.
const PUBLIC_HOSTS = new Set(["api.mainnet-beta.solana.com"]);

export type RpcKind = "public" | "private" | "unset" | "invalid";

export function rpcKind(url: string | undefined = process.env.SOLANA_RPC_URL): RpcKind {
  if (!url) return "unset";
  try {
    return PUBLIC_HOSTS.has(new URL(url).hostname.toLowerCase()) ? "public" : "private";
  } catch {
    return "invalid";
  }
}
