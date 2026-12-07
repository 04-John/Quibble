// SPEC 10.1: the hand-checked swaps, reproduced by the engine from raw data.
import { describe, expect, it } from "vitest";
import { dec } from "@/engine/decimal";
import { ppDiff, refPrice, relDiff, runHandcheck, sourceName, TOLERANCE_PP, confidenceAgrees, runRoutedHandcheck } from "./handcheck-harness";

const legs = runHandcheck();

describe("hand-checked swaps (SPEC 10.1)", () => {
  it("covers 20 swaps and 25 legs", () => {
    expect(legs).toHaveLength(25);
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

  describe.each(runRoutedHandcheck(legs).map((r) => [r.id, r] as const))("routed swap %s (SPEC 4.7)", (_id, r) => {
    it("input: the legs whose input token no other leg produces", () => {
      expect(relDiff(r.inputUsd, r.expected.input_usd)!.lt("1e-12")).toBe(true);
    });
    it("swap total cost within 0.01 percentage points", () => {
      expect(ppDiff(r.totalCostPct, r.expected.swap_cost_pct)!.lte(TOLERANCE_PP)).toBe(true);
    });
  });
});
