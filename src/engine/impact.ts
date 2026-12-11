// Expected price impact and the unexplained remainder (SPEC 4.4), with the
// owner's decisions of 7 Dec 2026: only window trades with a stored-trade
// reference enter the fit; each uses the swap's 6-hour median for the oversize
// rule; a negative median slope is floored at zero; the constant-product
// fallback uses half the USD reserve, for Raydium AMM v4 and CPMM only, with
// a snapshot less than an hour from the swap. Owner, 9 Dec 2026: when the 6-hour
// window has fewer than 20 usable trades, the fit is taken over 24 hours instead,
// medium at most. Percent units throughout.

import { D, dec, median, type DecimalInput } from "./decimal";
import { WINDOW_SECONDS, type EngineTrade } from "./reference";
import { storedTradeCosts, type TradeCostCache } from "./tradecost";

/** Fewest usable trades for a fit (SPEC 4.4). */
export const MIN_FIT_TRADES = 20;
/** The widened fit window, used when the 6-hour one has fewer than 20 usable trades (owner, 9 Dec 2026). */
export const WIDE_WINDOW_SECONDS = 24 * 3600;
/** A reserve snapshot qualifies when it is less than this far from the swap, either side (decided 7 Dec 2026). */
export const RESERVE_MAX_AGE_SECONDS = 3600;
/** Pool programs that are constant-product (decided 7 Dec 2026). */
export const CONSTANT_PRODUCT_PROGRAMS = new Set(["raydium-amm-v4", "raydium-cpmm"]);

export interface FitPoint {
  id: string;
  sizeUsd: D;
  /** The trade's own total cost against its own reference (SPEC 4.3). */
  costPct: D;
  /** The trade's own fee when fees differ per trade (PumpSwap tiers, SPEC 4.4); else the pool's. */
  feePct?: D;
}

/**
 * SPEC 4.4 fit window (edges as in 4.2): blocks before the swap's, timestamp at or after
 * T − 21600, or T − 86400 for the widened fit (owner, 9 Dec 2026).
 */
export function fitWindow(swap: { block: number; timestamp: number }, spanSeconds: number = WINDOW_SECONDS): (t: EngineTrade) => boolean {
  const from = swap.timestamp - spanSeconds;
  return (t) => t.block < swap.block && t.timestamp >= from;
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
  /**
   * Optional: `storedTradeCosts` over these trades, fee and median, already worked out for
   * at least every window trade (an audit shares one pass between the fit and the peers).
   */
  costs?: Map<string, D>;
  /** The window's length: 6 hours, or `WIDE_WINDOW_SECONDS` for the widened fit. Each trade's oversize rule keeps the swap's 6-hour median. */
  spanSeconds?: number;
  /** Optional: each trade's own fee (PumpSwap tiers, SPEC 4.4), for its reference and its point. */
  feeOf?: (t: EngineTrade) => DecimalInput;
}): FitPoint[] {
  const inWindow = fitWindow(a.swap, a.spanSeconds);
  const costs = a.costs ?? storedTradeCosts({ trades: a.trades, feePct: a.feePct, feeOf: a.feeOf, medianSizeUsd: a.medianSizeUsd, select: inWindow });
  return [...a.trades]
    .sort((x, y) => x.timestamp - y.timestamp || x.block - y.block)
    .filter((t) => inWindow(t) && costs.has(t.id))
    .map((t) => ({ id: t.id, sizeUsd: dec(t.sizeUsd), costPct: costs.get(t.id)!, ...(a.feeOf ? { feePct: dec(a.feeOf(t)) } : {}) }));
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
export function fitImpact(a: { points: FitPoint[]; feePct: DecimalInput; cache?: TradeCostCache }): ImpactFit | null {
  const f = dec(a.feePct);
  const slopeOf = (p: FitPoint) => {
    // Each point against its own fee when fees differ per trade (PumpSwap tiers), else the pool's.
    const own = p.feePct ?? f;
    const fee = own.toString();
    // A cost from the shared cache keeps its slope: same trade, same fee, same size.
    const hit = a.cache?.slopes.get(p.costPct);
    if (hit && hit.fee === fee) return hit.slope;
    const slope = p.costPct.minus(own).div(p.sizeUsd);
    a.cache?.slopes.set(p.costPct, { fee, slope });
    return slope;
  };
  const slopes = a.points.filter((p) => p.sizeUsd.gt(0)).map(slopeOf);
  if (slopes.length < MIN_FIT_TRADES) return null;
  const m = median(slopes)!;
  return { k: D.max(m, 0), medianSlope: m, trades: slopes.length };
}

export type ImpactResult =
  | { impactPct: D; source: "fit"; confidenceCap: null; fitTrades: number }
  | { impactPct: D; source: "fit_24h"; confidenceCap: "medium"; fitTrades: number }
  | { impactPct: D; source: "constant_product"; confidenceCap: "medium" }
  | { impactPct: null; source: "none"; confidenceCap: "low" };

/**
 * SPEC 4.4: expected impact for the swap's size. From the 6-hour fit when there is one;
 * otherwise from the 24-hour fit, medium at most (owner, 9 Dec 2026); otherwise the
 * constant-product estimate, labelled an estimate and capped at medium; otherwise none,
 * and the leg is low confidence.
 */
export function expectedImpact(a: {
  swap: { timestamp: number; sizeUsd: DecimalInput };
  fit: Pick<ImpactFit, "k" | "trades"> | null;
  /** The fit over 24 hours, looked at only when `fit` is null. */
  fit24?: Pick<ImpactFit, "k" | "trades"> | null;
  pool: { program: string | null; reserveUsd: DecimalInput | null; reserveAt: number | null };
}): ImpactResult {
  const size = dec(a.swap.sizeUsd);
  if (a.fit) return { impactPct: dec(a.fit.k).mul(size), source: "fit", confidenceCap: null, fitTrades: a.fit.trades };
  if (a.fit24) return { impactPct: dec(a.fit24.k).mul(size), source: "fit_24h", confidenceCap: "medium", fitTrades: a.fit24.trades };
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
