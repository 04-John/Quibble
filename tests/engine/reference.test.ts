// SPEC 4.2 reference price. Expected values are worked by hand in the comments.
import Decimal from "decimal.js";
import { describe, expect, it } from "vitest";
import { D } from "@/engine/decimal";
import { fillPrice, medianSizeUsd, poolPrice, referencePrice, type EngineTrade, type ReferenceResult } from "@/engine/reference";

const T = 1_000_000;
const B = 5_000;
const swap = { block: B, timestamp: T };

function trade(p: Partial<EngineTrade> & { id: string }): EngineTrade {
  return { txHash: `tx-${p.id}`, block: B - 1, timestamp: T - 5, side: "buy", baseAmount: "1", quoteAmount: "100", sizeUsd: "100", ...p };
}
const close = (a: Decimal.Value, b: Decimal.Value) => expect(new D(a.toString()).minus(b.toString()).abs().lt("1e-30")).toBe(true);
/** Compare a result with plain values: Decimals by value, so the Decimal configuration does not matter. */
const plain = (r: ReferenceResult) => JSON.parse(JSON.stringify(r)) as unknown;

describe("fill price (SPEC 4.1)", () => {
  it("is quote per base for both sides", () => {
    expect(fillPrice({ baseAmount: "4", quoteAmount: "10" }).toFixed()).toBe("2.5");
  });
});

describe("pool price from a prior trade (fee removed, decided 4 Dec)", () => {
  it("after a buy: p × (1 − f)", () => {
    // 100 × (1 − 0.0025) = 99.75
    expect(poolPrice({ fill: "100", side: "buy", feePct: "0.25" }).toFixed()).toBe("99.75");
  });
  it("after a sell: p ÷ (1 − f)", () => {
    // 99.75 ÷ 0.9975 = 100
    expect(poolPrice({ fill: "99.75", side: "sell", feePct: "0.25" }).toFixed()).toBe("100");
  });
});

describe("median trade size over the 6-hour window", () => {
  it("takes earlier blocks with time ≥ T − 21600; mean of the middle two when even", () => {
    const m = medianSizeUsd({
      swap,
      trades: [
        trade({ id: "a", sizeUsd: "10", timestamp: T - 21600 }), // in: exactly at the edge
        trade({ id: "b", sizeUsd: "30" }),
        trade({ id: "c", sizeUsd: "20" }),
        trade({ id: "d", sizeUsd: "40" }),
        trade({ id: "e", sizeUsd: "999", timestamp: T - 21601 }), // out: too old
        trade({ id: "f", sizeUsd: "999", block: B }), // out: same block as the swap
      ],
    });
    // sizes 10, 20, 30, 40 → (20 + 30) / 2 = 25
    expect(m?.toFixed()).toBe("25");
  });
  it("is null with no trades", () => {
    expect(medianSizeUsd({ swap, trades: [] })).toBeNull();
  });
});

