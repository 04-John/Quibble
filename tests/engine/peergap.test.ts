// Peer verdict gap (owner, 10 Dec 2026): on the ratio R = fill ÷ reference,
// buy gap = R_swap / median(R_peers) − 1, sell gap = median(R_peers) / R_swap − 1 (percent; positive = costlier).
// With the fee unknown the reference is the prior trade's raw fill; the fee then cancels exactly when every
// peer's reference trade is on the same side as the swap's. These tests show it for both sides.
import { describe, expect, it } from "vitest";
import { totalCostPct } from "@/engine/cost";
import { D, median } from "@/engine/decimal";
import { peerGapPct } from "@/engine/peergap";
import { poolPrice, type Side } from "@/engine/reference";

// A swap or peer: its fill, and its reference trade's fill and side (quote per base).
type T = { fill: string; priorFill: string; priorSide: Side };
const swapBuy: T = { fill: "100.42", priorFill: "100.07", priorSide: "buy" };
const peersBuy: T[] = [
  { fill: "100.31", priorFill: "100.02", priorSide: "buy" },
  { fill: "100.95", priorFill: "100.40", priorSide: "buy" },
  { fill: "99.88", priorFill: "99.71", priorSide: "buy" },
  { fill: "100.12", priorFill: "100.10", priorSide: "buy" },
  { fill: "101.20", priorFill: "100.66", priorSide: "buy" },
];
const swapSell: T = { fill: "99.61", priorFill: "99.93", priorSide: "sell" };
const peersSell: T[] = peersBuy.map((p) => ({ fill: p.priorFill, priorFill: p.fill, priorSide: "sell" as const }));

/** The gap from exact total costs with a known fee (SPEC 4.2 fee removal, 4.3 total cost): R = 1 ± cost. */
function exactGap(side: Side, swap: T, peers: T[], feePct: string): D {
  const r = (t: T) => {
    const c = totalCostPct({ side, fill: t.fill, reference: poolPrice({ fill: t.priorFill, side: t.priorSide, feePct }) }).div(100);
    return side === "buy" ? new D(1).plus(c) : new D(1).minus(c);
  };
  const own = r(swap);
  const med = median(peers.map(r))!;
  return (side === "buy" ? own.div(med) : med.div(own)).minus(1).mul(100);
}
const raw = (t: T) => new D(t.fill).div(t.priorFill);

describe("peer gap on R = fill ÷ reference", () => {
  it("buy: R_swap / median(R_peers) − 1, in percent", () => {
    expect(peerGapPct({ side: "buy", ratio: "1.02", peerRatios: ["1", "1.01", "1.02"] })!.toFixed(12)).toBe("0.990099009901");
  });

  it("sell: median(R_peers) / R_swap − 1, in percent (a lower sell fill is costlier)", () => {
    expect(peerGapPct({ side: "sell", ratio: "0.98", peerRatios: ["0.99", "1", "1.01"] })!.toFixed(12)).toBe("2.040816326531");
  });

  it("no gap without peers", () => {
    expect(peerGapPct({ side: "buy", ratio: "1", peerRatios: [] })).toBeNull();
  });

  for (const [side, swap, peers] of [["buy", swapBuy, peersBuy], ["sell", swapSell, peersSell]] as const) {
    it(`${side}: the fee cancels exactly: raw-fill ratios give the gap the exact total costs give, whatever the fee`, () => {
      const fromRaw = peerGapPct({ side, ratio: raw(swap), peerRatios: peers.map(raw) })!;
      for (const fee of ["0", "0.01", "0.25", "1", "3"]) {
        expect(fromRaw.minus(exactGap(side, swap, peers, fee)).abs().lt("1e-40")).toBe(true);
      }
    });
  }

  it("the cancellation needs the same reference side: a peer whose reference trade was on the other side breaks it", () => {
    const mixed = [...peersBuy.slice(0, 4), { ...peersBuy[4], priorSide: "sell" as const }];
    const fromRaw = peerGapPct({ side: "buy", ratio: raw(swapBuy), peerRatios: mixed.map(raw) })!;
    expect(fromRaw.minus(exactGap("buy", swapBuy, mixed, "1")).abs().gt("1e-6")).toBe(true);
  });
});
