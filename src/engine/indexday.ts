// The execution index for one UTC day (SPEC 4.9 "Index rules", decided 7 Dec 2026; the oversize median
// from the fit row, owner, 11 Dec 2026). Each collected trade in a tracked pool is costed from stored
// trades only (a prior trade, or a block median within 0.05%; no candle or RPC lookup), its expected
// impact taken from the pool_fits row of its hour (the fit over the 6 hours up to that hour, 4.4 and
// 7.3), and its oversize rule judged against that row's median size. Its confidence is as in 4.6; only
// medium and high trades enter. A trade's day is its UTC date.

import { confidence } from "./confidence";
import { D, dec, median, type DecimalInput } from "./decimal";
import type { PoolFee } from "./fee";
import { unexplained } from "./impact";
import { fitHourFor, HOUR_SECONDS } from "./poolfit";
import type { EngineTrade } from "./reference";
import { storedTradeCostsWithSide, type TradeCostCache } from "./tradecost";

/** SPEC 4.9 size bands by `volume_in_usd`, lower edge inclusive. */
export type SizeBand = "lt100" | "100to1k" | "1kto10k" | "gte10k";

export function sizeBand(sizeUsd: DecimalInput): SizeBand {
  const s = dec(sizeUsd);
  if (s.lt(100)) return "lt100";
  if (s.lt(1000)) return "100to1k";
  if (s.lt(10000)) return "1kto10k";
  return "gte10k";
}

/** A pool_fits row as the index reads it. */
export interface IndexHourFit {
  slopeK: D | null;
  medianTradeSizeUsd: D | null;
}

export interface IndexTrade {
  id: string;
  timestamp: number;
  sizeUsd: D;
  unexplainedPct: D;
  level: "high" | "medium";
}

/** "Fewer than 5 trades in the pool in the 60 minutes before" (SPEC 4.6), over the same edges as `recentTradeCount`. */
const RECENT_SECONDS = 3600;

/**
 * SPEC 4.9: the pool's trades with `from <= timestamp < to` that enter the index, with their unexplained
 * cost. `trades` are the pool's stored trades from at least `from` − 6 h − 60 s (references and the
 * 60-minute count) to `to`. A trade whose hour has no fit row, or a row without a slope (under 20 usable
 * trades), has no expected impact and is low: it is left out, as is every other low trade.
 */
export function indexTrades(a: { trades: EngineTrade[]; from: number; to: number; fee: PoolFee; fits: Map<number, IndexHourFit>; cache?: TradeCostCache }): IndexTrade[] {
  const feePct = a.fee.feePct;
  if (feePct === null) return [];
  const sorted = [...a.trades].sort((x, y) => x.timestamp - y.timestamp || x.block - y.block);
  const byId = new Map(sorted.map((t) => [t.id, t]));
  // Index of the first trade at or after (timestamp, block), for the 60-minute counts.
  const firstAtOrAfter = (ts: number, block: number) => {
    let lo = 0;
    let hi = sorted.length;
    while (lo < hi) {
      const m = (lo + hi) >> 1;
      if (sorted[m].timestamp < ts || (sorted[m].timestamp === ts && sorted[m].block < block)) lo = m + 1;
      else hi = m;
    }
    return lo;
  };
  const out: IndexTrade[] = [];
  for (let H = fitHourFor(a.from); H < a.to; H += HOUR_SECONDS) {
    const fit = a.fits.get(H);
    if (!fit || fit.slopeK === null) continue;
    const from = Math.max(a.from, H);
    const to = Math.min(a.to, H + HOUR_SECONDS);
    const costs = storedTradeCostsWithSide({ trades: sorted, feePct, medianSizeUsd: fit.medianTradeSizeUsd, select: (x) => x.timestamp >= from && x.timestamp < to, cache: a.cache });
    for (const [id, c] of costs) {
      const t = byId.get(id)!;
      // Trades in blocks before this one with a timestamp at or after T − 3600 (SPEC 4.6, decided 7 Dec 2026).
      const recentTrades = firstAtOrAfter(t.timestamp, t.block) - firstAtOrAfter(t.timestamp - RECENT_SECONDS, -Infinity);
      const impactPct = fit.slopeK.mul(dec(t.sizeUsd));
      const conf = confidence({ reference: { kind: "prior_trade", ageSeconds: c.ageSeconds }, fee: a.fee, impact: { source: "fit", confidenceCap: null }, recentTrades });
      if (conf.level === "low") continue;
      const u = unexplained({ totalCostPct: c.cost, feePct, impactPct, sizeUsd: t.sizeUsd });
      out.push({ id, timestamp: t.timestamp, sizeUsd: dec(t.sizeUsd), unexplainedPct: u.pct!, level: conf.level });
    }
  }
  return out.sort((x, y) => x.timestamp - y.timestamp);
}

/** SPEC 4.9 groups: overall, by DEX, by liquidity tier (the tracked list's volume tiers) and by size band, each with its trade count. */
export function indexGroups(rows: { dex: string; tier: number | null; sizeUsd: DecimalInput; unexplainedPct: D }[]): { groupType: "all" | "dex" | "tier" | "size"; groupValue: string; medianUnexplainedPct: D | null; tradeCount: number }[] {
  const groups = new Map<string, { groupType: "all" | "dex" | "tier" | "size"; groupValue: string; values: D[] }>();
  const add = (groupType: "all" | "dex" | "tier" | "size", groupValue: string, v: D) => {
    const key = `${groupType}|${groupValue}`;
    if (!groups.has(key)) groups.set(key, { groupType, groupValue, values: [] });
    groups.get(key)!.values.push(v);
  };
  for (const r of rows) {
    add("all", "all", r.unexplainedPct);
    add("dex", r.dex, r.unexplainedPct);
    if (r.tier !== null) add("tier", String(r.tier), r.unexplainedPct);
    add("size", sizeBand(r.sizeUsd), r.unexplainedPct);
  }
  return [...groups.values()].map((g) => ({ groupType: g.groupType, groupValue: g.groupValue, medianUnexplainedPct: median(g.values), tradeCount: g.values.length }));
}
