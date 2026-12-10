import type { AuditedLeg, DexBreakdownRow } from "@/types/api";
import { AVATAR_ROTATION, type AvatarTone } from "./Avatar";

/** The swap list's filters (05, M5): newest first, worst first, or high confidence only. */
export type LegFilter = "all" | "worst" | "high";

const newestFirst = (a: AuditedLeg, b: AuditedLeg) => b.timestamp - a.timestamp || a.order - b.order;

/**
 * The legs in the order a filter shows them. "Worst first" sorts by unexplained cost, highest first,
 * with legs that were not judged after every judged one (newest first among them).
 */
export function filterLegs(legs: AuditedLeg[], filter: LegFilter): AuditedLeg[] {
  const list = [...legs].sort(newestFirst);
  if (filter === "high") return list.filter((l) => l.confidence === "high");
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
