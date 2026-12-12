// Reading the daily execution index (SPEC 4.9, 7.2 index_daily) for GET /api/index.
import { and, asc, desc, eq, gte, isNotNull, lte, sql } from "drizzle-orm";
import { db, schema, withDbTimeout } from "./db";
import type { IndexResponse } from "../types/api";

/** The index rows of the `days` UTC days up to yesterday (the job writes a day after it ends), for one group type or all. */
export async function readIndex(a: { days: number; group: "all" | "dex" | "tier" | "size" | null; now: number }): Promise<IndexResponse> {
  const day = 86_400;
  const today = Math.floor(a.now / day) * day;
  const iso = (t: number) => new Date(t * 1000).toISOString().slice(0, 10);
  const range = { from: iso(today - a.days * day), to: iso(today - day) };
  const d = schema.indexDaily;
  const where = and(gte(d.date, range.from), lte(d.date, range.to), a.group ? eq(d.groupType, a.group) : undefined);
  const rows = await withDbTimeout("read index", () => db().select().from(d).where(where).orderBy(asc(d.date), asc(d.groupType), asc(d.groupValue)));
  const it = schema.indexTokens;
  // Each token's latest day in the range.
  const tokenRows = await withDbTimeout("read index tokens", () =>
    db()
      .selectDistinctOn([it.mint])
      .from(it)
      .where(and(gte(it.date, range.from), lte(it.date, range.to)))
      .orderBy(asc(it.mint), desc(it.date)),
  );
  const n = (x: string | null) => (x === null ? null : Number(x));
  // Each token's liquidity now (owner, 12 Dec 2026): its tracked pools' latest reserve snapshots, summed.
  const p = schema.pools;
  const liquidity = new Map(
    (
      await withDbTimeout("read token liquidity", () =>
        db()
          .select({ mint: p.baseMint, usd: sql<string>`sum(${p.reserveUsd})`, at: sql<number>`min(${p.updatedAt})` })
          .from(p)
          .where(and(eq(p.tracked, true), isNotNull(p.reserveUsd)))
          .groupBy(p.baseMint),
      )
    ).map((r) => [r.mint, { usd: Number(r.usd), at: Number(r.at) }]),
  );
  return {
    range,
    rows: rows.map((r) => ({
      date: r.date,
      groupType: r.groupType as "all" | "dex" | "tier" | "size",
      groupValue: r.groupValue,
      tradeCount: r.tradeCount,
      medianTotalPct: n(r.medianTotalPct),
      medianUnexplainedPct: n(r.medianUnexplainedPct),
      p90UnexplainedPct: n(r.p90UnexplainedPct),
      shareCOrWorse: n(r.shareCOrWorse),
      highShare: n(r.highShare),
      pools: r.pools,
    })),
    tokens: tokenRows
      .map((k) => ({ date: k.date, mint: k.mint, symbol: k.symbol, mainDex: k.mainDex, pools: k.pools, tradeCount: k.tradeCount, medianTotalPct: n(k.medianTotalPct), medianUnexplainedPct: n(k.medianUnexplainedPct), p90UnexplainedPct: n(k.p90UnexplainedPct), shareCOrWorse: n(k.shareCOrWorse), highShare: n(k.highShare), liquidityUsd: liquidity.get(k.mint)?.usd ?? null, liquidityAt: liquidity.get(k.mint)?.at ?? null }))
      .sort((x, y) => y.tradeCount - x.tradeCount),
  };
}
