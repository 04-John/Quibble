import { describe, expect, it } from "vitest";
import { AuditedLeg } from "@/types/api";
import { FEATURES } from "@/config/features";

// The shape of a leg (SPEC 7.5) and hard rule 3. The values below exercise the schema only:
// they are not figures from any trade, and no page or test of the engine uses them.
const shapeOnly = {
  txHash: "t",
  order: 0,
  blockNumber: 1,
  timestamp: 1,
  poolAddress: "p",
  poolName: null,
  dex: "d",
  side: "buy" as const,
  baseMint: "b",
  quoteMint: "q",
  baseSymbol: null,
  quoteSymbol: null,
  sizeUsd: 1,
  fillPrice: 1,
  reference: null,
  totalCostPct: null,
  feePct: null,
  feeSource: "unknown" as const,
  feeIsLowerBound: false,
  expectedImpactPct: null,
  impactSource: "none" as const,
  unexplainedPct: null,
  unexplainedUsd: null,
  peers: { count: 0, rank: null, windowMinutes: 30 },
  confidence: "low" as const,
  confidenceReasons: ["no_recent_price" as const],
  grade: null,
  sandwich: { probable: false },
};

describe("AuditedLeg contract", () => {
  it("accepts a not-judged leg made of nulls", () => {
    expect(AuditedLeg.safeParse(shapeOnly).success).toBe(true);
  });
  it("rejects a low leg that carries a grade or an unexplained cost (hard rule 3)", () => {
    expect(AuditedLeg.safeParse({ ...shapeOnly, grade: "A" }).success).toBe(false);
    expect(AuditedLeg.safeParse({ ...shapeOnly, unexplainedPct: 0 }).success).toBe(false);
  });
  it("rejects a judged leg with no grade, and a total cost with no reference", () => {
    expect(AuditedLeg.safeParse({ ...shapeOnly, confidence: "medium", confidenceReasons: [] }).success).toBe(false);
    expect(AuditedLeg.safeParse({ ...shapeOnly, totalCostPct: 0 }).success).toBe(false);
  });
});

describe("feature flags", () => {
  // Token facts added by the owner on 13 Dec 2026 (evening list, item 2), after any-token pre-trade.
  // The receipt card added by the owner on 14 Dec 2026, after network fees.
  it("lists the five Phase 9 extras in the agreed order, then the owner's any-token pre-trade (12 Dec 2026) token facts and network fees (13 Dec 2026) and receipt card (14 Dec 2026), each a plain boolean", () => {
    expect(Object.keys(FEATURES)).toEqual(["jupiterHandoff", "sandwichFlag", "csvExport", "bestPool", "blink", "anyTokenPretrade", "tokenFacts", "networkFees", "receiptCard"]);
    for (const v of Object.values(FEATURES)) expect(typeof v).toBe("boolean");
  });
});
