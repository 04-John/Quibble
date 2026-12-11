// Peer verdict (owner, 10 and 11 Dec 2026; SPEC 4.5): a swap's gap to its peers' median on R = fill ÷ reference,
// peers whose own reference trade is on the same side as the swap's, bands from Tukey's hinges with a 0.05 pp floor.
import { describe, expect, it } from "vitest";
import { D } from "@/engine/decimal";
import { peerBand, peerVerdict, referenceSide, storedTradeRatios, tukeyHinges } from "@/engine/peerverdict";
import { storedTradeCosts } from "@/engine/tradecost";
import type { EngineTrade, ReferenceResult } from "@/engine/reference";

const t = (id: string, ts: number, side: "buy" | "sell", quote: string, size = "100", block = ts): EngineTrade => ({ id, txHash: `tx-${id}`, block, timestamp: ts, side, baseAmount: "1", quoteAmount: quote, sizeUsd: size });

describe("Tukey's hinges", () => {
  it("even count: the medians of the lower and upper halves", () => {
    const h = tukeyHinges(["1", "2", "3", "4", "5", "6", "7", "8", "9", "10"])!;
    expect([h.q1.toFixed(), h.q3.toFixed()]).toEqual(["3", "8"]);
  });
  it("odd count: the median belongs to both halves", () => {
    const h = tukeyHinges(["11", "1", "2", "3", "4", "5", "6", "7", "8", "9", "10"])!;
    expect([h.q1.toFixed(), h.q3.toFixed()]).toEqual(["3.5", "8.5"]);
  });
  it("none for an empty list", () => {
    expect(tukeyHinges([])).toBeNull();
  });
});

describe("bands: outside the hinges and a gap of at least 0.05 percentage points", () => {
  const h = { q1: new D("0.999"), q3: new D("1.001") };
  it("buy: above the upper hinge is costlier, below the lower is cheaper", () => {
    expect(peerBand({ side: "buy", ratio: "1.002", ...h, gapPct: "0.1" })).toBe("costlier");
    expect(peerBand({ side: "buy", ratio: "0.998", ...h, gapPct: "-0.1" })).toBe("cheaper");
  });
  it("sell: a higher ratio is better, so the bands are mirrored", () => {
    expect(peerBand({ side: "sell", ratio: "0.998", ...h, gapPct: "0.1" })).toBe("costlier");
    expect(peerBand({ side: "sell", ratio: "1.002", ...h, gapPct: "-0.1" })).toBe("cheaper");
  });
  it("a ratio exactly on a hinge is in line (ties at a band edge stay inside)", () => {
    expect(peerBand({ side: "buy", ratio: "1.001", ...h, gapPct: "0.1" })).toBe("in_line");
    expect(peerBand({ side: "sell", ratio: "0.999", ...h, gapPct: "0.1" })).toBe("in_line");
  });
  it("a gap of exactly 0.05 counts; below it the swap is in line however far outside the hinges", () => {
    expect(peerBand({ side: "buy", ratio: "1.002", ...h, gapPct: "0.05" })).toBe("costlier");
    expect(peerBand({ side: "buy", ratio: "1.002", ...h, gapPct: "0.0499" })).toBe("in_line");
    expect(peerBand({ side: "buy", ratio: "0.998", ...h, gapPct: "-0.05" })).toBe("cheaper");
  });
});

describe("the side of a reference trade", () => {
  const trades = [t("a", 10, "buy", "100"), t("b", 10, "buy", "100.01"), t("c", 10, "sell", "99.9")];
  it("a prior trade's own side; a block median's common side; none for a mixed block or a candle", () => {
    expect(referenceSide({ kind: "prior_trade", priorSide: "sell" } as ReferenceResult, trades)).toBe("sell");
    expect(referenceSide({ kind: "prior_block_median", tradeIds: ["a", "b"] } as ReferenceResult, trades)).toBe("buy");
    expect(referenceSide({ kind: "prior_block_median", tradeIds: ["a", "c"] } as ReferenceResult, trades)).toBeNull();
    expect(referenceSide({ kind: "second_candle" } as ReferenceResult, trades)).toBeNull();
  });
});

describe("stored trades' ratios R = fill ÷ reference", () => {
  const trades = [t("a", 100, "sell", "99.75"), t("b", 110, "buy", "100.5"), t("c", 115, "buy", "100.6")];
  it("with the fee known, R is exactly 1 + total cost for a buy (the reference's fee removed)", () => {
    const r = storedTradeRatios({ trades, feePct: "0.25", medianSizeUsd: "100", select: () => true });
    const c = storedTradeCosts({ trades, feePct: "0.25", medianSizeUsd: "100", select: () => true });
    expect(r.get("b")!.ratio.minus(c.get("b")!.div(100).plus(1)).abs().lt("1e-40")).toBe(true);
    expect([r.get("b")!.refSide, r.get("c")!.refSide]).toEqual(["sell", "buy"]);
  });
  it("with the fee unknown (0), R is against the reference trade's raw fill", () => {
    const r = storedTradeRatios({ trades, feePct: "0", medianSizeUsd: "100", select: () => true });
    expect(r.get("b")!.ratio.toFixed(12)).toBe(new D("100.5").div("99.75").toFixed(12));
  });
});

