import { readFileSync } from "node:fs";
import { join } from "node:path";
import Decimal from "decimal.js";

// Development only. The parts page shows the shared components with real figures from the
// hand-checked swaps (tests/fixtures/handcheck/expected.json, made by notebooks/handcheck.ipynb),
// so nothing on it is invented. Strings are parsed with decimal.js and become numbers only here.

type RawLeg = {
  pool_name: string;
  side: "buy" | "sell";
  size_usd: string;
  fee_pct: string;
  fee_is_lower_bound?: boolean;
  total_cost_pct?: string | null;
  impact?: {
    expected_impact_pct?: string | null;
    unexplained_pct?: string | null;
    unexplained_usd?: string | null;
    confidence?: "high" | "medium" | "low";
    grade?: "A" | "B" | "C" | "D" | "F" | null;
  };
  confidence_note?: string;
};

export type DemoLeg = {
  id: string;
  label: string;
  poolName: string;
  side: "buy" | "sell";
  sizeUsd: number;
  feePct: number;
  feeIsLowerBound: boolean;
  totalCostPct: number | null;
  expectedImpactPct: number | null;
  unexplainedPct: number | null;
  unexplainedUsd: number | null;
  confidence: "high" | "medium" | "low";
  grade: "A" | "B" | "C" | "D" | "F" | null;
  note: string | null;
};

const num = (s: string | null | undefined) => (s == null ? null : new Decimal(s).toNumber());

/** Read one hand-checked swap's first leg by id (for example "M2"). */
export function handcheckLeg(id: string): DemoLeg {
  const file = join(process.cwd(), "tests/fixtures/handcheck/expected.json");
  const data = JSON.parse(readFileSync(file, "utf8")) as { swaps: { id: string; label: string; legs: RawLeg[] }[] };
  const swap = data.swaps.find((s) => s.id === id);
  if (!swap) throw new Error(`hand-checked swap ${id} not found`);
  const leg = swap.legs[0];
  return {
    id,
    label: swap.label,
    poolName: leg.pool_name,
    side: leg.side,
    sizeUsd: num(leg.size_usd) ?? 0,
    feePct: num(leg.fee_pct) ?? 0,
    feeIsLowerBound: leg.fee_is_lower_bound ?? false,
    totalCostPct: num(leg.total_cost_pct),
    expectedImpactPct: num(leg.impact?.expected_impact_pct),
    unexplainedPct: num(leg.impact?.unexplained_pct),
    unexplainedUsd: num(leg.impact?.unexplained_usd),
    confidence: leg.impact?.confidence ?? "low",
    grade: leg.impact?.grade ?? null,
    note: leg.confidence_note ?? null,
  };
}
