// The hourly impact fit for a pool (SPEC 7.3 "Hourly job", used by the index, SPEC 4.9
// "Index rules", decided 7 Dec 2026): the fit of SPEC 4.4 over the 6 hours up to an hour
// boundary, so every trade in the following hour can take its expected impact from it.

import { D, type DecimalInput } from "./decimal";
import { fitImpact, fitPoints } from "./impact";
import { medianSizeUsd, type EngineTrade } from "./reference";

export const HOUR_SECONDS = 3600;

export interface HourlyFit {
  /** Start of the hour the fit is for (UNIX seconds, a multiple of 3600). */
  hour: number;
  /** Impact in percent per USD of size; null with fewer than 20 usable trades (SPEC 4.4). */
  slopeK: D | null;
  /** Usable fit trades: costed from stored trades, size above zero. */
  tradeCount: number;
  /** Median trade size over the window (USD), also each fit trade's 10 × oversize reference. */
  medianTradeSizeUsd: D | null;
}

/** The `pool_fits` row a trade at `timestamp` takes its expected impact from (SPEC 4.9): the hour boundary at or before it. */
export function fitHourFor(timestamp: number): number {
  return Math.floor(timestamp / HOUR_SECONDS) * HOUR_SECONDS;
}

/**
 * SPEC 7.3 and 4.9: the pool's fit for row `hour` = H, over trades with a timestamp in
 * [H − 21600, H), each costed as in SPEC 4.4 (stored-trade references only, robust median
 * slope, floored at zero, at least 20 usable trades). The window has no swap, so its edges
 * are by time alone, and each fit trade's oversize rule uses the window's own median size.
 * `trades` are the pool's stored trades from at least H − 21660 (the earliest trades'
 * references) to H; any at or after H are ignored.
 */
export function hourlyFit(a: { hour: number; feePct: DecimalInput; trades: EngineTrade[] }): HourlyFit {
  if (a.hour % HOUR_SECONDS !== 0) throw new Error("hour must be a multiple of 3600");
  const before = a.trades.filter((t) => t.timestamp < a.hour);
  // No block bound: every trade before H counts, the window starts at H − 21600.
  const edge = { block: Number.MAX_SAFE_INTEGER, timestamp: a.hour };
  const med = medianSizeUsd({ swap: edge, trades: before });
  const points = fitPoints({ swap: edge, feePct: a.feePct, trades: before, medianSizeUsd: med });
  const fit = fitImpact({ points, feePct: a.feePct });
  return { hour: a.hour, slopeK: fit?.k ?? null, tradeCount: points.filter((p) => p.sizeUsd.gt(0)).length, medianTradeSizeUsd: med };
}
