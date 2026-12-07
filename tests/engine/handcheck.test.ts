// SPEC 10.1: the hand-checked swaps, reproduced by the engine from raw data.
import { describe, expect, it } from "vitest";
import { refPrice, relDiff, runHandcheck, sourceName } from "./handcheck-harness";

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
  });
});
