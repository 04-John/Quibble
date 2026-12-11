// PumpSwap market-cap fee tiers (owner, 11 Dec 2026; SPEC 4.4): every window trade (references, fit,
// peers) takes the fee of its own tier, the audited swap the exact fee from its own event, and a
// reference trade within 2% of a tier boundary caps the leg at medium. Engine side: a fee per trade.
import { describe, expect, it } from "vitest";
import { confidence } from "@/engine/confidence";
import { D } from "@/engine/decimal";
import { fitImpact, type FitPoint } from "@/engine/impact";
import { referencePrice, type EngineTrade } from "@/engine/reference";
import { storedTradeCosts, tradeCostCache } from "@/engine/tradecost";

const t = (id: string, ts: number, side: "buy" | "sell", quote: string, size = "10", block = ts): EngineTrade => ({ id, txHash: `tx-${id}`, block, timestamp: ts, side, baseAmount: "1", quoteAmount: quote, sizeUsd: size });
const trades = [t("a", 100, "sell", "99.75"), t("b", 110, "buy", "100.5"), t("c", 120, "sell", "100.2"), t("d", 125, "buy", "100.6")];
// a is in the 1% tier, everything else in the 0.25% tier.
const feeOf = (x: EngineTrade) => (x.id === "a" ? new D(1) : new D("0.25"));

describe("a fee per trade", () => {
  it("a reference takes its own trade's fee: b's cost is as if the pool fee were a's 1%", () => {
    const perTrade = storedTradeCosts({ trades, feePct: "0.25", feeOf, medianSizeUsd: "10", select: (x) => x.id === "b" });
    const flat1 = storedTradeCosts({ trades, feePct: "1", medianSizeUsd: "10", select: (x) => x.id === "b" });
    expect(perTrade.get("b")!.toString()).toBe(flat1.get("b")!.toString());
  });

  it("the shared cost cache keeps per-trade fees apart from a flat fee", () => {
    const cache = tradeCostCache();
    const flat = storedTradeCosts({ trades, feePct: "0.25", medianSizeUsd: "10", select: () => true, cache });
    const perTrade = storedTradeCosts({ trades, feePct: "0.25", feeOf, medianSizeUsd: "10", select: () => true, cache });
    expect(perTrade.get("b")!.eq(flat.get("b")!)).toBe(false);
    expect(perTrade.get("d")!.toString()).toBe(storedTradeCosts({ trades, feePct: "0.25", feeOf, medianSizeUsd: "10", select: () => true }).get("d")!.toString());
  });

  it("the swap's own reference removes the reference trade's fee, not the swap's", () => {
    const r = referencePrice({ swap: { block: 105, timestamp: 105 }, feePct: "0.25", feeOf, priorTrades: [trades[0]], medianSizeUsd: "10" });
    // a sold at 99.75 in the 1% tier: pool price 99.75 ÷ 0.99 = 100.7575…
    expect(r.kind === "prior_trade" && r.price.toFixed(10)).toBe(new D("99.75").div("0.99").toFixed(10));
  });

  it("the fit takes each point's own fee: slope = (cost − its fee) ÷ size", () => {
    const pts: FitPoint[] = Array.from({ length: 20 }, (_, i) => ({ id: String(i), sizeUsd: new D(100), costPct: new D(i < 10 ? "1.1" : "0.35"), feePct: new D(i < 10 ? "1" : "0.25") }));
    // Every point's cost is its own fee + 0.1: the slope is 0.1 ÷ 100 = 0.001 for all of them.
    expect(fitImpact({ points: pts, feePct: "0.25" })!.k.toFixed()).toBe("0.001");
  });

  it("a reference trade near a tier boundary caps the leg at medium", () => {
    const c = confidence({ reference: { kind: "prior_trade", ageSeconds: 5 }, fee: { feePct: new D("0.3"), confidenceCap: null }, impact: { source: "fit", confidenceCap: null }, recentTrades: 30, feeTierBoundary: true });
    expect(c).toEqual({ level: "medium", reasons: [{ level: "medium", reason: "fee_tier_boundary" }] });
  });
});