describe("reference price (SPEC 4.2)", () => {
  const base = { swap, feePct: "0.25", medianSizeUsd: new Decimal(100) };

  it("rule 1: the most recent earlier-block trade, fee removed", () => {
    const r = referencePrice({ ...base, priorTrades: [trade({ id: "old", block: B - 3, timestamp: T - 20, quoteAmount: "90" }), trade({ id: "new", side: "sell", quoteAmount: "99.75" })] });
    expect(r.kind).toBe("prior_trade");
    if (r.kind === "prior_trade") {
      expect(r.tradeId).toBe("new");
      expect(r.ageSeconds).toBe(5);
      expect(r.price.toFixed()).toBe("100"); // sell 99.75 ÷ 0.9975
    }
  });

  it("ignores trades in the swap's own block", () => {
    const r = referencePrice({ ...base, priorTrades: [trade({ id: "same", block: B, timestamp: T }), trade({ id: "prev", quoteAmount: "200" })] });
    expect(r.kind === "prior_trade" && r.tradeId).toBe("prev");
  });

  it("a trade exactly 60 s old qualifies; 61 s does not", () => {
    expect(referencePrice({ ...base, priorTrades: [trade({ id: "a", timestamp: T - 60 })] }).kind).toBe("prior_trade");
    expect(referencePrice({ ...base, priorTrades: [trade({ id: "a", timestamp: T - 61 })] }).kind).toBe("need_second_candles");
  });

  it("steps back past a trade over 10 × the median; exactly 10 × is normal", () => {
    const r = referencePrice({
      ...base,
      priorTrades: [trade({ id: "big", sizeUsd: "1000.01" }), trade({ id: "ten", block: B - 2, timestamp: T - 30, sizeUsd: "1000" })],
    });
    expect(r.kind === "prior_trade" && r.tradeId).toBe("ten");
  });

  it("falls to the candle when every candidate within 60 s is oversized", () => {
    const r = referencePrice({ ...base, priorTrades: [trade({ id: "big", sizeUsd: "5000" }), trade({ id: "old", block: B - 9, timestamp: T - 61 })] });
    expect(r.kind).toBe("need_second_candles");
  });

  it("one normal-sized trade in a block with an oversized one is the prior trade, whatever the order", () => {
    const r = referencePrice({ ...base, priorTrades: [trade({ id: "big", sizeUsd: "5000", quoteAmount: "300" }), trade({ id: "small", quoteAmount: "100" })] });
    expect(r.kind === "prior_trade" && r.tradeId).toBe("small");
  });

  describe("several normal trades in the nearest block", () => {
    // Buy at 100.00 → 99.75; sell at 99.70 → 99.70 / 0.9975 = 99.94987...; spread (99.9498 − 99.75)/99.75 = 0.2004% > 0.05%
    const wide = [trade({ id: "b1", side: "buy", quoteAmount: "100" }), trade({ id: "s1", side: "sell", quoteAmount: "99.70" })];

    it("within 0.05%: the median of the pool prices, no RPC", () => {
      // buys at 100.00 and 100.02 → 99.75 and 99.76995; mean = 99.759975; spread 0.02%
      const r = referencePrice({ ...base, priorTrades: [trade({ id: "b1", quoteAmount: "100" }), trade({ id: "b2", quoteAmount: "100.02" })] });
      expect(r.kind).toBe("prior_block_median");
      if (r.kind === "prior_block_median") {
        expect(r.price.toFixed()).toBe("99.759975");
        expect(r.tradeIds).toEqual(["b1", "b2"]);
        expect(r.blockOrderFailed).toBe(false);
        close(r.spreadPct, new Decimal("99.76995").minus("99.75").div("99.75").mul(100));
      }
    });

    it("wider than 0.05%: asks for the block order", () => {
      expect(referencePrice({ ...base, priorTrades: wide })).toEqual({ kind: "need_block_order", block: B - 1 });
    });

    it("with the order: the last normal-sized trade in the block", () => {
      const r = referencePrice({ ...base, priorTrades: wide, blockOrders: { [B - 1]: ["tx-s1", "x", "tx-b1"] } });
      expect(r.kind === "prior_trade" && r.tradeId).toBe("b1");
      expect(r.kind === "prior_trade" && r.blockOrderUsed).toBe(true);
    });

    it("order lookup failed: the median, flagged so confidence is capped at medium", () => {
      const r = referencePrice({ ...base, priorTrades: wide, blockOrders: { [B - 1]: null } });
      expect(r.kind).toBe("prior_block_median");
      if (r.kind === "prior_block_median") {
        expect(r.blockOrderFailed).toBe(true);
        close(r.price, new D("99.75").plus(new D("99.70").div("0.9975")).div(2));
      }
    });

    it("an order that does not hold the trades counts as a failed lookup", () => {
      const r = referencePrice({ ...base, priorTrades: wide, blockOrders: { [B - 1]: ["other"] } });
      expect(r.kind === "prior_block_median" && r.blockOrderFailed).toBe(true);
    });
  });

  describe("no prior trade qualifies", () => {
    const none = { ...base, priorTrades: [] };

    it("rule 2: the close of the last 1-second candle that ended before T, as it is", () => {
      // the candle starting at T contains the trade and is never used
      const r = referencePrice({ ...none, secondCandles: [{ start: T, close: "7" }, { start: T - 12, close: "5.5" }, { start: T - 40, close: "5" }] });
      expect(plain(r)).toEqual({ kind: "second_candle", price: "5.5", ageSeconds: 12, uncertaintyPct: "0.25" });
    });

    it("stale: the last 1-second candle is more than 60 s old", () => {
      expect(referencePrice({ ...none, secondCandles: [{ start: T - 61, close: "5" }] })).toEqual({ kind: "no_recent_price" });
    });

    it("rule 3 only when the API returned no 1-second candles at all", () => {
      expect(referencePrice({ ...none, secondCandles: [] }).kind).toBe("need_minute_candles");
    });

    it("rule 3: the last minute candle that ended at or before T, at most an hour old (decided 7 Dec)", () => {
      // start T − 60 ends at T: allowed. start T − 30 contains the trade: never used.
      const r = referencePrice({ ...none, secondCandles: [], minuteCandles: [{ start: T - 30, close: "9" }, { start: T - 60, close: "8" }] });
      expect(plain(r)).toEqual({ kind: "minute_candle", price: "8", ageSeconds: 60 });
      const edge = referencePrice({ ...none, secondCandles: [], minuteCandles: [{ start: T - 3600, close: "8" }] });
      expect(edge.kind).toBe("minute_candle");
      expect(referencePrice({ ...none, secondCandles: [], minuteCandles: [{ start: T - 3601, close: "8" }] })).toEqual({ kind: "no_recent_price" });
      expect(referencePrice({ ...none, secondCandles: [], minuteCandles: [] })).toEqual({ kind: "no_recent_price" });
    });
  });
});

