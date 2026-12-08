// SPEC 7.3 hourly job and 4.9 index rules: the fit over the 6 hours up to an hour boundary.
// Each costed trade below is a sell anchor (99.75, fee 0.25%: pool price 100) followed 5 s
// later by a buy at 100 + c, so the buy's cost is c% and its slope (c − 0.25) ÷ size.
import { describe, expect, it } from "vitest";
import type { EngineTrade } from "@/engine/reference";
import { fitHourFor, hourlyFit } from "@/engine/poolfit";

const H = 1_796_400_000; // a multiple of 3600
let n = 0;
const tr = (ts: number, side: "buy" | "sell", quote: string, size: string): EngineTrade => {
  n++;
  return { id: `t${n}`, txHash: `tx${n}`, block: ts, timestamp: ts, side, baseAmount: "1", quoteAmount: quote, sizeUsd: size };
};
/** An anchor and a buy costing `c`% at size 100 (slope (c − 0.25) ÷ 100), the buy at `ts`. */
const costed = (ts: number, c: string) => [tr(ts - 5, "sell", "99.75", "100"), tr(ts, "buy", (100 + Number(c)).toString(), "100")];
const fee = "0.25";

describe("hourly pool fit (SPEC 7.3, 4.9)", () => {
  it("a trade takes the row of the hour boundary at or before it", () => {
    expect(fitHourFor(H)).toBe(H);
    expect(fitHourFor(H + 3599)).toBe(H);
    expect(fitHourFor(H - 1)).toBe(H - 3600);
  });

  it("fits the robust median slope over [H − 6 h, H), and counts usable trades", () => {
    // 21 buys costing 0.35% … 0.55%: slopes 0.001 … 0.003, median 0.002. Anchors cost against each other too.
    const trades = Array.from({ length: 21 }, (_, i) => costed(H - 20_000 + i * 600, (0.35 + i * 0.01).toFixed(2))).flat();
    const f = hourlyFit({ hour: H, feePct: fee, trades });
    // Each anchor's nearest prior trade is the previous buy, 595 s earlier (over 60 s), so only the 21 buys are costed.
    expect(f.tradeCount).toBe(21);
    expect(f.slopeK!.toFixed(6)).toBe("0.002000");
    expect(f.medianTradeSizeUsd!.toFixed()).toBe("100");
  });

  it("ignores trades at or after H, and trades before H − 6 h (except as references)", () => {
    const inside = Array.from({ length: 21 }, (_, i) => costed(H - 20_000 + i * 600, "0.45")).flat();
    // A very expensive buy at exactly H and one 6 h + 1 s before H must not move the fit.
    const outside = [...costed(H, "9"), ...costed(H - 21_601, "9")];
    const f = hourlyFit({ hour: H, feePct: fee, trades: [...inside, ...outside] });
    expect(f.tradeCount).toBe(21);
    expect(f.slopeK!.toFixed(6)).toBe("0.002000");
  });

  it("a trade exactly at H − 6 h is inside the window, its anchor 5 s earlier serving as reference", () => {
    const trades = [...Array.from({ length: 20 }, (_, i) => costed(H - 20_000 + i * 600, "0.45")).flat(), ...costed(H - 21_600, "0.45")];
    expect(hourlyFit({ hour: H, feePct: fee, trades }).tradeCount).toBe(21);
  });

  it("with fewer than 20 usable trades there is no slope, but the count and median are kept", () => {
    const trades = Array.from({ length: 19 }, (_, i) => costed(H - 20_000 + i * 600, "0.45")).flat();
    const f = hourlyFit({ hour: H, feePct: fee, trades });
    expect(f.slopeK).toBeNull();
    expect(f.tradeCount).toBe(19);
    expect(f.medianTradeSizeUsd!.toFixed()).toBe("100");
  });

  it("a negative median slope is floored at zero (SPEC 4.4)", () => {
    const trades = Array.from({ length: 21 }, (_, i) => costed(H - 20_000 + i * 600, "0.1")).flat();
    expect(hourlyFit({ hour: H, feePct: fee, trades }).slopeK!.toFixed()).toBe("0");
  });

  it("an empty window has no slope, no trades and no median", () => {
    expect(hourlyFit({ hour: H, feePct: fee, trades: [] })).toEqual({ hour: H, slopeK: null, tradeCount: 0, medianTradeSizeUsd: null });
  });

  it("refuses an hour that is not on a boundary", () => {
    expect(() => hourlyFit({ hour: H + 1, feePct: fee, trades: [] })).toThrow();
  });
});
