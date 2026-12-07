// Grades (SPEC 4.7), set on the unexplained remainder so a large trade in a
// thin pool is not punished for costs it could not avoid. The cut-offs are
// provisional until Phase 5 resets them from the real distribution.

import { D, dec, type DecimalInput } from "./decimal";
import type { Confidence } from "./confidence";

export type Grade = "A" | "B" | "C" | "D" | "F";

/** SPEC 4.7: A ≤ 0.10 < B ≤ 0.50 < C ≤ 1.00 < D ≤ 2.50 < F, in percent. Provisional. */
export const GRADE_BANDS: readonly { grade: Grade; upTo: D | null }[] = [
  { grade: "A", upTo: new D("0.10") },
  { grade: "B", upTo: new D("0.50") },
  { grade: "C", upTo: new D("1.00") },
  { grade: "D", upTo: new D("2.50") },
  { grade: "F", upTo: null },
];

/**
 * SPEC 4.7 and 4.6: a leg's grade from its unexplained cost in percent. A
 * negative remainder is an A. Low-confidence legs, and legs with no
 * unexplained cost, have no grade.
 */
export function legGrade(a: { unexplainedPct: DecimalInput | null; confidence: Confidence }): Grade | null {
  if (a.confidence === "low" || a.unexplainedPct === null) return null;
  const u = dec(a.unexplainedPct);
  return GRADE_BANDS.find((b) => b.upTo === null || u.lte(b.upTo))!.grade;
}
