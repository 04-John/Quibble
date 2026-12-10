// SPEC 4.4 and 4.5 (decided 7 Dec 2026): stored trades are costed against references taken
// from stored trades alone; a trade that would need a candle or an RPC block order gets no
// cost. Expected values worked by hand (Python Decimal, 50 digits), fee 0.25%.
import { describe, expect, it } from "vitest";
import type { EngineTrade } from "@/engine/reference";
import { storedTradeCosts, tradeCostCache } from "@/engine/tradecost";

const t = (id: string, ts: number, side: "buy" | "sell", quote: string, size = "10", block = ts): EngineTrade => ({
  id,
  txHash: `tx-${id}`,
  block,
  timestamp: ts,
  side,
  baseAmount: "1",
  quoteAmount: quote,
  sizeUsd: size,
});

const base = { feePct: "0.25", medianSizeUsd: "10", select: () => true };

describe("storedTradeCosts", () => {
  it("costs a trade against the prior trade's pool price, fee removed", () => {
    // A sell at 99.75 leaves the pool at 99.75 ÷ 0.9975 = 100; a buy at 100.5 then costs 0.5%.
    const m = storedTradeCosts({ ...base, trades: [t("a", 100, "sell", "99.75"), t("b", 110, "buy", "100.5")] });
    expect(m.get("b")!.toString()).toBe("0.5");
    expect(m.has("a")).toBe(false); // nothing before it
  });

  it("steps over a block of only oversized trades (over 10 × the median)", () => {
    const trades = [t("a", 100, "sell", "99.75"), t("b", 110, "buy", "100.5"), t("c", 120, "sell", "199.5", "5000"), t("d", 125, "buy", "100.6")];
    const m = storedTradeCosts({ ...base, trades });
    // d's reference is b's pool price 100.5 × 0.9975 = 100.24875, not the oversized c.
    expect(m.get("d")!.toFixed(12)).toBe("0.350378433646");
  });

  it("with no median, no trade counts as oversized", () => {
    const trades = [t("b", 110, "buy", "100.5"), t("c", 120, "sell", "199.5", "5000"), t("d", 125, "buy", "100.6")];
    const m = storedTradeCosts({ ...base, medianSizeUsd: null, trades });
    // c leaves the pool at 199.5 ÷ 0.9975 = 200, so d bought 49.7% below it.
    expect(m.get("d")!.toFixed()).toBe("-49.7");
  });

  it("leaves out a trade whose nearest prior trade is over 60 s old", () => {
    const m = storedTradeCosts({ ...base, trades: [t("a", 100, "sell", "99.75"), t("e", 161, "buy", "100.5")] });
    expect(m.has("e")).toBe(false);
  });

  it("takes the block median when the block's prices are within 0.05%", () => {
    const trades = [t("p", 400, "sell", "99.75", "10", 400), t("q", 400, "sell", "99.79", "10", 400), t("f", 405, "buy", "100.5")];
    const m = storedTradeCosts({ ...base, trades });
    expect(m.get("f")!.toFixed(12)).toBe("0.479853663426");
  });

  it("leaves out a trade whose reference block spreads over 0.05% (it would need an RPC block order)", () => {
    // 99.75 and 99.80 leave pool prices 0.0501% apart.
    const trades = [t("p", 400, "sell", "99.75", "10", 400), t("q", 400, "sell", "99.80", "10", 400), t("f", 405, "buy", "100.5")];
    expect(storedTradeCosts({ ...base, trades }).has("f")).toBe(false);
  });

  it("never takes a trade in the same block as a reference", () => {
    const trades = [t("a", 100, "sell", "99.75", "10", 7), t("b", 100, "buy", "100.5", "10", 7)];
    expect(storedTradeCosts({ ...base, trades }).size).toBe(0);
  });

  it("costs only the selected trades, and the order the trades arrive in does not matter", () => {
    const trades = [t("d", 125, "buy", "100.6"), t("b", 110, "buy", "100.5"), t("a", 100, "sell", "99.75")];
    const m = storedTradeCosts({ ...base, trades, select: (x) => x.id === "b" });
    expect([...m.keys()]).toEqual(["b"]);
    expect(m.get("b")!.toString()).toBe("0.5");
  });
});

