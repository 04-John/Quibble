// Expected price impact and the unexplained remainder (SPEC 4.4), with the
// owner's decisions of 7 Dec 2026: only window trades with a stored-trade
// reference enter the fit; each uses the swap's 6-hour median for the oversize
// rule; a negative median slope is floored at zero; the constant-product
// fallback uses half the USD reserve, for Raydium AMM v4 and CPMM only, with
// a snapshot less than an hour from the swap. Percent units throughout.

import { totalCostPct } from "./cost";
import { D, dec, median, type DecimalInput } from "./decimal";
import { fillPrice, MAX_AGE_SECONDS, referencePrice, WINDOW_SECONDS, type EngineTrade } from "./reference";

/** Fewest usable trades for a fit (SPEC 4.4). */
export const MIN_FIT_TRADES = 20;
/** A reserve snapshot qualifies when it is less than this far from the swap, either side (decided 7 Dec 2026). */
export const RESERVE_MAX_AGE_SECONDS = 3600;
/** Pool programs that are constant-product (decided 7 Dec 2026). */
export const CONSTANT_PRODUCT_PROGRAMS = new Set(["raydium-amm-v4", "raydium-cpmm"]);

export interface FitPoint {
  id: string;
  sizeUsd: D;
  /** The trade's own total cost against its own reference (SPEC 4.3). */
  costPct: D;
}

/**
 * SPEC 4.4 "Fitting expected impact": the pool's trades in the swap's 6-hour
 * window (blocks before the swap's block, time ≥ T − 21600), each with its own
 * total cost. A trade is used only when its reference comes from stored trades
 * (a prior trade, or a block median within 0.05%); one that would need a candle
 * or an RPC block lookup is left out.
 */
export function fitPoints(a: {
  swap: { block: number; timestamp: number };
  feePct: DecimalInput;
  trades: EngineTrade[];
  medianSizeUsd: DecimalInput | null;
}): FitPoint[] {
  const sorted = [...a.trades].sort((x, y) => x.timestamp - y.timestamp || x.block - y.block);
  const from = a.swap.timestamp - WINDOW_SECONDS;
  const out: FitPoint[] = [];
  let lo = 0;
  for (let i = 0; i < sorted.length; i++) {
    const t = sorted[i];
    if (t.block >= a.swap.block || t.timestamp < from) continue;
    // Only trades up to 60 s before t can be its reference.
    while (sorted[lo].timestamp < t.timestamp - MAX_AGE_SECONDS) lo++;
    const candidates: EngineTrade[] = [];
    for (let j = lo; j < sorted.length && sorted[j].timestamp <= t.timestamp; j++) if (sorted[j].block < t.block) candidates.push(sorted[j]);
    const r = referencePrice({ swap: { block: t.block, timestamp: t.timestamp }, feePct: a.feePct, priorTrades: candidates, medianSizeUsd: a.medianSizeUsd });
    if (r.kind !== "prior_trade" && r.kind !== "prior_block_median") continue;
    out.push({ id: t.id, sizeUsd: dec(t.sizeUsd), costPct: totalCostPct({ side: t.side, fill: fillPrice(t), reference: r.price }) });
  }
  return out;
}

export interface ImpactFit {
  /** Impact in percent per USD of size; never negative. */
  k: D;
  /** The median slope before the floor at zero. */
  medianSlope: D;
  trades: number;
}

/**
 * SPEC 4.4: c_j = f + k · size_j, fitted robustly: k is the median of the
 * per-trade slopes (c_j − f) / size_j, floored at zero (decided 7 Dec 2026).
 * Null with fewer than 20 usable trades.
 */
export function fitImpact(a: { points: FitPoint[]; feePct: DecimalInput }): ImpactFit | null {
  const f = dec(a.feePct);
  const slopes = a.points.filter((p) => p.sizeUsd.gt(0)).map((p) => p.costPct.minus(f).div(p.sizeUsd));
  if (slopes.length < MIN_FIT_TRADES) return null;
  const m = median(slopes)!;
  return { k: D.max(m, 0), medianSlope: m, trades: slopes.length };
}

export type ImpactResult =
  | { impactPct: D; source: "fit"; confidenceCap: null; fitTrades: number }
  | { impactPct: D; source: "constant_product"; confidenceCap: "medium" }
  | { impactPct: null; source: "none"; confidenceCap: "low" };

/**
 * SPEC 4.4: expected impact for the swap's size. From the fit when there is
 * one; otherwise the constant-product estimate, labelled an estimate and
 * capped at medium; otherwise none, and the leg is low confidence.
 */
export function expectedImpact(a: {
  swap: { timestamp: number; sizeUsd: DecimalInput };
  fit: Pick<ImpactFit, "k" | "trades"> | null;
  pool: { program: string | null; reserveUsd: DecimalInput | null; reserveAt: number | null };
}): ImpactResult {
  const size = dec(a.swap.sizeUsd);
  if (a.fit) return { impactPct: dec(a.fit.k).mul(size), source: "fit", confidenceCap: null, fitTrades: a.fit.trades };
  const { program, reserveUsd, reserveAt } = a.pool;
  if (program && CONSTANT_PRODUCT_PROGRAMS.has(program) && reserveUsd !== null && reserveAt !== null && Math.abs(reserveAt - a.swap.timestamp) < RESERVE_MAX_AGE_SECONDS) {
    const reserve = dec(reserveUsd);
    if (reserve.gt(0)) return { impactPct: size.div(reserve.div(2)).mul(100), source: "constant_product", confidenceCap: "medium" };
  }
  return { impactPct: null, source: "none", confidenceCap: "low" };
}

/**
 * SPEC 4.4: u = total cost − fee − expected impact, in percent, and in USD as
 * u × size. Negative values are kept. Null when the fee or the impact is unknown.
 */
export function unexplained(a: { totalCostPct: DecimalInput; feePct: DecimalInput | null; impactPct: DecimalInput | null; sizeUsd: DecimalInput }): { pct: D | null; usd: D | null } {
  if (a.feePct === null || a.impactPct === null) return { pct: null, usd: null };
  const pct = dec(a.totalCostPct).minus(dec(a.feePct)).minus(dec(a.impactPct));
  return { pct, usd: pct.div(100).mul(dec(a.sizeUsd)) };
}
