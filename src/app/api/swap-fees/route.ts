// GET /api/swap-fees?tx=<signature> (SPEC 4.10; owner, 13 Dec 2026): an audited swap's network fee (base + priority)
// and any Jito tip, from its own transaction, in SOL and USD. Called once when the swap's evidence page opens; the
// answer never changes, so it is kept by the server and cached for a day.
import { connection, NextResponse } from "next/server";
import { z } from "zod";
import { isOn } from "@/config/features";
import { coingecko } from "@/data/coingecko";
import { swapFees } from "@/data/network-fees";
import { clientKey } from "@/lib/client-key";
import { SwapFeesResponse, type ApiError } from "@/types/api";

const Query = z.object({ tx: z.string().regex(/^[1-9A-HJ-NP-Za-km-z]{64,90}$/) });
const error = (status: number, body: ApiError, headers?: Record<string, string>) => NextResponse.json(body, { status, headers });

export async function GET(request: Request) {
  await connection();
  if (!isOn("networkFees")) return error(404, { error: "not_found", message: "Network fees are not shown in this version." });
  const q = Query.safeParse(Object.fromEntries(new URL(request.url).searchParams));
  if (!q.success) return error(400, { error: "invalid_input", message: "tx must be a Solana transaction signature." });
  try {
    const r = await swapFees({ client: coingecko(), signature: q.data.tx, now: Math.floor(Date.now() / 1000), clientKey: clientKey(request.headers) });
    if ("notFound" in r) return error(404, { error: "not_found", message: "This transaction was not found on Solana." });
    if ("retryAfter" in r) return error(429, { error: "rate_limited", message: "Too many lookups from this connection. Try again in a minute.", retryAfter: r.retryAfter }, { "retry-after": String(r.retryAfter) });
    const cache = r.body.solUsd === null ? "public, s-maxage=60" : "public, s-maxage=86400, stale-while-revalidate=86400";
    return NextResponse.json(SwapFeesResponse.parse(r.body), { headers: { "cache-control": cache } });
  } catch (e) {
    console.error("GET /api/swap-fees failed:", e instanceof Error ? e.message.slice(0, 200) : e);
    return error(503, { error: "upstream_unavailable", message: "The network fee could not be read from Solana just now." });
  }
}
