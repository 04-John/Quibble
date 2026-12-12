import Decimal from "decimal.js";
import type { IndexResponse, IndexRow, IndexToken } from "@/types/api";
import { dexName } from "./dex-names";
import { fmtBp } from "./format";

export { fmtBp };

/**
 * Screen 10 Execution index (SPEC 4.9) from `GET /api/index`: one set of figures per UTC day and group,
 * each with its trade count. Daily medians cannot be combined across days, so the groups show the latest
 * day; trade counts can be added. Figures in basis points with one decimal, led by the median total cost
 * (owner, 11 Dec 2026): the unexplained median is close to zero by design, so its tail is shown beside it.
 */

export type IndexGroup = "dex" | "tier" | "size";
export type Tail = { median: string; p90: string; cOrWorse: string };
export type IndexItem = { value: string; label: string; total: string; trades: number; width: number; tail: Tail | null; pools: number | null };

const TIER_LABEL: Record<string, string> = { "1": "Tier 1, busiest", "2": "Tier 2", "3": "Tier 3, quietest" };
const SIZE_LABEL: Record<string, string> = { lt100: "Under $100", "100to1k": "$100 to $1,000", "1kto10k": "$1,000 to $10,000", gte10k: "$10,000 and over" };
const SIZE_ORDER = Object.keys(SIZE_LABEL);
export const NOT_RECORDED = "Not recorded";
/** A group with no index trades that day has no figures to show. */
export const NO_TRADES = "No trades that day";
/**
 * A group (DEX, tier or size band) is shown for a day only with at least this many index trades that day,
 * as the pre-trade check's size bands (owner, 12 Dec 2026); a median over fewer trades is not shown.
 */
export const GROUP_MIN_TRADES = 20;

export function groupLabel(type: IndexGroup, value: string): string {
  if (type === "dex") return dexName(value);
  return (type === "tier" ? TIER_LABEL : SIZE_LABEL)[value] ?? value;
}

/** A 0 to 1 share as a percent with one decimal: 0.593 -> "59.3%"; above zero but under 0.05% reads "under 0.1%". */
export function fmtShare(share: number | null): string | null {
  if (share === null) return null;
  const text = new Decimal(share).times(100).toFixed(1);
  if (text === "0.0" && share > 0) return "under 0.1%";
  return `${text}%`;
}

/** The unexplained part of a row: its median, 90th percentile and the share graded C or worse. */
export function tailOf(r: Pick<IndexRow, "medianUnexplainedPct" | "p90UnexplainedPct" | "shareCOrWorse">): Tail {
  return {
    median: fmtBp(r.medianUnexplainedPct) ?? NOT_RECORDED,
    p90: fmtBp(r.p90UnexplainedPct) ?? NOT_RECORDED,
    cOrWorse: fmtShare(r.shareCOrWorse) ?? NOT_RECORDED,
  };
}

/** The latest day the index covers, or null when it has no rows. */
export function latestDate(index: IndexResponse): string | null {
  return index.rows.reduce<string | null>((max, r) => (max === null || r.date > max ? r.date : max), null);
}

/** The "all" row of a day: every tracked pool together. */
export function allRow(index: IndexResponse, date: string): IndexRow | null {
  return index.rows.find((r) => r.groupType === "all" && r.date === date) ?? null;
}

/** Trades behind the "all" figures over the whole range. */
export function totalTrades(index: IndexResponse): number {
  return index.rows.filter((r) => r.groupType === "all").reduce((n, r) => n + r.tradeCount, 0);
}

/** How many groups of a type had index trades that day (for "4 DEXes, 3 liquidity tiers"). */
export function groupCount(index: IndexResponse, type: IndexGroup, date: string): number {
  return index.rows.filter((r) => r.groupType === type && r.date === date && r.tradeCount > 0).length;
}

/** The median total cost in bp as displayed, so bars agree with their labels. */
const shownBp = (pct: number | null) => (pct === null ? null : new Decimal(pct).times(100).toDecimalPlaces(1).abs().toNumber());

/**
 * One group's rows for a day, each led by its median total cost; a group with fewer than
 * `GROUP_MIN_TRADES` trades that day is left out. DEXes from the highest displayed median total to the
 * lowest (ties by trades); tiers and size bands in their own order. Bar widths are relative to the largest
 * displayed median total.
 */
export function groupItems(index: IndexResponse, type: IndexGroup, date: string): IndexItem[] {
  const rows = index.rows.filter((r) => r.groupType === type && r.date === date && r.tradeCount >= GROUP_MIN_TRADES);
  const max = Math.max(0, ...rows.map((r) => shownBp(r.medianTotalPct) ?? 0));
  const items = rows.map((r) => {
    const bp = shownBp(r.medianTotalPct);
    return {
      value: r.groupValue,
      label: groupLabel(type, r.groupValue),
      total: r.tradeCount === 0 ? NO_TRADES : (fmtBp(r.medianTotalPct) ?? NOT_RECORDED),
      trades: r.tradeCount,
      width: bp === null || max === 0 ? 0 : (bp / max) * 100,
      tail: r.tradeCount === 0 ? null : tailOf(r),
      pools: r.pools,
      bp,
    };
  });
  const rank = (i: { bp: number | null }) => i.bp ?? -Infinity;
  if (type === "dex") items.sort((a, b) => rank(b) - rank(a) || b.trades - a.trades);
  else if (type === "size") items.sort((a, b) => SIZE_ORDER.indexOf(a.value) - SIZE_ORDER.indexOf(b.value));
  else items.sort((a, b) => a.value.localeCompare(b.value));
  return items.map((i) => ({ value: i.value, label: i.label, total: i.total, trades: i.trades, width: i.width, tail: i.tail, pools: i.pools }));
}

export type TokenItem = {
  mint: string;
  name: string;
  dex: string;
  pools: number;
  trades: number;
  total: string;
  tail: Tail;
  /** The token's day when it is not the index's latest. */
  date: string | null;
  /** Its tracked pools' reserves from their latest snapshots, and the oldest snapshot's time (owner, 12 Dec 2026). */
  liquidityUsd: number | null;
  liquidityAt: number | null;
};

/** The tracked-tokens table, busiest first as the route gives it. A token with no symbol shows its short mint. */
export function tokenItems(index: IndexResponse, latest: string): TokenItem[] {
  return index.tokens.map((t: IndexToken) => ({
    mint: t.mint,
    name: t.symbol ?? `${t.mint.slice(0, 4)}…${t.mint.slice(-4)}`,
    dex: t.mainDex === null ? "No main DEX" : dexName(t.mainDex),
    pools: t.pools,
    trades: t.tradeCount,
    total: fmtBp(t.medianTotalPct) ?? NOT_RECORDED,
    tail: tailOf(t),
    date: t.date === latest ? null : t.date,
    liquidityUsd: t.liquidityUsd,
    liquidityAt: t.liquidityAt,
  }));
}
