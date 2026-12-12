// The execution index for one UTC day (SPEC 4.9 "Index rules", decided 7 Dec 2026; the oversize median
// from the fit row, owner, 11 Dec 2026). Each collected trade in a tracked pool is costed from stored
// trades only (a prior trade, or a block median within 0.05%; no candle or RPC lookup), its expected
// impact taken from the pool_fits row of its hour (the fit over the 6 hours up to that hour, 4.4 and
// 7.3), and its oversize rule judged against that row's median size. Its confidence is as in 4.6; only
// medium and high trades enter. A trade's day is its UTC date.

import { confidence } from "./confidence";
import { D, dec, median, type DecimalInput } from "./decimal";
import type { PoolFee } from "./fee";
import { legGrade, type Grade } from "./grade";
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
  /** SPEC 4.3 total cost against its stored reference. */
  totalPct: D;
  unexplainedPct: D;
  level: "high" | "medium";
  /** SPEC 4.7 grade on the unexplained cost. */
  grade: Grade;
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
      out.push({ id, timestamp: t.timestamp, sizeUsd: dec(t.sizeUsd), totalPct: c.cost, unexplainedPct: u.pct!, level: conf.level, grade: legGrade({ unexplainedPct: u.pct, confidence: conf.level })! });
    }
  }
  return out.sort((x, y) => x.timestamp - y.timestamp);
}

/** One collected trade for the groups: its pool, DEX, tier, token and size, and its index figures when it entered (medium or high). */
export interface IndexRowInput {
  pool: string;
  dex: string;
  tier: number | null;
  /** The pool's base token. */
  token: { mint: string; symbol: string | null };
  sizeUsd: DecimalInput;
  judged: { totalPct: D; unexplainedPct: D; level: "high" | "medium"; grade: Grade } | null;
}

/** The figures of one group (owner, 11 Dec 2026): led by the median total cost; the unexplained part as median, 90th percentile and share graded C or worse. */
export interface IndexFigures {
  /** Trades in the index (medium or high). */
  tradeCount: number;
  medianTotalPct: D | null;
  medianUnexplainedPct: D | null;
  /** Nearest rank: the ⌈0.9 × n⌉-th smallest unexplained cost. */
  p90UnexplainedPct: D | null;
  /** Share (0 to 1) of index trades graded C, D or F (unexplained above 0.50%, SPEC 4.7). */
  shareCOrWorse: D | null;
  /** Share (0 to 1) of every collected trade, judged or not, that is high confidence. */
  highShare: D | null;
  /** Tracked pools with a collected trade in the group. */
  pools: number;
}

/** The q-th quantile by nearest rank: the ⌈q × n⌉-th smallest value (at least the first). Null when empty. */
export function nearestRank(values: D[], q: number): D | null {
  if (values.length === 0) return null;
  const v = [...values].sort((a, b) => a.comparedTo(b));
  return v[Math.max(1, Math.ceil(q * v.length)) - 1];
}

/** The 90th percentile by nearest rank: the ⌈0.9 × n⌉-th smallest value. Null when empty. */
export function p90(values: D[]): D | null {
  return nearestRank(values, 0.9);
}

function figures(rows: IndexRowInput[]): IndexFigures {
  const judged = rows.filter((r) => r.judged !== null).map((r) => r.judged!);
  const n = judged.length;
  return {
    tradeCount: n,
    medianTotalPct: median(judged.map((j) => j.totalPct)),
    medianUnexplainedPct: median(judged.map((j) => j.unexplainedPct)),
    p90UnexplainedPct: p90(judged.map((j) => j.unexplainedPct)),
    shareCOrWorse: n ? new D(judged.filter((j) => j.grade === "C" || j.grade === "D" || j.grade === "F").length).div(n) : null,
    highShare: rows.length ? new D(judged.filter((j) => j.level === "high").length).div(rows.length) : null,
    pools: new Set(rows.map((r) => r.pool)).size,
  };
}

/** SPEC 4.9 groups: overall, by DEX, by liquidity tier (the tracked list's volume tiers) and by size band, from every collected trade. */
export function indexGroups(rows: IndexRowInput[]): ({ groupType: "all" | "dex" | "tier" | "size"; groupValue: string } & IndexFigures)[] {
  const groups = new Map<string, { groupType: "all" | "dex" | "tier" | "size"; groupValue: string; rows: IndexRowInput[] }>();
  const add = (groupType: "all" | "dex" | "tier" | "size", groupValue: string, r: IndexRowInput) => {
    const key = `${groupType}|${groupValue}`;
    if (!groups.has(key)) groups.set(key, { groupType, groupValue, rows: [] });
    groups.get(key)!.rows.push(r);
  };
  for (const r of rows) {
    add("all", "all", r);
    add("dex", r.dex, r);
    if (r.tier !== null) add("tier", String(r.tier), r);
    add("size", sizeBand(r.sizeUsd), r);
  }
  return [...groups.values()].map((g) => ({ groupType: g.groupType, groupValue: g.groupValue, ...figures(g.rows) }));
}

/** The tracked-tokens table (owner, 11 Dec 2026): per base token, its main DEX (the most index trades, ties by name) and the same figures. */
export function indexTokens(rows: IndexRowInput[]): ({ mint: string; symbol: string | null; mainDex: string | null } & IndexFigures)[] {
  const byMint = new Map<string, IndexRowInput[]>();
  for (const r of rows) byMint.set(r.token.mint, [...(byMint.get(r.token.mint) ?? []), r]);
  return [...byMint.entries()].map(([mint, rs]) => {
    const perDex = new Map<string, number>();
    for (const r of rs) if (r.judged) perDex.set(r.dex, (perDex.get(r.dex) ?? 0) + 1);
    const mainDex = [...perDex.entries()].sort((a, b) => b[1] - a[1] || (a[0] < b[0] ? -1 : 1))[0]?.[0] ?? null;
    return { mint, symbol: rs[0].token.symbol, mainDex, ...figures(rs) };
  });
}

/** Fewest index trades for a token's size band to be shown (owner, 12 Dec 2026). */
export const MIN_BAND_TRADES = 20;

/**
 * Per base token and size band (owner, 12 Dec 2026, for the pre-trade check): the median total cost and
 * count of the day's index trades; bands with fewer than 20 are left out.
 */
export function indexTokenBands(rows: IndexRowInput[]): { mint: string; band: SizeBand; tradeCount: number; medianTotalPct: D }[] {
  const groups = new Map<string, { mint: string; band: SizeBand; totals: D[] }>();
  for (const r of rows) {
    if (!r.judged) continue;
    const band = sizeBand(r.sizeUsd);
    const key = `${r.token.mint} ${band}`;
    const g = groups.get(key) ?? { mint: r.token.mint, band, totals: [] };
    g.totals.push(r.judged.totalPct);
    groups.set(key, g);
  }
  return [...groups.values()]
    .filter((g) => g.totals.length >= MIN_BAND_TRADES)
    .map((g) => ({ mint: g.mint, band: g.band, tradeCount: g.totals.length, medianTotalPct: median(g.totals)! }))
    .sort((x, y) => x.mint.localeCompare(y.mint) || BANDS.indexOf(x.band) - BANDS.indexOf(y.band));
}
const BANDS: SizeBand[] = ["lt100", "100to1k", "1kto10k", "gte10k"];
