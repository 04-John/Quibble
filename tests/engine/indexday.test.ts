// SPEC 4.9 "Index rules" (decided 7 Dec 2026; oversize median from the fit row, owner, 11 Dec 2026): each
// collected trade costed from stored trades only, its expected impact from its hour's pool_fits row, its
// confidence as in 4.6; only medium and high trades enter; groups by DEX, liquidity tier and size band.
import { describe, expect, it } from "vitest";
import { D } from "@/engine/decimal";
import type { PoolFee } from "@/engine/fee";
import { indexGroups, indexTrades, sizeBand } from "@/engine/indexday";
import type { EngineTrade } from "@/engine/reference";

const fee: PoolFee = { feePct: new D("0.25"), feeSource: "pool", feeIsLowerBound: false, confidenceCap: null, label: null };
const H = 36_000; // an hour boundary
const t = (id: string, ts: number, side: "buy" | "sell", quote: string, size = "50"): EngineTrade => ({ id, txHash: `tx-${id}`, block: ts, timestamp: ts, side, baseAmount: "1", quoteAmount: quote, sizeUsd: size });

// Six trades in the hour before H (for the 60-minute count), the last 30 s before it, and four in hour H.
const before = [300, 250, 200, 150, 100, 30].map((ago, i) => t(`b${i}`, H - ago, i % 2 ? "buy" : "sell", "99.9"));
const inHour = [t("a", H + 5, "sell", "99.75"), t("b", H + 10, "buy", "100.5"), t("c", H + 75, "buy", "100.6"), t("d", H + 20, "buy", "101", "5000")];
const trades = [...before, ...inHour].sort((x, y) => x.timestamp - y.timestamp);
const fits = new Map([[H, { slopeK: new D("0.001"), medianTradeSizeUsd: new D("50") }]]);

describe("size bands (SPEC 4.9, lower edge inclusive)", () => {
  it("under $100, $100 to $1,000, $1,000 to $10,000, $10,000 and over", () => {
    expect(["99.99", "100", "999.99", "1000", "9999.99", "10000"].map((x) => sizeBand(x))).toEqual(["lt100", "100to1k", "100to1k", "1kto10k", "1kto10k", "gte10k"]);
  });
});

describe("indexTrades", () => {
  const rows = indexTrades({ trades, from: H, to: H + 3600, fee, fits });
  const byId = new Map(rows.map((r) => [r.id, r]));

  it("costs a trade against its stored reference and takes impact from its hour's fit: u = total − fee − k × size", () => {
    // b buys at 100.5 after a sells at 99.75: pool price 99.75 ÷ 0.9975 = 100, total cost 0.5%; impact 0.001 × 50 = 0.05.
    expect(byId.get("b")!.unexplainedPct.toFixed()).toBe("0.2");
  });

  it("leaves out a trade with no stored reference within 60 s (c: 65 s after its prior trade)", () => {
    expect(byId.has("c")).toBe(false);
  });

  it("the oversize rule uses the fit row's median: d ($5,000 > 10 × $50) is costed, but never anyone's reference", () => {
    expect(byId.has("d")).toBe(true);
    // c's nearest earlier trade is d, oversized, so it would step back to b, which is 65 s old: still left out.
    expect(byId.has("c")).toBe(false);
  });

  it("keeps only trades in [from, to), and none from an hour without a fit row", () => {
    expect(rows.every((r) => r.timestamp >= H && r.timestamp < H + 3600)).toBe(true);
    expect(indexTrades({ trades, from: H, to: H + 3600, fee, fits: new Map() })).toEqual([]);
  });

  it("leaves out low-confidence trades: fewer than 5 trades in the hour before (SPEC 4.6)", () => {
    const thin = indexTrades({ trades: inHour, from: H, to: H + 3600, fee, fits });
    expect(thin).toEqual([]);
  });

  it("a reference over 15 s old makes a trade medium; it still counts (a: 35 s after b5); b's 5 s reference is high", () => {
    expect(byId.get("a")?.level).toBe("medium");
    expect(byId.get("b")?.level).toBe("high");
  });
});

describe("indexGroups", () => {
  it("median unexplained cost and trade count per group, overall and by DEX, tier and size band", () => {
    const g = indexGroups([
      { dex: "orca", tier: 1, sizeUsd: new D(50), unexplainedPct: new D("0.1") },
      { dex: "orca", tier: 2, sizeUsd: new D(500), unexplainedPct: new D("0.3") },
      { dex: "raydium", tier: 1, sizeUsd: new D(50), unexplainedPct: new D("-0.2") },
    ]);
    const find = (type: string, value: string) => g.find((x) => x.groupType === type && x.groupValue === value);
    expect(find("all", "all")).toMatchObject({ tradeCount: 3 });
    expect(find("all", "all")!.medianUnexplainedPct!.toFixed()).toBe("0.1");
    expect(find("dex", "orca")!.medianUnexplainedPct!.toFixed()).toBe("0.2");
    expect(find("tier", "1")!.tradeCount).toBe(2);
    expect(find("size", "lt100")!.tradeCount).toBe(2);
    expect(find("size", "100to1k")!.medianUnexplainedPct!.toFixed()).toBe("0.3");
  });
});
