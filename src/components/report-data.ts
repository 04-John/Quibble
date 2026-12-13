import type { AuditedLeg, AuditResponse, DexBreakdownRow } from "@/types/api";
import { AVATAR_ROTATION, type AvatarTone } from "./Avatar";
import { fmtCount } from "./format";

/** The swap list's filters (05, M5): newest first, worst first, high confidence only, or judged against peers only. */
export type LegFilter = "all" | "worst" | "high" | "peers";

/**
 * Judged against peers only (SPEC 4.5): no unexplained cost, but a peer verdict. Such legs count in
 * neither the grade counts nor the unexplained totals (owner, 11 Dec 2026).
 */
export const peerOnly = (leg: AuditedLeg): boolean => leg.unexplainedPct === null && leg.peerVerdict !== null;

/**
 * The judged share (05, M4; owner, 11 Dec 2026): fully judged legs, legs judged against peers only, and
 * their total out of every leg. `peers` is null for audits saved before peer verdicts existed.
 */
export function judgedShare(summary: AuditResponse["summary"]): { full: number; peers: number | null; total: number; of: number } {
  const peers = summary.peerJudgedLegs;
  return { full: summary.judgedLegs, peers, total: summary.judgedLegs + (peers ?? 0), of: summary.totalLegs };
}

/**
 * Coverage in one line (09; owner, 13 Dec 2026): "81 of 100 swaps could be judged: 50 fully measured, 31
 * judged against peers only." From `judgedShare`; audits saved before peer verdicts give the total alone.
 */
export function coverageText(summary: AuditResponse["summary"]): string {
  const j = judgedShare(summary);
  const head = `${fmtCount(j.total)} of ${fmtCount(j.of)} ${j.of === 1 ? "swap" : "swaps"} could be judged`;
  return j.peers === null ? `${head}.` : `${head}: ${fmtCount(j.full)} fully measured, ${fmtCount(j.peers)} judged against peers only.`;
}

/** The list's filters: "Judged against peers" only when some leg was judged that way. */
export function legFilters(legs: AuditedLeg[]): { value: LegFilter; label: string }[] {
  const base: { value: LegFilter; label: string }[] = [
    { value: "all", label: "All" },
    { value: "worst", label: "Worst first" },
    { value: "high", label: "High confidence" },
  ];
  return legs.some(peerOnly) ? [...base, { value: "peers", label: "Judged against peers" }] : base;
}

/** What an empty filtered list says. */
export const EMPTY_FILTER_TEXT: Record<LegFilter, string> = {
  all: "No swaps were audited.",
  worst: "No swaps were audited.",
  high: "No swap was audited at high confidence.",
  peers: "No swap was judged against peers only.",
};

const newestFirst = (a: AuditedLeg, b: AuditedLeg) => b.timestamp - a.timestamp || a.order - b.order;

/**
 * The legs in the order a filter shows them. "Worst first" sorts by unexplained cost, highest first,
 * with legs that were not judged after every judged one (newest first among them).
 */
export function filterLegs(legs: AuditedLeg[], filter: LegFilter): AuditedLeg[] {
  const list = [...legs].sort(newestFirst);
  if (filter === "high") return list.filter((l) => l.confidence === "high");
  if (filter === "peers") return list.filter(peerOnly);
  if (filter === "worst") {
    return list.sort((a, b) => {
      if (a.unexplainedPct === null || b.unexplainedPct === null) return (a.unexplainedPct === null ? 1 : 0) - (b.unexplainedPct === null ? 1 : 0);
      return b.unexplainedPct - a.unexplainedPct;
    });
  }
  return list;
}

/** By DEX (05): each DEX's median as a bar, its width against the largest median's size. */
export function dexBars(rows: DexBreakdownRow[]): { row: DexBreakdownRow; width: number | null }[] {
  const max = Math.max(0, ...rows.map((r) => Math.abs(r.medianUnexplainedPct ?? 0)));
  return [...rows]
    .sort((a, b) => (b.medianUnexplainedPct ?? -Infinity) - (a.medianUnexplainedPct ?? -Infinity))
    .map((row) => ({ row, width: row.medianUnexplainedPct === null || max === 0 ? null : (Math.abs(row.medianUnexplainedPct) / max) * 100 }));
}

/** Pixel heights of the per-swap chart's halves (`.cols .up` and `.dn` in the stylesheet). */
export const UP_PX = 100;
export const DOWN_PX = 40;

/**
 * Unexplained cost per swap (05; SPEC 3: bars about zero, oldest first), judged legs only. One scale for
 * both halves, so a bar's height compares across zero; the larger side fills its half.
 */
export function swapColumns(legs: AuditedLeg[]): { leg: AuditedLeg; up: number; down: number }[] {
  const judged = legs.filter((l): l is AuditedLeg & { unexplainedPct: number } => l.unexplainedPct !== null);
  judged.sort((a, b) => a.timestamp - b.timestamp || a.order - b.order);
  const maxUp = Math.max(0, ...judged.map((l) => l.unexplainedPct));
  const maxDown = Math.max(0, ...judged.map((l) => -l.unexplainedPct));
  const perUnit = Math.max(maxUp / UP_PX, maxDown / DOWN_PX);
  return judged.map((leg) => ({
    leg,
    up: perUnit > 0 && leg.unexplainedPct > 0 ? leg.unexplainedPct / perUnit : 0,
    down: perUnit > 0 && leg.unexplainedPct < 0 ? -leg.unexplainedPct / perUnit : 0,
  }));
}

/** True when any judged leg's fee is a lower bound, so the wallet's fee total is one too (SPEC 3, fallback markers). */
export function feeIsLowerBound(legs: AuditedLeg[]): boolean {
  return legs.some((l) => l.confidence !== "low" && l.feeIsLowerBound);
}

/** A token's avatar: the first three letters of its symbol, its tone fixed per symbol within the report. */
export function avatarFor(symbol: string | null, symbols: string[]): { code: string; tone: AvatarTone } {
  const s = symbol ?? "?";
  const i = Math.max(0, symbols.indexOf(s));
  return { code: s.replace(/[^A-Za-z0-9$]/g, "").slice(0, 3).toUpperCase() || "?", tone: AVATAR_ROTATION[i % AVATAR_ROTATION.length] };
}
