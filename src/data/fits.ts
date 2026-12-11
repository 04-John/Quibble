// Hourly pool fits (SPEC 7.3 "Hourly job"; used by the index, SPEC 4.9 "Index rules"):
// for each tracked pool with a known fee, the fit for each of the last 6 hour boundaries
// whose 6-hour window the collector has already stored, upserted into `pool_fits`.
// The fit itself is the pure `hourlyFit` (src/engine/poolfit.ts).

import { and, asc, eq, gte, inArray, isNotNull, lt, sql } from "drizzle-orm";
import { D } from "@/engine/decimal";
import { HOUR_SECONDS, hourlyFit } from "@/engine/poolfit";
import { MAX_AGE_SECONDS, WINDOW_SECONDS, type EngineTrade } from "@/engine/reference";
import { base58Encode } from "@/lib/base58";
import { db, schema, withDbTimeout } from "./db";

/** "Recompute pool_fits for the last 6 hours" (SPEC 7.3). */
export const FIT_HOURS = 6;

/**
 * The hour boundaries to fit for one pool: the last `count` boundaries at or before `now`,
 * newest first, keeping only those the collector has stored trades up to (`position` ≥ H),
 * so no row is written from a half-stored window. Explicit `hours` are filtered the same way.
 */
export function hoursToFit(a: { now: number; position: number | null; count?: number; hours?: number[] }): number[] {
  if (a.position === null) return [];
  const latest = Math.floor(a.now / HOUR_SECONDS) * HOUR_SECONDS;
  const hours = a.hours ?? Array.from({ length: a.count ?? FIT_HOURS }, (_, i) => latest - i * HOUR_SECONDS);
  return hours.filter((h) => h % HOUR_SECONDS === 0 && h <= a.position! && h <= latest);
}

/**
 * A pool's stored trades with `from <= timestamp < to`, in the engine's shape. Stored trades
 * keep no API trade id, so the id is built from the table's key (tx hash, side, base amount,
 * timestamp), which is unique within a pool. Amounts are engine decimals, read once.
 */
export async function engineTradesInPool(a: { poolId: number; from: number; to: number; timeoutMs?: number }): Promise<EngineTrade[]> {
  const t = schema.trades;
  const rows = await withDbTimeout("engineTradesInPool", () =>
    db()
      .select({ timestamp: t.timestamp, txHash: t.txHash, side: t.side, baseAmount: t.baseAmount, quoteAmount: t.quoteAmount, block: t.blockNumber, sizeUsd: t.volumeUsd, sender: t.sender })
      .from(t)
      .where(and(eq(t.poolId, a.poolId), gte(t.timestamp, a.from), lt(t.timestamp, a.to)))
      .orderBy(asc(t.timestamp), asc(t.blockNumber)),
    a.timeoutMs,
  );
  return rows.map((r) => {
    const txHash = base58Encode(r.txHash);
    return {
      id: `${txHash}:${r.side}:${r.baseAmount}:${r.timestamp}`,
      txHash,
      block: r.block,
      timestamp: r.timestamp,
      side: r.side,
      baseAmount: new D(r.baseAmount),
      quoteAmount: new D(r.quoteAmount),
      sizeUsd: new D(r.sizeUsd),
      sender: base58Encode(r.sender),
    };
  });
}

export interface PoolFitsResult {
  address: string;
  hours: number[];
  /** Rows with a slope (at least 20 usable trades). */
  withSlope: number;
  ms: number;
}

/**
 * Write `pool_fits` rows. By default only rows missing among each pool's last 6 hours are
 * computed; pools in `recompute` (the ones the hourly refresh just updated, so once an hour
 * each) get all 6 recomputed, which picks up trades the collector stored late. `hours`
 * fits exactly those hours instead (manual runs and backfills). Stops starting new pools
 * after `deadline` (ms since epoch); the rest are done by a later pass.
 */
export async function refreshPoolFits(a: {
  now: number;
  recompute?: string[] | "all";
  addresses?: string[];
  hours?: number[];
  deadline?: number;
  onPool?: (r: PoolFitsResult) => void;
}): Promise<PoolFitsResult[]> {
  const p = schema.pools;
  const s = schema.collectorState;
  const f = schema.poolFits;
  const pools = await withDbTimeout("pools to fit", () =>
    db()
      .select({ id: p.id, address: p.address, feePct: p.feePct, position: s.lastTimestamp })
      .from(p)
      .innerJoin(s, eq(s.poolAddress, p.address))
      .where(and(eq(p.tracked, true), isNotNull(p.feePct), a.addresses ? inArray(p.address, a.addresses) : sql`true`)),
  );

  const want = new Map(pools.map((x) => [x.address, hoursToFit({ now: a.now, position: x.position, hours: a.hours })]));
  const all = [...want.values()].flat();
  if (all.length === 0) return [];
  const have = new Set(
    (
      await withDbTimeout("existing fits", () =>
        db().select({ address: f.poolAddress, hour: f.hour }).from(f).where(and(inArray(f.poolAddress, [...want.keys()]), gte(f.hour, Math.min(...all)))),
      )
    ).map((r) => `${r.address}|${r.hour}`),
  );

  const recompute = a.recompute === "all" ? null : new Set(a.recompute ?? []);
  const out: PoolFitsResult[] = [];
  for (const pool of pools) {
    if (a.deadline !== undefined && Date.now() >= a.deadline) break;
    let hours = want.get(pool.address)!;
    if (!a.hours && recompute !== null && !recompute.has(pool.address)) hours = hours.filter((h) => !have.has(`${pool.address}|${h}`));
    if (hours.length === 0) continue;
    const started = Date.now();
    const trades = await engineTradesInPool({ poolId: pool.id, from: Math.min(...hours) - WINDOW_SECONDS - MAX_AGE_SECONDS, to: Math.max(...hours) });
    const fits = hours.map((hour) => hourlyFit({ hour, feePct: pool.feePct!, trades }));
    await withDbTimeout("write fits", () =>
      db()
        .insert(f)
        .values(fits.map((x) => ({ poolAddress: pool.address, hour: x.hour, slopeK: x.slopeK?.toFixed() ?? null, tradeCount: x.tradeCount, medianTradeSizeUsd: x.medianTradeSizeUsd?.toFixed() ?? null })))
        .onConflictDoUpdate({
          target: [f.poolAddress, f.hour],
          set: { slopeK: sql`excluded.slope_k`, tradeCount: sql`excluded.trade_count`, medianTradeSizeUsd: sql`excluded.median_trade_size_usd` },
        }),
    );
    const r = { address: pool.address, hours, withSlope: fits.filter((x) => x.slopeK !== null).length, ms: Date.now() - started };
    out.push(r);
    a.onPool?.(r);
  }
  return out;
}
