/** One segment of a cost bar: which part of the cost it is, and its share of the bar in percent. */
export type CostSegment = { part: "fee" | "impact" | "unexplained" | "better"; share: number };

/**
 * Split a leg's or wallet's cost into the three bar segments (DESIGN.md, Cost bar): fee, expected
 * impact, unexplained. Display only: inputs are the engine's percentages as they reach the page
 * (percent units), and each width is that part's size against the sum of all three sizes. A negative
 * unexplained cost (better than expected) keeps its size and is drawn green ("better").
 * Returns null when any part was not judged, so no bar is drawn for it (hard rule 3).
 */
export function costShares(feePct: number | null, impactPct: number | null, unexplainedPct: number | null): CostSegment[] | null {
  if (feePct === null || impactPct === null || unexplainedPct === null) return null;
  const parts = [Math.abs(feePct), Math.abs(impactPct), Math.abs(unexplainedPct)];
  const total = parts[0] + parts[1] + parts[2];
  if (!(total > 0)) return null;
  return [
    { part: "fee", share: (parts[0] / total) * 100 },
    { part: "impact", share: (parts[1] / total) * 100 },
    { part: unexplainedPct < 0 ? "better" : "unexplained", share: (parts[2] / total) * 100 },
  ];
}

const NAMES: Record<CostSegment["part"], string> = {
  fee: "fee",
  impact: "expected impact",
  unexplained: "unexplained",
  better: "better than expected",
};

/** The bar's text alternative, e.g. "Fee 63 percent, expected impact 1 percent, unexplained 36 percent". */
export function costBarLabel(segments: CostSegment[]): string {
  const text = segments.map((s) => `${NAMES[s.part]} ${Math.round(s.share)} percent`).join(", ");
  return text.charAt(0).toUpperCase() + text.slice(1);
}
