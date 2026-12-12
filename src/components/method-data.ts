import Decimal from "decimal.js";
import candidatesFile from "../../data/pool-selection/candidates.json";
import handcheckFile from "../../tests/fixtures/handcheck/expected.json";
import fitCoverageFile from "@/data/published/fit-coverage.json";
import trackedPoolsFile from "@/data/tracked-pools.json";
import { fixed2 } from "./format";

// Figures for screen 14 Method, read from the repo's own records so none is typed by hand (hard
// rule 2): the judged share by tier from src/data/published/fit-coverage.json, the tracked pool list
// and its selection record, and the worked example from a hand-checked swap (SPEC 10.1). Read at
// build time; the page is static. Rule constants (windows, minimums, grade bands) come from the engine.

type Counts = { trades: number; judged: number; high: number; medium: number; judgedPct: number };
export type FitCoverageFile = {
  _meta: { day: string };
  pools: number;
  adopted: Counts;
  byTier: Record<string, { adopted: Counts }>;
};

export type TrackedPoolsFile = {
  _meta: {
    chosen_at: string;
    rules: { minAgeDays: number; minTx24h: number; dexShare: number; feePathDexes: string[]; pollMinutes: number };
    excluded: Record<string, number>;
    quality_exclusions: { name: string; dex: string; reason: string }[];
    additions: { approved_at: string; pools: number };
  };
  pools: { dex: string; tier: number }[];
};

export type Band = { tier: number; volMin: number; volMax?: number };

type HandcheckLeg = {
  pool_name: string;
  side: "buy" | "sell";
  size_usd: string;
  fee_pct: string;
  fee_is_lower_bound?: boolean;
  total_cost_pct: string | null;
  impact?: { expected_impact_pct?: string | null; unexplained_pct?: string | null; confidence?: string; grade?: string | null };
};
export type HandcheckFile = { swaps: { id: string; label: string; tx_hash: string; legs: HandcheckLeg[] }[] };

export type TierCoverage = { tier: number; volMin: number; volMax: number | null; trades: number; judgedPct: number; pools: number };

/** SPEC 4.4 "Measured before deciding": the judged share (high or medium) of one day's stored trades, by tier. */
export function coverageByTier(a: { coverage: FitCoverageFile; bands: Band[]; tracked: TrackedPoolsFile }): {
  day: string;
  pools: number;
  trades: number;
  judgedPct: number;
  tiers: TierCoverage[];
} {
  const tiers = Object.keys(a.coverage.byTier)
    .map(Number)
    .sort((x, y) => x - y)
    .map((tier) => {
      const own = a.bands.filter((b) => b.tier === tier);
      const max = own.map((b) => b.volMax);
      return {
        tier,
        volMin: Math.min(...own.map((b) => b.volMin)),
        volMax: max.includes(undefined) ? null : Math.max(...(max as number[])),
        trades: a.coverage.byTier[tier].adopted.trades,
        judgedPct: a.coverage.byTier[tier].adopted.judgedPct,
        pools: a.tracked.pools.filter((p) => p.tier === tier).length,
      };
    });
  return { day: a.coverage._meta.day, pools: a.coverage.pools, trades: a.coverage.adopted.trades, judgedPct: a.coverage.adopted.judgedPct, tiers };
}

/** How the tracked pools were chosen and what was left out (owner, 5 Dec 2026; additions 6 Dec). */
export function poolSelection(tracked: TrackedPoolsFile) {
  const m = tracked._meta;
  const byDex = new Map<string, number>();
  for (const p of tracked.pools) byDex.set(p.dex, (byDex.get(p.dex) ?? 0) + 1);
  return {
    total: tracked.pools.length,
    chosenAt: m.chosen_at,
    rules: m.rules,
    byDex: [...byDex.entries()].sort((x, y) => y[1] - x[1]),
    excluded: Object.entries(m.excluded).sort((x, y) => y[1] - x[1]),
    quality: m.quality_exclusions,
    additions: m.additions,
  };
}

export type WorkedExample = {
  id: string;
  txHash: string;
  poolName: string;
  side: "buy" | "sell";
  sizeUsd: number;
  feeIsLowerBound: boolean;
  confidence: string;
  grade: string;
  /** Two-decimal strings, as displayed; total − fee − impact = unexplained holds for these strings. */
  total: string;
  fee: string;
  impact: string;
  unexplained: string;
  /** The parts as numbers in percent units, for the cost bar. */
  parts: { fee: number; impact: number; unexplained: number };
};

/**
 * SPEC 3 "one worked example": a hand-checked leg with all three parts. Throws when the two-decimal
 * figures would not add up as printed, so the page never shows arithmetic that does not hold.
 */
export function workedExample(file: HandcheckFile, id: string): WorkedExample {
  const swap = file.swaps.find((s) => s.id === id);
  const leg = swap?.legs[0];
  const imp = leg?.impact;
  if (!swap || !leg || leg.total_cost_pct == null || imp?.expected_impact_pct == null || imp.unexplained_pct == null || !imp.grade) {
    throw new Error(`hand-checked swap ${id} has no full cost split`);
  }
  const r = (s: string) => fixed2(new Decimal(s).toFixed(2));
  const [total, fee, impact, unexplained] = [leg.total_cost_pct, leg.fee_pct, imp.expected_impact_pct, imp.unexplained_pct].map(r);
  if (!new Decimal(total).minus(fee).minus(impact).eq(unexplained)) {
    throw new Error(`hand-checked swap ${id}: ${total} − ${fee} − ${impact} ≠ ${unexplained} at two decimals`);
  }
  return {
    id,
    txHash: swap.tx_hash,
    poolName: leg.pool_name,
    side: leg.side,
    sizeUsd: new Decimal(leg.size_usd).toNumber(),
    feeIsLowerBound: leg.fee_is_lower_bound ?? false,
    confidence: imp.confidence ?? "low",
    grade: imp.grade,
    total,
    fee,
    impact,
    unexplained,
    parts: {
      fee: new Decimal(leg.fee_pct).toNumber(),
      impact: new Decimal(imp.expected_impact_pct).toNumber(),
      unexplained: new Decimal(imp.unexplained_pct).toNumber(),
    },
  };
}

/** The hand-checked swap shown as the worked example: a Meteora DLMM buy with all three parts. */
export const WORKED_EXAMPLE_ID = "M2";

/** Everything the Method page shows, from the files above, imported at build time (no file read at run time). */
export function methodData() {
  const tracked = trackedPoolsFile as unknown as TrackedPoolsFile;
  const bands = (candidatesFile as unknown as { _meta: { filters: { bands: Band[] } } })._meta.filters.bands;
  return {
    coverage: coverageByTier({ coverage: fitCoverageFile as unknown as FitCoverageFile, bands, tracked }),
    pools: poolSelection(tracked),
    example: workedExample(handcheckFile as unknown as HandcheckFile, WORKED_EXAMPLE_ID),
  };
}
