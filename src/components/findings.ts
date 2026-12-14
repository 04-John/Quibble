import Decimal from "decimal.js";
import type { AuditedLeg, AuditResponse } from "@/types/api";
import { notJudgedReason } from "./confidence-reasons";
import { MIN_COSTLY_USD, pairOf } from "./costliest";
import { dexName } from "./dex-names";
import { fmtBp, fmtCount, fmtUsd, fmtUsdSigned } from "./format";

/**
 * Plain-language findings for screen 05 and M4 (SPEC 3, "Plain-language findings"; templates and
 * conditions decided by the owner, 11 Dec 2026). Each finding is a fixed template filled with the
 * audit's own figures, shown only when its condition holds, never advice. At most three, in a fixed
 * order: main driver, peers, size, routing, clean result, fees and unexplained. Coverage is not one of
 * the three: when any swap is unjudged it is always shown as its own line under them.
 *
 * "Swap" here is a leg (a priced trade in one pool), as the report counts swaps; the routing finding
 * compares whole transactions. "Judged" is a leg with an unexplained cost (medium or high confidence).
 */

export type FindingKind = "driver" | "peers" | "size" | "routing" | "clean" | "fees";
export type Finding = { kind: FindingKind; text: string; mark: string };

export const MAX_FINDINGS = 3;
export const DRIVER_SHARE = 0.4;
export const SIZE_MIN_EACH = 5;
export const ROUTING_MIN_EACH = 3;
export const CLEAN_SHARE = 0.7;
/** Size and routing hide when their two groups, as displayed in bp, differ by less than this (owner, 12 Dec 2026). */
export const MIN_GAP_BP = 1;

/** A dollar-weighted percent as displayed: basis points rounded to one decimal. */
const shownBp = (pct: number) => new Decimal(pct).times(100).toDecimalPlaces(1, Decimal.ROUND_HALF_UP);
const bp = (pct: number) => fmtBp(pct) as string;
/**
 * A group's extra cost in words (owner, 12 Dec 2026, late night): "25.0 bp less than expected" when it is
 * below zero, never "cost −25.0 bp extra"; otherwise "3.0 bp extra".
 */
export const extraPhrase = (pct: number): string => {
  const t = bp(pct);
  return t.startsWith("\u2212") ? `${t.slice(1)} less than expected` : `${t} extra`;
};
/** True when two groups' displayed figures differ by at least MIN_GAP_BP. */
export const gapHolds = (a: number, b: number) => shownBp(a).minus(shownBp(b)).abs().gte(MIN_GAP_BP);

type Audit = Pick<AuditResponse, "legs" | "swaps" | "summary">;
type JudgedLeg = AuditedLeg & { unexplainedUsd: number; unexplainedPct: number };

const judged = (legs: AuditedLeg[]): JudgedLeg[] => legs.filter((l): l is JudgedLeg => l.unexplainedPct !== null && l.unexplainedUsd !== null);
const swaps = (n: number) => `${fmtCount(n)} swap${n === 1 ? "" : "s"}`;
const sum = (xs: number[]) => xs.reduce((a, x) => a.plus(x), new Decimal(0));
/** Dollar-weighted extra cost of a group in percent: Σ unexplained USD ÷ Σ swapped USD (owner, 11 Dec 2026). */
export function weightedPct(group: { unexplainedUsd: number; sizeUsd: number }[]): number {
  return sum(group.map((g) => g.unexplainedUsd)).div(sum(group.map((g) => g.sizeUsd))).times(100).toNumber();
}

/** Median of the judged legs' sizes, the cut for the size finding (owner, 11 Dec 2026). */
export function medianSize(legs: { sizeUsd: number }[]): number {
  const s = legs.map((l) => l.sizeUsd).sort((a, b) => a - b);
  const m = Math.floor(s.length / 2);
  return s.length % 2 ? s[m] : new Decimal(s[m - 1]).plus(s[m]).div(2).toNumber();
}

/**
 * The main driver (owner, 12 Dec 2026, night): measured on the extra cost only, the unexplained USD of
 * the judged legs where it is above zero. The pool with the most extra cost, its legs that cost extra,
 * their sum, and its share of the wallet's extra cost, which can never pass 100%. Null when no judged
 * leg cost extra. The finding and M4's card both read this, so they always agree.
 */
