// SPEC 10.1: the hand-checked swaps, reproduced by the engine from raw data.
import { describe, expect, it } from "vitest";
import { swapSummary } from "@/engine/swaps";
import { dec } from "@/engine/decimal";
import { ppDiff, refPrice, relDiff, runHandcheck, sourceName, TOLERANCE_PP, confidenceAgrees, runRoutedHandcheck } from "./handcheck-harness";

const legs = runHandcheck();

describe("hand-checked swaps (SPEC 10.1)", () => {
  it("covers 27 swaps and 32 legs (P1 and P2, PumpSwap, added 11 Dec 2026)", () => {
    expect(legs).toHaveLength(32);
  });

  describe.each(legs.map((l) => [l.id, l] as const))("%s", (_id, l) => {
    it("fill price matches", () => {
      if (l.expected.fill_price) expect(relDiff(l.fill, l.expected.fill_price)!.lt("1e-30")).toBe(true);
    });

    it("median trade size matches", () => {
      if (l.expected.median_size_usd) expect(relDiff(l.median, l.expected.median_size_usd)!.lt("1e-30")).toBe(true);
    });

    it("pool fee and its source match (SPEC 4.4)", () => {
      expect(l.fee.feePct?.toFixed() ?? null).toBe(l.expected.fee_pct === null ? null : dec(l.expected.fee_pct).toFixed());
      expect(l.fee.feeSource).toBe(l.expected.fee_source);
      expect(l.fee.feeIsLowerBound).toBe(l.expected.fee_is_lower_bound ?? false);
    });

    it("reference rule, price and age match (SPEC 4.2)", () => {
      const exp = l.expected.reference ?? null;
      expect(sourceName(l.reference)).toBe(exp?.source ?? null);
      if (exp) {
        expect(relDiff(refPrice(l.reference), exp.price)!.lt("1e-30")).toBe(true);
        expect("ageSeconds" in l.reference ? l.reference.ageSeconds : null).toBe(exp.age_seconds);
      } else {
        expect(l.expected.status).toBe("not judged: no recent price");
        expect(l.reference.kind).toBe("no_recent_price");
      }
    });

    it("confidence agrees with the notebook's note (SPEC 4.6)", () => {
      expect(confidenceAgrees(l)).toBe(true);
    });

    it("total cost within 0.01 percentage points (SPEC 4.3, 10.1)", () => {
      const exp = l.expected.total_cost_pct ?? null;
      if (exp === null) expect(l.totalCost).toBeNull();
      else expect(ppDiff(l.totalCost, exp)!.lte(TOLERANCE_PP)).toBe(true);
    });
  });

  describe.each(legs.filter((l) => l.expected.impact).map((l) => [l.id, l] as const))("impact leg %s (SPEC 4.4 to 4.7)", (_id, l) => {
    const e = l.expected.impact!;
    const a = l.impact!;
    it("same fit trades and impact source", () => {
      expect(a.fitTrades).toBe(e.fit_trades);
      expect(a.result.source).toBe(e.impact_source);
    });
    it("expected impact within 0.01 percentage points", () => {
      if (e.expected_impact_pct === null) expect(a.result.impactPct).toBeNull();
      else expect(ppDiff(a.result.impactPct, e.expected_impact_pct)!.lte(TOLERANCE_PP)).toBe(true);
    });
    it("unexplained cost within 0.01 percentage points", () => {
      if (e.unexplained_pct === null) expect(a.unexplained.pct).toBeNull();
      else expect(ppDiff(a.unexplained.pct, e.unexplained_pct)!.lte(TOLERANCE_PP)).toBe(true);
    });
    it("same confidence, recent-trade count and grade", () => {
      expect(l.recentTrades).toBe(e.recent_trades);
      expect(a.confidence.level).toBe(e.confidence);
      expect(a.grade).toBe(e.grade);
    });
  });

  describe.each(runRoutedHandcheck(legs).filter((r) => r.expected.grade !== undefined).map((r) => [r.id, r] as const))("routed swap %s unexplained and grade (SPEC 4.7)", (_id, r) => {
    it("swap unexplained within 0.01 percentage points, same grade", () => {
      const mine = legs.filter((l) => l.id.startsWith(`${r.id}.`));
      const s = swapSummary({
        legs: mine.map((l) => ({ txHash: l.txHash, order: l.order, inputMint: l.inputMint, outputMint: l.outputMint, sizeUsd: l.sizeUsd, totalCostPct: l.totalCost, unexplainedUsd: l.impact!.unexplained.usd, confidence: l.impact!.confidence.level })),
      });
      expect(ppDiff(s.unexplainedPct, r.expected.unexplained_pct)!.lte(TOLERANCE_PP)).toBe(true);
      expect(s.grade).toBe(r.expected.grade);
    });
  });

  describe.each(runRoutedHandcheck(legs).map((r) => [r.id, r] as const))("routed swap %s (SPEC 4.7)", (_id, r) => {
    it("input: the legs whose input token no other leg produces", () => {
      expect(relDiff(r.inputUsd, r.expected.input_usd)!.lt("1e-12")).toBe(true);
    });
    it("swap total cost within 0.01 percentage points", () => {
      expect(ppDiff(r.totalCostPct, r.expected.swap_cost_pct)!.lte(TOLERANCE_PP)).toBe(true);
    });
  });
});