// Owner, 10 Dec 2026: with no prior trade and no 1-second candle within 60 s, a prior trade up to
// 5 minutes old is the reference, medium confidence at most (SPEC 4.2 rule 2b, 4.6).
describe("reference up to 5 minutes old (rule 2b, owner 10 Dec 2026)", () => {
  const base = { swap, feePct: "0.25", medianSizeUsd: new Decimal(100) };
  const older = (age: number, extra: Partial<EngineTrade> = {}) => trade({ id: `t${age}`, block: B - age, timestamp: T - age, side: "sell", quoteAmount: "99.75", ...extra });

  it("asks for 1-second candles first: a fresh candle beats an older trade", () => {
    expect(referencePrice({ ...base, priorTrades: [older(200)] }).kind).toBe("need_second_candles");
    const r = referencePrice({ ...base, priorTrades: [older(200)], secondCandles: [{ start: T - 30, close: "7" }] });
    expect(r.kind).toBe("second_candle");
  });

  it("with only stale 1-second candles, takes the prior trade up to 300 s old, fee removed, with its age", () => {
    const r = referencePrice({ ...base, priorTrades: [older(200)], secondCandles: [{ start: T - 90, close: "7" }] });
    expect(r.kind).toBe("prior_trade");
    if (r.kind === "prior_trade") {
      expect(r.ageSeconds).toBe(200);
      expect(r.price.toFixed()).toBe("100");
    }
  });

  it("with no 1-second candles at all, takes the older prior trade before the minute candle", () => {
    const r = referencePrice({ ...base, priorTrades: [older(300)], secondCandles: [] });
    expect(r.kind === "prior_trade" && r.ageSeconds).toBe(300);
  });

  it("a trade exactly 300 s old qualifies; 301 s does not", () => {
    expect(referencePrice({ ...base, priorTrades: [older(301)], secondCandles: [{ start: T - 90, close: "7" }] })).toEqual({ kind: "no_recent_price" });
    expect(referencePrice({ ...base, priorTrades: [older(301)], secondCandles: [] }).kind).toBe("need_minute_candles");
  });

  it("steps back past oversized trades within the 5 minutes, as rule 1 does within 60 s", () => {
    const r = referencePrice({ ...base, priorTrades: [older(100, { sizeUsd: "5000" }), older(250)], secondCandles: [] });
    expect(r.kind === "prior_trade" && r.tradeId).toBe("t250");
  });

  it("a block of several trades over 0.05% apart still needs the block order", () => {
    const r = referencePrice({ ...base, priorTrades: [older(120), older(120, { id: "u", txHash: "tx-u", quoteAmount: "120" })], secondCandles: [] });
    expect(r).toEqual({ kind: "need_block_order", block: B - 120 });
  });
});
