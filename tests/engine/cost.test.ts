// SPEC 4.3 total cost. Expected values worked by hand.
import { describe, expect, it } from "vitest";
import { totalCostPct } from "@/engine/cost";

describe("total cost (SPEC 4.3)", () => {
  it("buy: (fill − ref) / ref, in percent", () => {
    // (101 − 100) / 100 = 1%
    expect(totalCostPct({ side: "buy", fill: "101", reference: "100" }).toFixed()).toBe("1");
  });

  it("sell: (ref − fill) / ref, in percent", () => {
    // (100 − 99.5) / 100 = 0.5%
    expect(totalCostPct({ side: "sell", fill: "99.5", reference: "100" }).toFixed()).toBe("0.5");
  });

  it("keeps a negative cost (the trader did better than the reference), never clipped", () => {
    // buy below the reference: (99.9 − 100) / 100 = −0.1%; sell above it: (100 − 100.2) / 100 = −0.2%
    expect(totalCostPct({ side: "buy", fill: "99.9", reference: "100" }).toFixed()).toBe("-0.1");
    expect(totalCostPct({ side: "sell", fill: "100.2", reference: "100" }).toFixed()).toBe("-0.2");
  });

  it("is in the pool's quote token terms: scale-free", () => {
    expect(totalCostPct({ side: "buy", fill: "0.000101", reference: "0.0001" }).toFixed()).toBe("1");
  });

  it("refuses a non-positive reference", () => {
    expect(() => totalCostPct({ side: "buy", fill: "1", reference: "0" })).toThrow();
  });
});
