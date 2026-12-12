import type { SampleLabel } from "@/config/samples";
import type { AuditResponse, IndexResponse } from "@/types/api";
import { fmtCount, fmtDay, fmtUsdSigned, shortAddress } from "./format";
import { allRow, fmtBp, latestDate, totalTrades } from "./index-data";
import { swapCountText, windowDays } from "./ShareCard";

/**
 * The real figures on 01 Home (owner, 12 Dec 2026): the sample wallets' saved audits and the index, shown
 * exactly as their own screens show them (the report's hero, 10's headline). No figure is made up here:
 * when a part cannot be read, its block is hidden (null), never filled with a placeholder.
 */

/** The avatar tone of each sample on 01, as drawn (green, blue, ink); the labels are lane A's (`SAMPLE_WALLETS`). */
export const SAMPLE_TONE: Record<SampleLabel, "g" | "b" | ""> = { "Mostly low-cost swaps": "g", "Typical swaps": "b", "Costlier swaps": "" };

/** The sample in 01's hero card and behind "Sample report" (owner, 12 Dec 2026). */
export const HERO_LABEL: SampleLabel = "Costlier swaps";

/** A sample's report: lane A serves its latest saved audit at any age (re-run only after a method version change). */
export const sampleHref = (address: string) => `/wallet/${address}`;

/**
 * 01's hero card: the report's headline figures for one saved audit. No peer rank (owner, 12 Dec 2026,
 * late night): the card shows the wallet grade, the extra cost, the swap count and period; the rank stays
 * in the report.
 */
export function heroFigures(audit: AuditResponse) {
  const s = audit.summary;
  const bar =
    s.totalFeeUsd !== null && s.totalImpactUsd !== null && s.totalUnexplainedUsd !== null
      ? { feePct: s.totalFeeUsd, impactPct: s.totalImpactUsd, unexplainedPct: s.totalUnexplainedUsd }
      : null;
  return {
    wallet: `${shortAddress(audit.wallet)}, ${swapCountText(audit)}`,
    total: s.totalUnexplainedUsd === null ? "Not judged" : fmtUsdSigned(s.totalUnexplainedUsd),
    /** A total at or below −$0.005 (paid less than expected) is green, as the report's hero shows it. */
    better: s.totalUnexplainedUsd !== null && s.totalUnexplainedUsd <= -0.005,
    period: `extra cost, ${windowDays(audit)} days to ${fmtDay(audit.window.end)}`,
    bar,
  };
}

/**
 * A sample card in "Open a sample report": the extra cost in $ over the judged legs, as the report's hero
 * shows it, green at −$0.005 or below, as there; the card adds the wallet grade. No peer rank (owner,
 * 12 Dec 2026, late night): side by side, "Typical swaps" ranked worse than "Costlier swaps".
 */
export function sampleCardFigures(audit: AuditResponse) {
  const s = audit.summary;
  return {
    total: s.totalUnexplainedUsd === null ? "Not judged" : fmtUsdSigned(s.totalUnexplainedUsd),
    better: s.totalUnexplainedUsd !== null && s.totalUnexplainedUsd <= -0.005,
    caption: "extra cost",
  };
}

/** "Saved 12 Dec 2026" when every sample was saved that day, else the span of days. */
export function savedText(audits: AuditResponse[]): string | null {
  if (audits.length === 0) return null;
  const days = [...new Set(audits.map((a) => a.createdAt).sort((x, y) => x - y).map(fmtDay))];
  return days.length === 1 ? `Saved ${days[0]}` : `Saved ${days[0]} to ${days.at(-1)}`;
}

/**
 * 01's index band, from the same figures 10 leads with (owner, 11 Dec 2026): the latest day's median total
 * cost in bp over every tracked pool, the trades analysed over the range and the pools with trades that day.
 * Null when the index has no day or the headline or pool count was not recorded.
 */
export function indexBand(index: IndexResponse) {
  const date = latestDate(index);
  if (!date) return null;
  const all = allRow(index, date);
  const headline = fmtBp(all?.medianTotalPct ?? null);
  if (!all || headline === null || all.pools === null) return null;
  return {
    headline,
    caption: `Median total cost per trade, every tracked pool, ${fmtDay(Date.parse(`${date}T00:00:00Z`) / 1000)}`,
    trades: fmtCount(totalTrades(index)),
    pools: fmtCount(all.pools),
  };
}