export function driverOf(audit: Audit): { legs: AuditedLeg[]; usd: Decimal; share: Decimal } | null {
  const extra = judged(audit.legs).filter((l) => l.unexplainedUsd > 0);
  const total = sum(extra.map((l) => l.unexplainedUsd));
  if (total.lte(0)) return null;
  const pools = new Map<string, JudgedLeg[]>();
  for (const l of extra) pools.set(l.poolAddress, [...(pools.get(l.poolAddress) ?? []), l]);
  let best: { legs: JudgedLeg[]; usd: Decimal } | null = null;
  for (const group of pools.values()) {
    const usd = sum(group.map((l) => l.unexplainedUsd));
    if (!best || usd.gt(best.usd)) best = { legs: group, usd };
  }
  return best && { legs: best.legs, usd: best.usd, share: best.usd.div(total) };
}

const driverMark = (leg: AuditedLeg) => (leg.baseSymbol ?? "?").replace(/[^A-Za-z0-9$]/g, "").slice(0, 3).toUpperCase() || "?";

/**
 * The main driver when it holds: at least 40% of the extra cost, and at least $0.01 (the costliest
 * swaps' floor), with its pool named as "{pair} on {DEX}". The finding and the report's lead sentence
 * both read this, so "Most of it came from …" is said only when the finding is.
 */
export function mainDriver(audit: Audit): { pool: string; legs: AuditedLeg[]; usd: Decimal; net: Decimal; overNet: boolean } | null {
  const d = driverOf(audit);
  if (!d || d.share.lt(DRIVER_SHARE) || d.usd.lt(MIN_COSTLY_USD)) return null;
  const first = d.legs[0];
  // The net extra cost over every fully judged leg: the report's total. When the pool alone cost more
  // than that, swaps that cost less than expected brought the total down (owner, 13 Dec 2026).
  const net = sum(judged(audit.legs).map((l) => l.unexplainedUsd));
  return { pool: `${pairOf(first)} on ${dexName(first.dex)}`, legs: d.legs, usd: d.usd, net, overNet: d.usd.gt(net) };
}

/** What swaps that cost less than expected brought the total to: "$1.05", or below zero. The MCP answer reuses it. */
export const netText = (net: Decimal) => {
  const shown = fmtUsd(net.abs().toNumber());
  return net.lt(0) && shown !== "$0.00" ? `brought the total below zero: ${shown} less than expected` : `brought the total down to ${fmtUsd(Math.max(0, net.toNumber()))}`;
};

/** Main driver finding (SPEC "What stands out"). */
export function driverFinding(audit: Audit): Finding | null {
  const d = mainDriver(audit);
  if (!d) return null;
  return {
    kind: "driver",
    mark: driverMark(d.legs[0]),
    // Owner, 13 Dec 2026: "Most of" only when the pool's extra is no more than the total.
    text: d.overNet
      ? `${d.pool} cost the most: ${fmtUsd(d.usd.toNumber())} extra across ${swaps(d.legs.length)}. Swaps that cost less than expected ${netText(d.net)}.`
      : `Most of your extra cost came from ${d.pool}: ${swaps(d.legs.length)}, ${fmtUsd(d.usd.toNumber())} of the extra cost.`,
  };
}

/**
 * M4's second card, as drawn: the driver pool's share of the extra cost, whole percent, and its swaps
 * that cost extra. Null (the high-confidence card instead) only when no judged leg cost extra.
 */
export function driverCard(audit: Audit): { share: string; text: string } | null {
  const d = driverOf(audit);
  if (!d) return null;
  const n = d.legs.length;
  return {
    share: `${d.share.times(100).toDecimalPlaces(0, Decimal.ROUND_HALF_UP).toString()}%`,
    text: `Of the extra cost is ${n === 1 ? "one" : fmtCount(n)} ${pairOf(d.legs[0])} swap${n === 1 ? "" : "s"}`,
  };
}

/** Size: at least 5 judged legs above the median size and at least 5 at or below it, 1.0 bp apart or more. */
export function sizeFinding(audit: Audit): Finding | null {
  const legs = judged(audit.legs);
  if (legs.length === 0) return null;
  const cut = medianSize(legs);
  const over = legs.filter((l) => l.sizeUsd > cut);
  const under = legs.filter((l) => l.sizeUsd <= cut);
  if (over.length < SIZE_MIN_EACH || under.length < SIZE_MIN_EACH) return null;
  const [p, q] = [weightedPct(over), weightedPct(under)];
  if (!gapHolds(p, q)) return null;
  return { kind: "size", mark: "$", text: `Swaps over ${fmtUsd(cut)} cost ${extraPhrase(p)} on average; smaller ones ${extraPhrase(q)}.` };
}

