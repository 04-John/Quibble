// Pre-trade check for one pool (SPEC 4.9; owner, 12 Dec 2026). The trade is costed as if it were a swap made
// now, with the audit's own pieces: the fee, the robust impact fit over the last 24 hours (4.4, the widened
// window; each trade's reference keeps the 6-hour median for the oversize rule) at the size asked for, and
// the middle half of the unexplained cost that trades in the same size band (4.9) paid in those 24 hours,
// each against the same fit. The fit does not depend on the side, so neither does the estimate.

import { D, dec, median, type DecimalInput } from "./decimal";
import type { PoolFee } from "./fee";
import { fitImpact, fitPoints, MIN_FIT_TRADES, WIDE_WINDOW_SECONDS } from "./impact";
import { nearestRank, sizeBand, type SizeBand } from "./indexday";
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

/** Owner, 13 Dec 2026 (item 3): the likely total a "largest size" stays under, in percent. */
export const LARGEST_SIZE_LIMIT_PCT = new D(1);

/** The SPEC 4.9 size bands in order, with their lower edges in USD (`sizeBand`'s edges). */
const BANDS: { band: SizeBand; lo: number; hi: number }[] = [
  { band: "lt100", lo: 0, hi: 100 },
  { band: "100to1k", lo: 100, hi: 1000 },
  { band: "1kto10k", lo: 1000, hi: 10000 },
  { band: "gte10k", lo: 10000, hi: Infinity },
];

/**
 * The largest size for a pool, in whole cents (rounded down): `up_to`, the size where the likely total reaches the
 * limit (or one cent under a band edge where the next band's median lifts it over); `at_least`, under the limit as far
 * as the evidence goes (`largest_trade`: the largest trade in the last 24 hours; `largest_estimate`: the largest size
 * the estimate covers, owner 13 Dec 2026; `band_data`: one cent under a size band with under 20 trades); `none` with
 * the reason. Typing the size into the check always gives an estimate whose likely total is at or under the limit.
 */
export type LargestSize =
  | { kind: "up_to"; sizeUsd: D; reason: null }
  | { kind: "at_least"; sizeUsd: D; reason: "largest_trade" | "largest_estimate" | "band_data" }
  | { kind: "none"; sizeUsd: null; reason: "fee_at_limit" | "over_at_smallest" | "few_trades" | "no_estimate" };

const CENT = new D("0.01");
const cents = (v: D) => v.toDecimalPlaces(2, D.ROUND_DOWN);

/**
 * Owner, 13 Dec 2026 (item 3; SPEC 4.9 "Largest size under 1%"): the largest trade size whose likely total, the fee
 * plus the fitted impact at that size plus the median unexplained cost of the last 24 hours' trades in that size's
 * band (owner: the band's median), stays under `limitPct`. Sizes are walked up the bands from $0; within a band the
 * total rises with size (k ≥ 0), so the answer is where it reaches the limit, or one cent under a band's lower edge
 * when that band's median lifts the total over it there. Never past the largest trade in the last 24 hours, nor past
 * the largest size the estimate covers (owner, 13 Dec 2026: twice the fifth-largest fit trade, the "few trades this
 * size" rule); under the limit up to there gives `at_least`. A fee of the limit or more gives none; so does a first
 * band without a median (`few_trades`).
 */
