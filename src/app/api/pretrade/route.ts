// GET /api/pretrade (SPEC 7.4, 4.9; owner, 12 Dec 2026): for a token, a size and a side, each tracked pool's
// fee, expected impact from the last 24 hours and the typical unexplained range, with its liquidity; the
// token's liquidity; and its 7-day median total cost by size band. From the database only. Cached 5 minutes (SPEC 7.7).
import { connection, NextResponse } from "next/server";
import { z } from "zod";
import { readPretrade } from "@/data/pretrade-read";
import { PretradeResponse, Side, type ApiError } from "@/types/api";

const Query = z.object({
  mint: z.string().regex(/^[1-9A-HJ-NP-Za-km-z]{32,44}$/),
  sizeUsd: z.coerce.number().positive().max(100_000_000),
  side: Side,
});

const error = (status: number, body: ApiError) => NextResponse.json(body, { status });

export async function GET(request: Request) {
  await connection();
  const q = Query.safeParse(Object.fromEntries(new URL(request.url).searchParams));
  if (!q.success) return error(400, { error: "invalid_input", message: "mint must be a Solana token address, sizeUsd a positive number of US dollars up to 100,000,000, and side buy or sell." });
  try {
    const body = await readPretrade({ ...q.data, now: Math.floor(Date.now() / 1000) });
    if (!body) return error(404, { error: "not_found", message: "quibble does not track a pool for this token." });
    return NextResponse.json(PretradeResponse.parse(body), { headers: { "cache-control": "public, s-maxage=300, stale-while-revalidate=600" } });
  } catch (e) {
    console.error("GET /api/pretrade failed:", e instanceof Error ? e.message.slice(0, 300) : e);
    return error(500, { error: "internal", message: "The pre-trade check could not be worked out." });
  }
}
