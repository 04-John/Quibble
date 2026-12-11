// SPEC 4.9 "Index rules" (decided 7 Dec 2026; oversize median from the fit row, owner, 11 Dec 2026): each
// collected trade costed from stored trades only, its expected impact from its hour's pool_fits row, its
// confidence as in 4.6; only medium and high trades enter; groups by DEX, liquidity tier and size band.
import { describe, expect, it } from "vitest";
import { D } from "@/engine/decimal";
import type { PoolFee } from "@/engine/fee";
import { indexGroups, indexTokens, indexTrades, sizeBand } from "@/engine/indexday";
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
    expect(byId.get("b")!.totalPct.toFixed()).toBe("0.5");
    expect(byId.get("b")!.grade).toBe("B"); // 0.10 < 0.2 <= 0.50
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

describe("indexGroups and indexTokens (owner, 11 Dec 2026)", () => {
  // Five collected trades; four in the index (judged), one not (low or unpriced).
  const J = (total: string, u: string, level: "high" | "medium", grade: "A" | "B" | "C" | "D" | "F") => ({ totalPct: new D(total), unexplainedPct: new D(u), level, grade });
  const rows = [
    { pool: "p1", dex: "orca", tier: 1, token: { mint: "SOL", symbol: "SOL" }, sizeUsd: new D(50), judged: J("0.3", "0.1", "high", "B") },
    { pool: "p1", dex: "orca", tier: 1, token: { mint: "SOL", symbol: "SOL" }, sizeUsd: new D(50), judged: J("0.5", "0.6", "high", "C") },
    { pool: "p2", dex: "orca", tier: 2, token: { mint: "BONK", symbol: "Bonk" }, sizeUsd: new D(500), judged: J("1.0", "0.3", "medium", "B") },
    { pool: "p3", dex: "raydium", tier: 1, token: { mint: "SOL", symbol: "SOL" }, sizeUsd: new D(50), judged: J("0.2", "-0.2", "high", "A") },
    { pool: "p3", dex: "raydium", tier: 1, token: { mint: "SOL", symbol: "SOL" }, sizeUsd: new D(50), judged: null },
  ];
  const g = indexGroups(rows);
  const find = (type: string, value: string) => g.find((x) => x.groupType === type && x.groupValue === value)!;

  it("leads with the median total cost; the unexplained median, its 90th percentile and the share graded C or worse beside it", () => {
    const all = find("all", "all");
    expect(all.tradeCount).toBe(4);
    expect(all.medianTotalPct!.toFixed()).toBe("0.4");
    expect(all.medianUnexplainedPct!.toFixed()).toBe("0.2");
    // Nearest rank: the ceil(0.9 × 4) = 4th smallest of -0.2, 0.1, 0.3, 0.6.
    expect(all.p90UnexplainedPct!.toFixed()).toBe("0.6");
    expect(all.shareCOrWorse!.toFixed()).toBe("0.25");
  });

  it("the high-confidence share is of every collected trade, judged or not; pools are counted per group", () => {
    const all = find("all", "all");
    expect(all.highShare!.toFixed()).toBe("0.6"); // 3 high of 5 collected
    expect(all.pools).toBe(3);
    expect(find("dex", "orca")).toMatchObject({ tradeCount: 3, pools: 2 });
    expect(find("tier", "1").highShare!.toFixed()).toBe("0.75");
    expect(find("size", "100to1k").medianTotalPct!.toFixed()).toBe("1");
  });

  it("a group with collected trades but none judged has no medians, not zeros", () => {
    const only = indexGroups([rows[4]]);
    expect(only.find((x) => x.groupType === "all")).toMatchObject({ tradeCount: 0, medianTotalPct: null, medianUnexplainedPct: null, p90UnexplainedPct: null, shareCOrWorse: null, pools: 1 });
  });

  it("per token: its main DEX (most judged trades), pools, trades and the same figures", () => {
    const t = indexTokens(rows);
    const sol = t.find((x) => x.mint === "SOL")!;
    expect(sol).toMatchObject({ symbol: "SOL", pools: 2, tradeCount: 3 });
    expect(["orca", "raydium"]).toContain(sol.mainDex);
    expect(sol.mainDex).toBe("orca"); // 2 judged on orca against 1 on raydium
    expect(sol.medianTotalPct!.toFixed()).toBe("0.3");
    expect(t.find((x) => x.mint === "BONK")).toMatchObject({ mainDex: "orca", tradeCount: 1, pools: 1 });
  });
});