export function largestSizeUnder(a: {
  feePct: DecimalInput;
  /** The fit's slope, percent per USD (≥ 0). */
  k: DecimalInput;
  /** The median unexplained cost of each band's trades, null for a band with under `MIN_SIMILAR_TRADES`. */
  bandMedians: Partial<Record<SizeBand, D | null>>;
  /** The largest trade in the pool in the last 24 hours, USD. */
  largestSeenUsd: DecimalInput;
  /** The largest size the estimate covers, USD (absent: no further cap). */
  coveredUsd?: DecimalInput;
  limitPct?: DecimalInput;
}): LargestSize {
  const limit = dec(a.limitPct ?? LARGEST_SIZE_LIMIT_PCT);
  const fee = dec(a.feePct);
  const k = D.max(dec(a.k), 0);
  const seen = dec(a.largestSeenUsd);
  const covered = a.coveredUsd === undefined ? null : dec(a.coveredUsd);
  if (fee.gte(limit)) return { kind: "none", sizeUsd: null, reason: "fee_at_limit" };
  const ceiling = cents(covered !== null && covered.lt(seen) ? covered : seen);
  const ceilingReason = covered !== null && covered.lt(seen) ? "largest_estimate" : "largest_trade";
  if (ceiling.lt(CENT)) return { kind: "none", sizeUsd: null, reason: "no_estimate" };
  for (const b of BANDS) {
    const lo = new D(b.lo);
    if (lo.gt(ceiling)) break;
    const top = b.hi === Infinity ? ceiling : D.min(new D(b.hi).minus(CENT), ceiling);
    const m = a.bandMedians[b.band] ?? null;
    if (m === null) return b.lo === 0 ? { kind: "none", sizeUsd: null, reason: "few_trades" } : { kind: "at_least", sizeUsd: lo.minus(CENT), reason: "band_data" };
    const base = fee.plus(m);
    if (base.plus(k.mul(lo)).gt(limit)) return b.lo === 0 ? { kind: "none", sizeUsd: null, reason: "over_at_smallest" } : { kind: "up_to", sizeUsd: lo.minus(CENT), reason: null };
    if (k.gt(0)) {
      const s = cents(limit.minus(base).div(k));
      if (s.lt(top)) return { kind: "up_to", sizeUsd: s, reason: null };
    }
    if (top.eq(ceiling)) return { kind: "at_least", sizeUsd: ceiling, reason: ceilingReason };
  }
  return { kind: "at_least", sizeUsd: ceiling, reason: ceilingReason };
}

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
  /** The largest size whose likely total stays under 1% (owner, 13 Dec 2026); independent of the size asked for. */
  largestUnder1Pct: LargestSize;
  /** Fee + fitted impact + the median unexplained cost of the asked size's band (owner, 13 Dec 2026); null without an estimate or that median. */
  likelyTotalPct: D | null;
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
  const noLargest: LargestSize = a.fee.feePct !== null && a.fee.feePct.gte(LARGEST_SIZE_LIMIT_PCT) ? { kind: "none", sizeUsd: null, reason: "fee_at_limit" } : { kind: "none", sizeUsd: null, reason: "no_estimate" };
  const none: PretradeEstimate = { feePct: a.fee.feePct, expectedImpactPct: null, impactSource: "none", fitTrades: 0, typicalUnexplained: null, tradeCount, notEstimated: null, largestUnder1Pct: noLargest, likelyTotalPct: null };
  const f = a.fee.feePct;
  if (f === null) return none;
  // A swap made now: every stored trade is in an earlier block.
  const swap = { block: Number.MAX_SAFE_INTEGER, timestamp: a.now };
  const points = fitPoints({ swap, feePct: f, feeOf: a.feeOf, trades: a.trades, medianSizeUsd: medianSizeUsd({ swap, trades: counted }), spanSeconds: WIDE_WINDOW_SECONDS }).filter(
    (p) => !a.pointIds || a.pointIds.has(p.id),
  );
  const fit = fitImpact({ points, feePct: f, cache: a.cache });
  if (!fit) return none;
  const extra = (p: (typeof points)[number]) => p.costPct.minus(p.feePct ?? f).minus(fit.k.mul(p.sizeUsd));
  const bandMedians: Partial<Record<SizeBand, D | null>> = {};
  for (const b of BANDS) {
    const inBand = points.filter((p) => sizeBand(p.sizeUsd) === b.band).map(extra);
    bandMedians[b.band] = inBand.length >= MIN_SIMILAR_TRADES ? median(inBand) : null;
  }
  const inDay = counted.filter((t) => t.timestamp >= a.now - WIDE_WINDOW_SECONDS && t.timestamp <= a.now);
  const largestSeenUsd = inDay.reduce((m, t) => D.max(m, dec(t.sizeUsd)), new D(0));
  // The largest size the estimate covers: MIN_TRADES_AT_SIZE fit trades at AT_SIZE_SHARE of it or more.
  const bySize = points.filter((p) => p.sizeUsd.gt(0)).map((p) => p.sizeUsd).sort((x, y) => y.comparedTo(x));
  const coveredUsd = bySize.length >= MIN_TRADES_AT_SIZE ? bySize[MIN_TRADES_AT_SIZE - 1].div(AT_SIZE_SHARE) : new D(0);
  const largestUnder1Pct = largestSizeUnder({ feePct: f, k: fit.k, bandMedians, largestSeenUsd, coveredUsd });
  const size = dec(a.sizeUsd);
  const atSize = points.filter((p) => p.sizeUsd.gt(0) && p.sizeUsd.gte(size.mul(AT_SIZE_SHARE))).length;
  if (atSize < MIN_TRADES_AT_SIZE) return { ...none, fitTrades: fit.trades, notEstimated: "few_trades_this_size", largestUnder1Pct };
  const band = sizeBand(size);
  const similar = points.filter((p) => sizeBand(p.sizeUsd) === band).map(extra);
  const bandMedian = bandMedians[band] ?? null;
  return {
    largestUnder1Pct,
    likelyTotalPct: bandMedian === null ? null : f.plus(fit.k.mul(size)).plus(bandMedian),
    feePct: f,
    expectedImpactPct: fit.k.mul(size),
    impactSource: "fit_24h",
    fitTrades: fit.trades,
    typicalUnexplained: similar.length >= MIN_SIMILAR_TRADES ? { p25: nearestRank(similar, 0.25)!, p75: nearestRank(similar, 0.75)!, trades: similar.length } : null,
    tradeCount,
    notEstimated: null,
  };
}
