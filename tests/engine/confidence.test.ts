// SPEC 4.6 confidence, with the owner's decisions of 7 Dec 2026: a block median
// within 0.05% is judged by its age like a prior trade; the 5-trade rule counts
// stored trades in blocks before the swap's block with timestamp ≥ T − 3600.
import { describe, expect, it } from "vitest";
import { confidence, countsInTotals, recentTradeCount, walletUnexplainedTotal, type ConfidenceInput } from "@/engine/confidence";
import { D } from "@/engine/decimal";

const T = 5_000_000;
const priorTrade = (ageSeconds: number) => ({ kind: "prior_trade" as const, ageSeconds });
const exactFee = { feePct: new D("0.25"), confidenceCap: null };
const fitted = { source: "fit" as const, confidenceCap: null };
const good: ConfidenceInput = { reference: priorTrade(5), fee: exactFee, impact: fitted, recentTrades: 30 };
const level = (x: Partial<ConfidenceInput>) => confidence({ ...good, ...x }).level;
const reasons = (x: Partial<ConfidenceInput>) => confidence({ ...good, ...x }).reasons;

describe("high", () => {
  it("prior trade at most 15 s old and a fitted impact", () => {
    expect(confidence(good)).toEqual({ level: "high", reasons: [] });
    expect(level({ reference: priorTrade(15) })).toBe("high");
    expect(level({ reference: priorTrade(0) })).toBe("high");
  });

  it("a block median within 0.05% is judged by its age (decided 7 Dec)", () => {
    expect(level({ reference: { kind: "prior_block_median", ageSeconds: 15, blockOrderFailed: false } })).toBe("high");
    expect(level({ reference: { kind: "prior_block_median", ageSeconds: 16, blockOrderFailed: false } })).toBe("medium");
  });
});

describe("medium", () => {
  it("a prior trade 16 to 60 s old", () => {
    expect(level({ reference: priorTrade(16) })).toBe("medium");
    expect(level({ reference: priorTrade(60) })).toBe("medium");
    expect(reasons({ reference: priorTrade(16) })).toEqual([{ level: "medium", reason: "reference_over_15s" }]);
  });

  it("a prior trade or block median 61 s to 5 min old (rule 2b, owner 10 Dec 2026): medium at most, its own reason", () => {
    expect(reasons({ reference: priorTrade(61) })).toEqual([{ level: "medium", reason: "reference_over_60s" }]);
    expect(reasons({ reference: priorTrade(300) })).toEqual([{ level: "medium", reason: "reference_over_60s" }]);
    expect(reasons({ reference: { kind: "prior_block_median", ageSeconds: 200, blockOrderFailed: false } })).toEqual([{ level: "medium", reason: "reference_over_60s" }]);
    expect(reasons({ reference: priorTrade(60) })).toEqual([{ level: "medium", reason: "reference_over_15s" }]);
  });

  it("a second-level candle, with a pool fee under 0.1% (owner, 12 Dec 2026; was 0.30% or less)", () => {
    expect(level({ reference: { kind: "second_candle", ageSeconds: 2 }, fee: { feePct: new D("0.05"), confidenceCap: null } })).toBe("medium");
  });

  it("the constant-product fallback", () => {
    expect(level({ impact: { source: "constant_product", confidenceCap: "medium" } })).toBe("medium");
  });

  it("an impact fitted over 24 hours (owner, 9 Dec 2026), with its own reason", () => {
    expect(reasons({ impact: { source: "fit_24h", confidenceCap: "medium" } })).toEqual([{ level: "medium", reason: "impact_fit_24h" }]);
  });

  it("a block median after a failed order lookup, even when fresh", () => {
    const r = reasons({ reference: { kind: "prior_block_median", ageSeconds: 1, blockOrderFailed: true } });
    expect(r).toEqual([{ level: "medium", reason: "block_order_failed" }]);
  });

  it("an 'at least' fee or a per-DEX default fee caps the leg at medium", () => {
    expect(level({ fee: { feePct: new D("0.2"), confidenceCap: "medium", feeIsLowerBound: true } })).toBe("medium");
    expect(reasons({ fee: { feePct: new D("0.2"), confidenceCap: "medium", feeIsLowerBound: true } })).toEqual([{ level: "medium", reason: "fee_lower_bound" }]);
    expect(reasons({ fee: { feePct: new D("0.3"), confidenceCap: "medium" } })).toEqual([{ level: "medium", reason: "fee_estimated" }]);
  });
});