describe("peerVerdict", () => {
  // A buy at T = 10,000 in a pool of buys a few seconds apart, each priced by the buy before it.
  const T = 10_000;
  const pool: EngineTrade[] = [];
  let price = 100;
  for (let i = 0; i < 40; i++) {
    price *= i % 3 === 0 ? 1.0004 : 1.0001;
    pool.push(t(`p${i}`, T - 1200 + i * 60, "buy", price.toFixed(6), "100"));
  }
  const prior = pool.filter((x) => x.timestamp < T).at(-1)!;
  const swap = t("swap", T, "buy", (Number(prior.quoteAmount) * 1.004).toFixed(6), "100");
  const trades = [...pool, swap].sort((x, y) => x.timestamp - y.timestamp);
  const ref = (fee: string) => ({ kind: "prior_trade", price: new D(prior.quoteAmount as string).mul(new D(1).minus(new D(fee).div(100))), priorSide: "buy", ageSeconds: T - prior.timestamp, tradeId: prior.id, txHash: prior.txHash, priorFill: new D(prior.quoteAmount as string) }) as ReferenceResult;
  const base = { swap: { id: "swap", side: "buy" as const, timestamp: T, block: T, sizeUsd: "100", fill: new D(swap.quoteAmount as string) }, trades, medianSizeUsd: new D(100), tradesFrom: 0, tradesTo: undefined, feeMayVary: false };

  it("gives the same gap and band with the fee known (exact costs) and unknown (raw fills): the fee cancels", () => {
    const known = peerVerdict({ ...base, reference: ref("0.3"), feePct: "0.3" });
    const unknown = peerVerdict({ ...base, reference: ref("0"), feePct: null });
    expect(known.kind).toBe("done");
    expect(unknown.kind).toBe("done");
    if (known.kind !== "done" || unknown.kind !== "done") return;
    expect(known.verdict!.gapPct.minus(unknown.verdict!.gapPct).abs().lt("1e-30")).toBe(true);
    expect(known.verdict!.band).toBe(unknown.verdict!.band);
    expect(known.verdict!.band).toBe("costlier");
    expect([known.verdict!.basis, unknown.verdict!.basis]).toEqual(["total_cost", "fill_ratio"]);
    expect(known.verdict!.peers).toBeGreaterThanOrEqual(10);
    // The members are exactly the peers counted, for screen 06's table.
    expect(known.verdict!.members).toHaveLength(known.verdict!.peers);
    expect(known.verdict!.members.map((m) => m.id)).not.toContain("swap");
  });

  it("leaves out peers whose reference trade is on the other side", () => {
    const sells = trades.map((x, i) => (x.id !== "swap" && i % 2 === 0 ? { ...x, side: "sell" as const } : x));
    const r = peerVerdict({ ...base, trades: sells, reference: ref("0"), feePct: null });
    if (r.kind !== "done" || !r.verdict) return expect(r.kind === "done" && r.verdict === null).toBe(true);
    expect(r.verdict.peers).toBeLessThan(20);
  });

  it("asks for the trades to T + 2 h when fewer than 10 peers are within 30 minutes and they are not held", () => {
    const thin = trades.filter((x, i) => x.id === "swap" || i % 5 === 0 || x.timestamp < T - 1700);
    expect(peerVerdict({ ...base, trades: thin, reference: ref("0"), feePct: null, tradesTo: T + 1800 })).toEqual({ kind: "need_after", to: T + 7200 });
  });

  it("asks for the trades back to T − 2 h − 60 s too when the widened window starts before what is held (a fee-unknown pool holds one hour)", () => {
    const thin = trades.filter((x, i) => x.id === "swap" || i % 5 === 0 || x.timestamp < T - 1700);
    expect(peerVerdict({ ...base, trades: thin, reference: ref("0"), feePct: null, tradesFrom: T - 3600 })).toEqual({ kind: "need_before", from: T - 7260 });
  });

  it("no verdict without a reference side (a candle)", () => {
    expect(peerVerdict({ ...base, reference: { kind: "second_candle", price: new D(100), ageSeconds: 3, uncertaintyPct: new D("0.3") }, feePct: "0.3" })).toEqual({ kind: "done", verdict: null });
  });
});
