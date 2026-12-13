// Pre-trade check for one pool (SPEC 4.9; owner, 12 Dec 2026). The trade is costed as if it were a swap made
// now, with the audit's own pieces: the fee, the robust impact fit over the last 24 hours (4.4, the widened
// window; each trade's reference keeps the 6-hour median for the oversize rule) at the size asked for, and
// the middle half of the unexplained cost that trades in the same size band (4.9) paid in those 24 hours,
// each against the same fit. The fit does not depend on the side, so neither does the estimate.

import { D, dec, type DecimalInput } from "./decimal";
import type { PoolFee } from "./fee";
import { fitImpact, fitPoints, MIN_FIT_TRADES, WIDE_WINDOW_SECONDS } from "./impact";
import { nearestRank, sizeBand } from "./indexday";
import { medianSizeUsd, type EngineTrade } from "./reference";
import type { TradeCostCache } from "./tradecost";

/** Fewest same-band trades for a typical range: the fit's own minimum (4.4), as for the index bands. */
export const MIN_SIMILAR_TRADES = MIN_FIT_TRADES;

/**
 * SPEC 4.9 (owner, 12 Dec 2026, late night): the fitted impact is shown only when at least this many of the fit's
 * trades were at least `AT_SIZE_SHARE` of the size asked for; otherwise "Not estimated: few trades this size in the
 * last 24 hours". Pre-trade only; the audit's fits are unchanged.
 */
export const MIN_TRADES_AT_SIZE = 5;
export const AT_SIZE_SHARE = new D("0.5");

export interface PretradeEstimate {
  feePct: D | null;
  /** Fitted impact at the size asked for; null without a 24-hour fit or a known fee. */
  expectedImpactPct: D | null;
  impactSource: "fit_24h" | "none";
  /** Usable trades behind the fit. */
  fitTrades: number;
  /** Nearest-rank 25th and 75th percentiles of the same-band trades' unexplained cost; null under 20 of them. */
  typicalUnexplained: { p25: D; p75: D; trades: number } | null;
  /** Trades in the last 24 hours. */
  tradeCount: number;
  /** Why a pool with a fee and a fit has no estimate: too few of the fit's trades near the size asked for. */
  notEstimated: "few_trades_this_size" | null;
}

/**
 * SPEC 4.9 pre-trade check for one pool. `trades`: the pool's stored trades from at least `now` − 24 h − 60 s
 * to `now`. A fee that is unknown, or fewer than 20 usable trades, gives no impact and no range.
 */
export function pretradePool(a: {
  trades: EngineTrade[];
  now: number;
  fee: PoolFee;
  sizeUsd: DecimalInput;
  cache?: TradeCostCache;
  /** Each trade's own fee when fees differ per trade (PumpSwap tiers, SPEC 4.4), as the audit's fit uses it; `fee` is then the fee a trade made now pays. */
  feeOf?: (t: EngineTrade) => DecimalInput;
  /**
   * The trades that may be fit points and are counted (owner, 13 Dec 2026, a fetched token's capped pools); the
   * others only serve as references, the trades before a fetched large trade. Absent: every trade.
   */
  pointIds?: ReadonlySet<string>;
}): PretradeEstimate {
  const counted = a.pointIds ? a.trades.filter((t) => a.pointIds!.has(t.id)) : a.trades;
  const tradeCount = counted.filter((t) => t.timestamp >= a.now - WIDE_WINDOW_SECONDS && t.timestamp <= a.now).length;
  const none: PretradeEstimate = { feePct: a.fee.feePct, expectedImpactPct: null, impactSource: "none", fitTrades: 0, typicalUnexplained: null, tradeCount, notEstimated: null };
  const f = a.fee.feePct;
  if (f === null) return none;
  // A swap made now: every stored trade is in an earlier block.
  const swap = { block: Number.MAX_SAFE_INTEGER, timestamp: a.now };
  const points = fitPoints({ swap, feePct: f, feeOf: a.feeOf, trades: a.trades, medianSizeUsd: medianSizeUsd({ swap, trades: counted }), spanSeconds: WIDE_WINDOW_SECONDS }).filter(
    (p) => !a.pointIds || a.pointIds.has(p.id),
  );
  const fit = fitImpact({ points, feePct: f, cache: a.cache });
  if (!fit) return none;
  const size = dec(a.sizeUsd);
  const atSize = points.filter((p) => p.sizeUsd.gt(0) && p.sizeUsd.gte(size.mul(AT_SIZE_SHARE))).length;
  if (atSize < MIN_TRADES_AT_SIZE) return { ...none, fitTrades: fit.trades, notEstimated: "few_trades_this_size" };
  const band = sizeBand(size);
  const similar = points.filter((p) => sizeBand(p.sizeUsd) === band).map((p) => p.costPct.minus(p.feePct ?? f).minus(fit.k.mul(p.sizeUsd)));
  return {
    feePct: f,
    expectedImpactPct: fit.k.mul(size),
    impactSource: "fit_24h",
    fitTrades: fit.trades,
    typicalUnexplained: similar.length >= MIN_SIMILAR_TRADES ? { p25: nearestRank(similar, 0.25)!, p75: nearestRank(similar, 0.75)!, trades: similar.length } : null,
    tradeCount,
    notEstimated: null,
  };
}
