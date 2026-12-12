import type { AuditResponse, PretradeResponse } from "@/types/api";
import { mainDriver } from "./findings";
import { fmtCount, fmtUsd } from "./format";
import { cheapestPool, headline, poolLabel } from "./pretrade-data";

/**
 * The plain-language lead sentences that open each page (owner, 12 Dec 2026, night: "every page
 * answers its question in its first line, then the details"). Built only from the response's own
 * fields; a figure that cannot be judged is never guessed.
 */

/** "Your last 100 swaps" / "Your last swap", counted as the report's hero counts them. */
function lastSwaps(n: number): string {
  return n === 1 ? "Your last swap" : `Your last ${fmtCount(n)} swaps`;
}

/**
 * The wallet report's first line: the extra cost beyond fees and price impact over the judged swaps
 * (`summary.totalUnexplainedUsd`), and the main driver's pool when the "Most of your extra cost" finding
 * holds and the total is extra. "Less than expected" when the total is negative (the report's green,
 * at or below −$0.005); "what fees and price impact explain" when it rounds to $0.00, as the swap page
 * says for a single swap.
 */
export function reportLead(audit: Pick<AuditResponse, "legs" | "swaps" | "summary">): string {
  const s = audit.summary;
  const who = lastSwaps(s.totalLegs);
  const total = s.totalUnexplainedUsd;
  if (total === null) return `${who} could not be judged, so there is no extra cost to show.`;
  const amount = fmtUsd(Math.abs(total));
  if (total <= -0.005) return `${who} cost ${amount} less than expected.`;
  if (amount === "$0.00") return `${who} cost what fees and price impact explain.`;
  const driver = mainDriver(audit);
  return `${who} cost ${amount} extra beyond fees and price impact.${driver ? ` Most of it came from ${driver.pool}.` : ""}`;
}

/**
 * The pre-trade check's first line: the pool with the lowest likely cost and its likely cost in USD,
 * the same figures as the headline below it. Null when no pool can be estimated (the headline then says so).
 */
export function pretradeLead(res: PretradeResponse, name: string): string | null {
  const h = headline(res);
  const pool = cheapestPool(res.pools);
  if (h.kind === "none" || !pool) return null;
  const likely = h.kind === "range" ? `${h.low}–${h.high}` : h.value;
  return `Cheapest place to ${res.side} $${fmtCount(res.sizeUsd)} of ${name} right now: ${poolLabel(pool, res.pools)}, likely ${likely}${h.atLeast ? " or more" : ""}.`;
}
