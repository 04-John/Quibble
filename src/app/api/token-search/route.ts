// GET /api/token-search?q=… (owner, 13 Dec 2026; SPEC 4.9 "Name lookup"): a token name, symbol or mint to Solana
// mints, for /check. 200 with `match` (open it) or `matches` (a pick list; empty when nothing matched); 400 for an
// empty or overlong query; 429 past 10 new searches a minute from one connection; 503 past the day's call threshold
// or when CoinGecko cannot be reached.
import { connection, NextResponse } from "next/server";
import { z } from "zod";
import { coingecko } from "@/data/coingecko";
import { searchTokens } from "@/data/token-search";
import { clientKey } from "@/lib/client-key";
import { TokenSearchResponse, type ApiError } from "@/types/api";

const Query = z.object({ q: z.string().trim().min(2).max(64) });
const error = (status: number, body: ApiError, headers?: HeadersInit) => NextResponse.json(body, { status, headers });

export async function GET(request: Request) {
  await connection();
  const q = Query.safeParse({ q: new URL(request.url).searchParams.get("q") ?? "" });
  if (!q.success) return error(400, { error: "invalid_input", message: "Type at least 2 characters of a token's name or symbol, or paste its mint." });
  try {
    const r = await searchTokens({ client: coingecko(), query: q.data.q, now: Math.floor(Date.now() / 1000), clientKey: clientKey(request.headers) });
    if ("retryAfter" in r) return error(429, { error: "rate_limited", message: "Too many searches from this connection. Try again in a minute.", retryAfter: r.retryAfter }, { "retry-after": String(r.retryAfter) });
    if ("savedOnly" in r) return error(503, { error: "upstream_unavailable", message: "Today's data allowance is used up, so new searches are paused until midnight UTC. Tracked tokens still open." });
    return NextResponse.json(TokenSearchResponse.parse(r.body), { headers: { "cache-control": "public, s-maxage=900" } });
  } catch (e) {
    console.error("GET /api/token-search failed:", e instanceof Error ? e.message.slice(0, 300) : e);
    return error(503, { error: "upstream_unavailable", message: "Token search is not reachable right now. Paste the token's mint instead, or try again." });
  }
}
