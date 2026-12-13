// GET /api/pretrade (SPEC 7.4, 4.9; owner, 12 Dec 2026): for a token, a size and a side, each tracked pool's
// fee, expected impact from the last 24 hours and the typical unexplained range, with its liquidity; the
// token's liquidity; and its 7-day median total cost by size band. From the database only. Cached 5 minutes (SPEC 7.7).
import { connection, NextResponse } from "next/server";
import { z } from "zod";
import { isOn } from "@/config/features";
import { coingecko } from "@/data/coingecko";
import { fetchedPretrade, withTopPools } from "@/data/pretrade-fetch";
import { readPretrade } from "@/data/pretrade-read";
import { tokenFacts } from "@/data/token-facts";
import { clientKey } from "@/lib/client-key";
import { PretradeResponse, Side, type ApiError, type PretradeResponse as Body } from "@/types/api";

const Query = z.object({
  mint: z.string().regex(/^[1-9A-HJ-NP-Za-km-z]{32,44}$/),
  sizeUsd: z.coerce.number().positive().max(100_000_000),
  side: Side,
});

// A fetched token (SPEC 4.9 "Any token") makes its CoinGecko and RPC calls inside the request.
export const maxDuration = 60;

// Token facts (owner, 13 Dec 2026): one cached read per token, added to any answer for it.
async function withFacts(body: Body, now: number): Promise<Body> {
  if (!isOn("tokenFacts")) return body;
  return { ...body, tokenFacts: await tokenFacts({ client: coingecko(), mint: body.mint, now }) };
}

const error = (status: number, body: ApiError, headers?: Record<string, string>) => NextResponse.json(body, { status, headers });

export async function GET(request: Request) {
  await connection();
  const q = Query.safeParse(Object.fromEntries(new URL(request.url).searchParams));
  if (!q.success) return error(400, { error: "invalid_input", message: "mint must be a Solana token address, sizeUsd a positive number of US dollars up to 100,000,000, and side buy or sell." });
  try {
    const now = Math.floor(Date.now() / 1000);
    const body = await readPretrade({ ...q.data, now });
    if (!body) {
      if (!isOn("anyTokenPretrade")) return error(404, { error: "not_found", message: "quibble does not track a pool for this token." });
      const r = await fetchedPretrade({ client: coingecko(), ...q.data, now, clientKey: clientKey(request.headers) });
      if ("notFound" in r) return error(404, { error: "not_found", message: "No pool for this token was found on Solana." });
      if ("retryAfter" in r) return error(429, { error: "rate_limited", message: "Too many new token checks from this connection. Try again in a minute.", retryAfter: r.retryAfter }, { "retry-after": String(r.retryAfter) });
      if ("savedOnly" in r) return error(503, { error: "upstream_unavailable", message: "Today's data allowance is used up, so only tracked tokens can be checked until midnight UTC." });
      return NextResponse.json(PretradeResponse.parse(await withFacts(r.body, now)), { headers: { "cache-control": "public, s-maxage=900, stale-while-revalidate=60" } });
    }
    // A tracked token with thin coverage also gets its top pools, fetched on request (owner, 13 Dec 2026).
    const full = isOn("anyTokenPretrade") ? await withTopPools({ client: coingecko(), body, now, clientKey: clientKey(request.headers) }) : body;
    return NextResponse.json(PretradeResponse.parse(await withFacts(full, now)), { headers: { "cache-control": "public, s-maxage=300, stale-while-revalidate=600" } });
  } catch (e) {
    console.error("GET /api/pretrade failed:", e instanceof Error ? e.message.slice(0, 300) : e);
    return error(500, { error: "internal", message: "The pre-trade check could not be worked out." });
  }
}
