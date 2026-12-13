// GET /api/pretrade's data (SPEC 4.9; owner, 12 Dec 2026): the token's tracked pools from the database, each
// estimated by the engine from its stored trades of the last 24 hours, the token's liquidity from the pools'
// latest snapshots, and its 7-day series by size band from the daily index job. No CoinGecko calls.
import { largestOut } from "./largest-size";
import { and, desc, eq, gte, lte } from "drizzle-orm";
import { WIDE_WINDOW_SECONDS } from "@/engine/impact";
import { pretradePool } from "@/engine/pretrade";
import { MAX_AGE_SECONDS, WINDOW_SECONDS } from "@/engine/reference";
import { tradeCostCache } from "@/engine/tradecost";
import type { PretradeBand, PretradePool, PretradeResponse } from "@/types/api";
import type { Side } from "@/engine/reference";
import { storedFee } from "./audit";
import { db, withDbTimeout } from "./db";
import { engineTradesInPool } from "./fits";
import { transferFeeMints } from "./transfer-fees";
import * as schema from "./schema";

const DAY = 86_400;
/** Rule 2b's widest reference age (5 minutes, SPEC 4.2): the earliest trade a 24-hour window's first trade can look back to. */
const LOOKBACK_SECONDS = 300;

/** Null when the token has no tracked pool. */
export async function readPretrade(a: { mint: string; sizeUsd: number; side: Side; now: number }): Promise<PretradeResponse | null> {
  const p = schema.pools;
  const rows = await withDbTimeout("pretrade pools", () =>
    db()
      .select({ id: p.id, address: p.address, dex: p.dex, name: p.name, quoteMint: p.quoteMint, feePct: p.feePct, feeSource: p.feeSource, feeIsLowerBound: p.feeIsLowerBound, reserveUsd: p.reserveUsd, updatedAt: p.updatedAt, symbol: schema.tokens.symbol })
      .from(p)
      .leftJoin(schema.tokens, eq(schema.tokens.mint, p.baseMint))
      .where(and(eq(p.tracked, true), eq(p.baseMint, a.mint))),
  );
  if (rows.length === 0) return null;
  const withTransferFee = await transferFeeMints();
  const pools: PretradePool[] = await Promise.all(
    rows.map(async (r) => {
      // The 24-hour window, each trade's reference before it, and the 6-hour median's window inside it.
      const trades = await engineTradesInPool({ poolId: r.id, from: a.now - Math.max(WIDE_WINDOW_SECONDS, WINDOW_SECONDS) - Math.max(LOOKBACK_SECONDS, MAX_AGE_SECONDS), to: a.now, timeoutMs: 20_000 });
      const fee = storedFee({ dex: r.dex, name: r.name, feePct: r.feePct, feeSource: r.feeSource, feeIsLowerBound: r.feeIsLowerBound }, withTransferFee.has(a.mint) || withTransferFee.has(r.quoteMint));
      const e = pretradePool({ trades, now: a.now, fee, sizeUsd: String(a.sizeUsd), cache: tradeCostCache() });
      const reserve = r.reserveUsd === null ? null : Number(r.reserveUsd);
      return {
        poolAddress: r.address,
        poolName: r.name,
        dex: r.dex,
        feePct: e.feePct === null ? null : e.feePct.toNumber(),
        feeIsLowerBound: fee.feeIsLowerBound,
        expectedImpactPct: e.expectedImpactPct === null ? null : e.expectedImpactPct.toNumber(),
        impactSource: e.impactSource,
        notEstimated: e.notEstimated,
        feeUnknownReason: e.feePct !== null ? null : fee.unverified ? "fee_unverified" : "fee_unknown",
        tradesComplete: true,
        largeTradesAdded: 0,
        fetched: false,
        fitTrades: e.fitTrades,
        largestUnder1Pct: largestOut(e.largestUnder1Pct),
        likelyTotalPct: e.likelyTotalPct === null ? null : e.likelyTotalPct.toNumber(),
        typicalUnexplained: e.typicalUnexplained && { p25: e.typicalUnexplained.p25.toNumber(), p75: e.typicalUnexplained.p75.toNumber(), trades: e.typicalUnexplained.trades },
        tradeCount: e.tradeCount,
        reserveUsd: reserve,
        reserveAt: reserve === null ? null : r.updatedAt,
        reserveAgeSeconds: reserve === null ? null : a.now - r.updatedAt,
      };
    }),
  );
  pools.sort((x, y) => (y.reserveUsd ?? -1) - (x.reserveUsd ?? -1) || y.tradeCount - x.tradeCount);
  const withReserve = pools.filter((x) => x.reserveUsd !== null);
  // The 7 UTC days up to yesterday, as /api/index.
  const today = Math.floor(a.now / DAY) * DAY;
  const iso = (t: number) => new Date(t * 1000).toISOString().slice(0, 10);
  const b = schema.indexTokenBands;
  const bandRows = await withDbTimeout("pretrade bands", () =>
    db()
      .select()
      .from(b)
      .where(and(eq(b.mint, a.mint), gte(b.date, iso(today - 7 * DAY)), lte(b.date, iso(today - DAY))))
      .orderBy(desc(b.date), b.band),
  );
  return {
    tokenFacts: null,
    mint: a.mint,
    symbol: rows[0].symbol,
    sizeUsd: a.sizeUsd,
    side: a.side,
    asOf: a.now,
    source: "tracked",
    fetchedAt: null,
    liquidity: withReserve.length ? { reserveUsd: withReserve.reduce((n, x) => n + x.reserveUsd!, 0), snapshotAt: Math.min(...withReserve.map((x) => x.reserveAt!)), pools: withReserve.length } : null,
    pools,
    bands: bandRows.map((r) => ({ date: r.date, band: r.band as PretradeBand["band"], tradeCount: r.tradeCount, medianTotalPct: Number(r.medianTotalPct) })),
  };
}