describe("low", () => {
  it("a minute candle", () => {
    expect(reasons({ reference: { kind: "minute_candle", ageSeconds: 100 } })).toEqual([{ level: "low", reason: "minute_candle" }]);
  });

  it("a one-second candle in a pool with a fee of 0.1% or more (owner, 12 Dec 2026)", () => {
    for (const fee of ["0.1", "0.25", "0.3001", "1.25"]) {
      const r = reasons({ reference: { kind: "second_candle", ageSeconds: 2 }, fee: { feePct: new D(fee), confidenceCap: null } });
      expect(r).toEqual([{ level: "low", reason: "candle_high_fee" }]);
    }
  });

  it("a one-second candle in a pool with a fee under 0.1% stays medium", () => {
    for (const fee of ["0.01", "0.05", "0.0999"]) {
      const r = reasons({ reference: { kind: "second_candle", ageSeconds: 2 }, fee: { feePct: new D(fee), confidenceCap: null } });
      expect(r).toEqual([{ level: "medium", reason: "second_candle" }]);
    }
  });

  it("no recent price", () => {
    expect(reasons({ reference: { kind: "no_recent_price" } })).toEqual([{ level: "low", reason: "no_recent_price" }]);
  });

  it("pool fee unknown", () => {
    expect(reasons({ fee: { feePct: null, confidenceCap: "low" } })).toEqual([{ level: "low", reason: "fee_unknown" }]);
  });

  it("no impact estimate", () => {
    expect(reasons({ impact: { source: "none", confidenceCap: "low" } })).toEqual([{ level: "low", reason: "no_impact" }]);
  });

  it("fewer than 5 trades in the 60 minutes before the swap", () => {
    expect(level({ recentTrades: 5 })).toBe("high");
    expect(reasons({ recentTrades: 4 })).toEqual([{ level: "low", reason: "thin_recent_trading" }]);
  });

  it("the worst condition wins, and every reason is listed, low first", () => {
    const r = confidence({ reference: priorTrade(30), fee: { feePct: null, confidenceCap: "low" }, impact: { source: "constant_product", confidenceCap: "medium" }, recentTrades: 2 });
    expect(r.level).toBe("low");
    expect(r.reasons).toEqual([
      { level: "low", reason: "fee_unknown" },
      { level: "low", reason: "thin_recent_trading" },
      { level: "medium", reason: "reference_over_15s" },
      { level: "medium", reason: "impact_fallback" },
    ]);
  });

  it("refuses a reference that still needs data fetched", () => {
    expect(() => confidence({ ...good, reference: { kind: "need_second_candles" } })).toThrow();
  });
});

describe("recent trades (decided 7 Dec): blocks before the swap's, timestamp ≥ T − 3600", () => {
  it("counts every side and size inside the edges", () => {
    const tr = (block: number, timestamp: number) => ({ block, timestamp });
    const trades = [tr(10, T - 3601), tr(11, T - 3600), tr(12, T - 100), tr(13, T - 1), tr(20, T), tr(21, T + 1)];
    expect(recentTradeCount({ swap: { block: 20, timestamp: T }, trades })).toBe(3);
  });
});

describe("totals leave low legs out (SPEC 4.6)", () => {
  it("high and medium count, low does not", () => {
    expect([countsInTotals("high"), countsInTotals("medium"), countsInTotals("low")]).toEqual([true, true, false]);
  });

  it("the wallet's unexplained total is summed per leg over counted legs", () => {
    const r = walletUnexplainedTotal({
      legs: [
        { confidence: "high", unexplainedUsd: new D("1.5") },
        { confidence: "medium", unexplainedUsd: new D("-0.25") },
        { confidence: "low", unexplainedUsd: new D("100") },
        { confidence: "low", unexplainedUsd: null },
      ],
    });
    expect(r.usd.toFixed()).toBe("1.25");
    expect(r.legs).toBe(2);
  });
});