// Owner, 10 Dec 2026: one pool's trade costs are shared across the swaps audited in that pool.
// The cache must never change a figure: each call with it equals the same call without it.
describe("storedTradeCosts with a cache shared across legs", () => {
  const same = (a: Map<string, { toString(): string }>, b: Map<string, { toString(): string }>) => {
    expect([...a.keys()].sort()).toEqual([...b.keys()].sort());
    for (const [k, v] of a) expect(v.toString()).toBe(b.get(k)!.toString());
  };

  it("recomputes a trade when a different median changes which prior trades are oversized", () => {
    const trades = [t("a", 100, "sell", "99.75"), t("b", 110, "buy", "100.5"), t("c", 120, "sell", "199.5", "5000"), t("d", 125, "buy", "100.6")];
    const cache = tradeCostCache();
    for (const medianSizeUsd of ["10", "1000", null, "10"]) {
      same(storedTradeCosts({ ...base, medianSizeUsd, trades, cache }), storedTradeCosts({ ...base, medianSizeUsd, trades }));
    }
    // Median 10: d is priced from b; median 1000 or none: from c. Different answers, both right.
    expect(storedTradeCosts({ ...base, trades, cache }).get("d")!.toFixed(12)).toBe("0.350378433646");
    expect(storedTradeCosts({ ...base, medianSizeUsd: "1000", trades, cache }).get("d")!.toFixed()).toBe("-49.7");
  });

  it("recomputes when the fee differs", () => {
    const trades = [t("a", 100, "sell", "99.75"), t("b", 110, "buy", "100.5")];
    const cache = tradeCostCache();
    for (const feePct of ["0.25", "1", "0.25"]) same(storedTradeCosts({ ...base, feePct, trades, cache }), storedTradeCosts({ ...base, feePct, trades }));
  });

  it("recomputes when a newly loaded trade enters a trade's reference block or becomes its nearest block", () => {
    const first = [t("a", 100, "sell", "99.75", "10", 100), t("f", 130, "buy", "100.5", "10", 130)];
    const cache = tradeCostCache();
    same(storedTradeCosts({ ...base, trades: first, cache }), storedTradeCosts({ ...base, trades: first }));
    const sameBlock = [...first, t("q", 100, "sell", "99.70", "10", 100)];
    same(storedTradeCosts({ ...base, trades: sameBlock, cache }), storedTradeCosts({ ...base, trades: sameBlock }));
    const nearer = [...sameBlock, t("n", 120, "sell", "99.0", "10", 120)];
    same(storedTradeCosts({ ...base, trades: nearer, cache }), storedTradeCosts({ ...base, trades: nearer }));
  });

  it("matches the uncached result over many legs with different medians, fees and windows, and reuses work", () => {
    // A fixed pseudo-random pool: 400 trades over 2 hours, blocks of 1 to 4 trades, sizes over four orders of magnitude.
    let seed = 7;
    const rnd = () => ((seed = (seed * 1103515245 + 12345) % 2147483648) / 2147483648);
    const trades: EngineTrade[] = [];
    let ts = 1000;
    let block = 5000;
    let price = 100;
    for (let i = 0; trades.length < 400; i++) {
      ts += Math.floor(rnd() * 25);
      block += 1 + Math.floor(rnd() * 3);
      const n = 1 + Math.floor(rnd() * 4);
      for (let k = 0; k < n; k++) {
        price *= 1 + (rnd() - 0.5) / 500;
        const side = rnd() < 0.5 ? "buy" : "sell";
        trades.push(t(`x${i}-${k}`, ts, side, price.toFixed(6), (10 ** (rnd() * 4)).toFixed(2), block));
      }
    }
    const cache = tradeCostCache();
    let costed = 0;
    for (let leg = 0; leg < 30; leg++) {
      const T = 1000 + Math.floor(rnd() * (ts - 1000));
      const medianSizeUsd = leg % 7 === 3 ? null : (10 ** (rnd() * 3)).toFixed(2);
      const feePct = leg % 11 === 5 ? "0.3" : "0.25";
      const window = trades.filter((x) => x.timestamp >= T - 1800 && x.timestamp <= T + 1800);
      const args = { feePct, medianSizeUsd, trades: window, select: (x: EngineTrade) => x.timestamp >= T - 1200 };
      const cached = storedTradeCosts({ ...args, cache });
      same(cached, storedTradeCosts(args));
      costed += cached.size;
    }
    expect(costed).toBeGreaterThan(1000);
    expect(cache.hits).toBeGreaterThan(cache.misses);
  }, 60_000);
});
