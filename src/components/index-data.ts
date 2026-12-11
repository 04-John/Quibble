import type { IndexResponse, IndexRow } from "@/types/api";
import { dexName } from "./dex-names";
import { fixed2, fmtSignedPct } from "./format";

/**
 * Screen 10 Execution index (SPEC 4.9) from `GET /api/index`: one median per UTC day and group, each
 * with its trade count. Daily medians cannot be combined across days, so the groups show the latest
 * day; trade counts can be added.
 */

export type IndexGroup = "dex" | "tier" | "size";
export type IndexItem = { value: string; label: string; pct: number | null; text: string; trades: number; width: number };

const TIER_LABEL: Record<string, string> = { "1": "Tier 1, busiest", "2": "Tier 2", "3": "Tier 3, quietest" };
const SIZE_LABEL: Record<string, string> = { lt100: "Under $100", "100to1k": "$100 to $1,000", "1kto10k": "$1,000 to $10,000", gte10k: "$10,000 and over" };
const SIZE_ORDER = Object.keys(SIZE_LABEL);

export function groupLabel(type: IndexGroup, value: string): string {
  if (type === "dex") return dexName(value);
  return (type === "tier" ? TIER_LABEL : SIZE_LABEL)[value] ?? value;
}

/** The latest day the index covers, or null when it has no rows. */
export function latestDate(index: IndexResponse): string | null {
  return index.rows.reduce<string | null>((max, r) => (max === null || r.date > max ? r.date : max), null);
}

/** The "all" row of a day: every tracked pool together. */
export function allRow(index: IndexResponse, date: string): IndexRow | null {
  return index.rows.find((r) => r.groupType === "all" && r.date === date) ?? null;
}

/** Trades behind the "all" medians over the whole range. */
export function totalTrades(index: IndexResponse): number {
  return index.rows.filter((r) => r.groupType === "all").reduce((n, r) => n + r.tradeCount, 0);
}

/** The percent as displayed (two decimals, never "-0.00"), so bars agree with their labels. */
const shown = (pct: number) => Number(fixed2(pct.toFixed(2)));

/**
 * One group's rows for a day. DEXes from the highest displayed median to the lowest (ties by trades);
 * tiers and size bands in their own order. Bar widths are relative to the largest displayed median.
 */
export function groupItems(index: IndexResponse, type: IndexGroup, date: string): IndexItem[] {
  const rows = index.rows.filter((r) => r.groupType === type && r.date === date);
  const max = Math.max(0, ...rows.map((r) => (r.medianUnexplainedPct === null ? 0 : Math.abs(shown(r.medianUnexplainedPct)))));
  const items = rows.map((r) => ({
    value: r.groupValue,
    label: groupLabel(type, r.groupValue),
    pct: r.medianUnexplainedPct,
    text: r.medianUnexplainedPct === null ? "Not enough trades" : fmtSignedPct(r.medianUnexplainedPct),
    trades: r.tradeCount,
    width: r.medianUnexplainedPct === null || max === 0 ? 0 : (Math.abs(shown(r.medianUnexplainedPct)) / max) * 100,
  }));
  const rank = (i: IndexItem) => (i.pct === null ? -Infinity : shown(i.pct));
  if (type === "dex") return items.sort((a, b) => rank(b) - rank(a) || b.trades - a.trades);
  if (type === "size") return items.sort((a, b) => SIZE_ORDER.indexOf(a.value) - SIZE_ORDER.indexOf(b.value));
  return items.sort((a, b) => a.value.localeCompare(b.value));
}
