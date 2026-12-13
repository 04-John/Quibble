import type { AuditResponse, PretradeResponse } from "@/types/api";
import { mainDriver } from "./findings";
import { fmtCount, fmtPct, fmtUsd } from "./format";
import { cheapestPool, headline, poolLabel, usdRangeText } from "./pretrade-data";

/**
 * The plain-language lead sentences that open each page (owner, 12 Dec 2026, night: "every page
 * answers its question in its first line, then the details"). Built only from the response's own
 * fields; a figure that cannot be judged is never guessed.
 */

/**
 * The wallet report's first line (owner, 12 Dec 2026, night), exact about what the figure covers:
 * "Of your last {n} swaps, the {k} we could fully measure cost {$x} extra beyond fees and price
 * impact." {n} is the report's swap count (`totalLegs`), {k} the fully judged swaps (`judgedLegs`) that
 * `totalUnexplainedUsd` is summed over. "Most of it came from {pool}." follows only when the Main
 * driver finding holds, the total is extra and the pool's extra is no more than it; when the pool cost
 * more than the total, "The costliest pool was {pool}." (owner, 13 Dec 2026). "Less than expected" at or below −$0.005 (the report's
 * green); "what fees and price impact explain" when it rounds to $0.00; when every swap was measured,
 * "Your last {n} swaps cost …", which is then exact; when none was, it says so.
 */
export function reportLead(audit: Pick<AuditResponse, "legs" | "swaps" | "summary">, whose: "your" | "wallet" = "your"): string {
  const s = audit.summary;
  const n = s.totalLegs;
  const k = s.judgedLegs;
  const total = s.totalUnexplainedUsd;
  // On a shared link (/r/) the reader is rarely the wallet's owner: "this wallet's", same sentence (owner, 13 Dec 2026).
  const owner = whose === "your" ? "your" : "this wallet's";
  const last = n === 1 ? `${owner} last swap` : `${owner} last ${fmtCount(n)} swaps`;
  const cap = (t: string) => t.charAt(0).toUpperCase() + t.slice(1);
  if (total === null || k === 0) {
    return n === 1
      ? `${cap(last)} could not be fully measured, so there is no extra cost to show.`
      : `None of ${last} could be fully measured, so there is no extra cost to show.`;
  }
  const who = k >= n ? cap(last) : `Of ${last}, the ${k === 1 ? "one" : fmtCount(k)} we could fully measure`;
  const amount = fmtUsd(Math.abs(total));
  if (total <= -0.005) return `${who} cost ${amount} less than expected.`;
  if (amount === "$0.00") return `${who} cost what fees and price impact explain.`;
  const driver = mainDriver(audit);
  // Owner, 13 Dec 2026: when the pool alone cost more than the total, it was the costliest, not "most of it".
  const pool = driver ? (driver.overNet ? ` The costliest pool was ${driver.pool}.` : ` Most of it came from ${driver.pool}.`) : "";
  return `${who} cost ${amount} extra beyond fees and price impact.${pool}`;
}

/**
 * The pre-trade check's first line: the pool with the lowest likely cost and its likely cost in USD,
 * the same figures as the headline below it. Null when no pool can be estimated (the headline then says so).
 */
export function pretradeLead(res: PretradeResponse, name: string): string | null {
  const h = headline(res);
  const pool = cheapestPool(res.pools);
  if (h.kind === "none" || !pool) return null;
  const likely = h.kind === "range" ? usdRangeText(h.low, h.high) : h.value;
  return `Cheapest place to ${res.side} $${fmtCount(res.sizeUsd)} of ${name} right now: ${poolLabel(pool, res.pools)}, likely ${likely}${h.atLeast ? " or more" : ""}.`;
}

/**
 * What the wallet grade is set on (SPEC 4.7 "Wallet grade"), for its tooltip: the graded swaps (every
 * leg fully measured) and their extra cost over what went in. Null when there is no grade.
 */
export function walletGradeNote(s: AuditResponse["summary"]): string | null {
  if (s.walletGrade === null || s.walletGradePct === null) return null;
  const k = s.walletGradeSwaps;
  // Graded swaps are transactions: a routed trade's every swap (leg) must be fully measured (owner, 13 Dec 2026).
  const swaps = k === 1 ? "the one transaction" : `the ${fmtCount(k)} transactions`;
  const pct = fmtPct(Math.abs(s.walletGradePct));
  const cost = pct === "0.00%" ? "cost what fees and price impact explain" : s.walletGradePct > 0 ? `cost ${pct} extra over what went in` : `cost ${pct} less than expected over what went in`;
  return `Wallet grade ${s.walletGrade}: ${swaps} whose every swap could be fully measured ${cost}. The same bands as each swap's grade.`;
}
