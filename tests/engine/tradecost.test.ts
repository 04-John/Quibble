// SPEC 4.4 and 4.5 (decided 7 Dec 2026): stored trades are costed against references taken
// from stored trades alone; a trade that would need a candle or an RPC block order gets no
// cost. Expected values worked by hand (Python Decimal, 50 digits), fee 0.25%.
import { describe, expect, it } from "vitest";
import type { EngineTrade } from "@/engine/reference";
import { storedTradeCosts } from "@/engine/tradecost";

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