/** Routing: at least 3 graded routed transactions and 3 graded direct ones, weighted by input USD, 1.0 bp apart or more. */
export function routingFinding(audit: Audit): Finding | null {
  const graded = audit.swaps
    .filter((s) => s.status === "graded" && s.unexplainedUsd !== null && s.inputUsd !== null && s.inputUsd > 0)
    .map((s) => ({ legCount: s.legCount, unexplainedUsd: s.unexplainedUsd as number, sizeUsd: s.inputUsd as number }));
  const routed = graded.filter((s) => s.legCount > 1);
  const direct = graded.filter((s) => s.legCount === 1);
  if (routed.length < ROUTING_MIN_EACH || direct.length < ROUTING_MIN_EACH) return null;
  const [p, q] = [weightedPct(routed), weightedPct(direct)];
  if (!gapHolds(p, q)) return null;
  return { kind: "routing", mark: "2+", text: `Routed swaps cost ${extraPhrase(p)} on average; direct swaps ${extraPhrase(q)}.` };
}

/** Clean result: at least 70% of judged legs graded A or B. */
export function cleanFinding(audit: Audit): Finding | null {
  const legs = judged(audit.legs);
  const good = legs.filter((l) => l.grade === "A" || l.grade === "B").length;
  if (legs.length === 0 || new Decimal(good).div(legs.length).lt(CLEAN_SHARE)) return null;
  const m = legs.length;
  return { kind: "clean", mark: "A", text: `${fmtCount(good)} of ${fmtCount(m)} fully measured swap${m === 1 ? "" : "s"} ${good === 1 ? "was" : "were"} graded A or B.` };
}

/** Fees and unexplained: whenever any transaction is fully judged and the audit records the sums. */
export function feesFinding(audit: Audit): Finding | null {
  const { totalFeeUsd, totalUnexplainedUsd } = audit.summary;
  if (!audit.swaps.some((s) => s.status === "graded") || totalFeeUsd === null || totalUnexplainedUsd === null) return null;
  // A fee read as "at least" makes the sum a lower bound, as the report's cost bar says.
  const atLeast = judged(audit.legs).some((l) => l.feeIsLowerBound) ? "at least " : "";
  return { kind: "fees", mark: "%", text: `Pool fees were ${atLeast}${fmtUsd(totalFeeUsd)}; the unexplained part was ${fmtUsdSigned(totalUnexplainedUsd)}.` };
}

/**
 * Peers: "In {k} of {n} swaps, you paid more than most traders in the same pool." From the peer
 * verdicts (SPEC 4.5): n is the legs with a verdict, judged against peers included, and k those in the
 * "costlier" band. Shown when k is at least 1.
 */
export function peersFinding(audit: Pick<AuditResponse, "legs">): Finding | null {
  const withVerdict = audit.legs.filter((l) => l.peerVerdict !== null);
  const k = withVerdict.filter((l) => l.peerVerdict?.band === "costlier").length;
  if (k === 0) return null;
  return { kind: "peers", mark: "vs", text: `In ${fmtCount(k)} of ${swaps(withVerdict.length)} compared with peers, you paid more than most traders in the same pool.` };
}

/** The findings in the owner's order, the first three whose condition holds. */
export function findings(audit: Audit): Finding[] {
  return [driverFinding(audit), peersFinding(audit), sizeFinding(audit), routingFinding(audit), cleanFinding(audit), feesFinding(audit)]
    .filter((f): f is Finding => f !== null)
    .slice(0, MAX_FINDINGS);
}

const mode = (xs: string[]): string => {
  const counts = new Map<string, number>();
  for (const x of xs) counts.set(x, (counts.get(x) ?? 0) + 1);
  return [...counts].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]))[0][0];
};

/**
 * Coverage, always shown under the findings when any swap is unjudged (neither fully judged nor judged
 * against peers, SPEC 4.5): the most common reason among
 * the unjudged legs and the DEX where that reason is most common.
 */
export function coverageLine(audit: Pick<AuditResponse, "legs">): { count: number; text: string } | null {
  // A leg judged against peers (SPEC 4.5) counts as judged here.
  const unjudged = audit.legs.filter((l) => l.unexplainedPct === null && l.peerVerdict === null);
  if (unjudged.length === 0) return null;
  const reason = mode(unjudged.map((l) => notJudgedReason(l.confidenceReasons)));
  const dex = mode(unjudged.filter((l) => notJudgedReason(l.confidenceReasons) === reason).map((l) => dexName(l.dex)));
  const n = unjudged.length;
  return {
    count: n,
    text: `${swaps(n)} couldn't be judged, mostly because ${reason.charAt(0).toLowerCase()}${reason.slice(1)} on ${dex}.`,
  };
}
