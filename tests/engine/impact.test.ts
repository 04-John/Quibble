// SPEC 4.4 expected impact (robust fit, constant-product fallback) and the
// unexplained remainder, with the owner's decisions of 7 Dec 2026.
import { describe, expect, it } from "vitest";
import { D } from "@/engine/decimal";
import { expectedImpact, fitImpact, fitPoints, fitWindow, MIN_FIT_TRADES, unexplained, WIDE_WINDOW_SECONDS } from "@/engine/impact";
import type { EngineTrade } from "@/engine/reference";
import { tradeCostCache } from "@/engine/tradecost";

const T = 2_000_000;
const B = 900;
const trade = (id: string, block: number, ts: number, side: "buy" | "sell", quote: string, size: string): EngineTrade => ({
  id,
  txHash: `tx-${id}`,
  block,
  timestamp: ts,
  side,
  baseAmount: "1",
  quoteAmount: quote,
  sizeUsd: size,
});

describe("fit points: window trades with a stored-trade reference (decided 7 Dec)", () => {
  // fee 0.25%: keep factor 0.9975
  const trades = [
    trade("old", 100, T - 21_700, "buy", "100", "100"), // before T − 21600: not a fit point
    trade("t1", 110, T - 100, "sell", "99.75", "100"), // no prior trade within 60 s: would need a candle, left out
    trade("t2", 111, T - 95, "buy", "100.5", "200"), // ref = t1 sell: 99.75 / 0.9975 = 100 → cost 0.5%
    trade("t3", 112, T - 90, "buy", "101", "50"), // ref = t2 buy: 100.5 × 0.9975 = 100.24875
    trade("t6", 113, T - 85, "buy", "100", "100"), // ref = t3 buy: 101 × 0.9975 = 100.7475
    trade("t7", 113, T - 85, "sell", "101.5", "100"), // ref = t3 too
    trade("t8", 114, T - 80, "buy", "100.5", "100"), // block 113 holds t6 → 99.75 and t7 → 101.754…: spread 2% → needs RPC: left out
    trade("same", B, T, "buy", "100", "100"), // the swap's block: not a fit point
  ];
  const pts = fitPoints({ swap: { block: B, timestamp: T }, feePct: "0.25", trades, medianSizeUsd: "100" });

  it("keeps only trades whose reference comes from stored trades", () => {
    expect(pts.map((p) => p.id)).toEqual(["t2", "t3", "t6", "t7"]);
  });

  it("computes each trade's own total cost against its own reference", () => {
    expect(pts[0].costPct.toFixed()).toBe("0.5");
    expect(pts[1].costPct.eq(new D("101").minus("100.24875").div("100.24875").mul(100))).toBe(true);
    expect(pts[2].costPct.eq(new D("100").minus("100.7475").div("100.7475").mul(100))).toBe(true); // negative, kept
    expect(pts[3].costPct.eq(new D("100.7475").minus("101.5").div("100.7475").mul(100))).toBe(true);
    expect(pts.map((p) => p.sizeUsd.toFixed())).toEqual(["200", "50", "100", "100"]);
  });

  it("uses the swap's median for the oversize rule (decided 7 Dec)", () => {
    // with a median of 10, t1 (size 100 > 10 × 10 is false: exactly 100 is not over) still serves t2
    const p = fitPoints({ swap: { block: B, timestamp: T }, feePct: "0.25", trades, medianSizeUsd: "10" });
    expect(p[0].id).toBe("t2");
    // with a median of 9.99 the limit is 99.9: t1 (100) and t2 (200) are oversized, so t2 and t3 have no
    // reference; t6 and t7 use t3 (size 50); t8 steps back past block 113 (both 100) to t3, 10 s old
    const q = fitPoints({ swap: { block: B, timestamp: T }, feePct: "0.25", trades, medianSizeUsd: "9.99" });
    expect(q.map((x) => x.id)).toEqual(["t6", "t7", "t8"]);
    expect(q[2].costPct.eq(new D("100.5").minus("100.7475").div("100.7475").mul(100))).toBe(true);
  });
});

describe("fit window: 6 hours, or 24 when widened (owner, 9 Dec 2026)", () => {
  const at = (ts: number, block = 1) => ({ block, timestamp: ts }) as EngineTrade;
  it("6 hours by default: blocks before the swap's, timestamp at or after T − 21600", () => {
    const w = fitWindow({ block: B, timestamp: T });
    expect([w(at(T - 21_600)), w(at(T - 21_601)), w(at(T, B)), w(at(T - 1, B))]).toEqual([true, false, false, false]);
  });
  it("24 hours when widened: timestamp at or after T − 86400", () => {
    expect(WIDE_WINDOW_SECONDS).toBe(86_400);
    const w = fitWindow({ block: B, timestamp: T }, WIDE_WINDOW_SECONDS);
    expect([w(at(T - 86_400)), w(at(T - 86_401))]).toEqual([true, false]);
  });
  it("fit points over 24 hours take the same costing, only a wider window", () => {
    const trades = [trade("a", 10, T - 50_000, "sell", "99.75", "100"), trade("b", 11, T - 49_995, "buy", "100.5", "100")];
    expect(fitPoints({ swap: { block: B, timestamp: T }, feePct: "0.25", trades, medianSizeUsd: "100" })).toEqual([]);
    const wide = fitPoints({ swap: { block: B, timestamp: T }, feePct: "0.25", trades, medianSizeUsd: "100", spanSeconds: WIDE_WINDOW_SECONDS });
    expect(wide.map((p) => [p.id, p.costPct.toFixed()])).toEqual([["b", "0.5"]]);
  });
});

describe("robust fit: k = median of (c − f) / size", () => {
  const f = new D("0.25");
  // points on c = f + k·size exactly, so each slope is its own k
  const pts = (ks: string[]) => ks.map((k, i) => ({ id: String(i), sizeUsd: new D(100 + i), costPct: f.plus(new D(k).mul(100 + i)) }));

  it("gives the same fit with the shared cache, and a different fee is never served a cached slope", () => {
    const points = pts([...Array(12).fill("0.001"), ...Array(9).fill("0.003"), "0.002"]);
    const cache = tradeCostCache();
    for (const feePct of [f, new D("0.3"), f, new D("1")]) {
      const plain = fitImpact({ points, feePct })!;
      const cached = fitImpact({ points, feePct, cache })!;
      expect(cached.medianSlope.toString()).toBe(plain.medianSlope.toString());
      expect(cached.k.toString()).toBe(plain.k.toString());
    }
  });

  it("needs at least 20 trades", () => {
    expect(MIN_FIT_TRADES).toBe(20);
    expect(fitImpact({ points: pts(Array(19).fill("0.001")), feePct: f })).toBeNull();
    expect(fitImpact({ points: pts(Array(20).fill("0.001")), feePct: f })?.trades).toBe(20);
  });

  it("is the median slope, so a few outliers do not bend it", () => {
    // 18 slopes of 0.001, two wild ones (sandwiched trades): median stays 0.001
    const r = fitImpact({ points: pts([...Array(18).fill("0.001"), "5", "-5"]), feePct: f });
    expect(r?.k.toFixed()).toBe("0.001");
  });

  it("floors a negative median slope at zero (decided 7 Dec)", () => {
    const r = fitImpact({ points: pts(Array(21).fill("-0.002")), feePct: f });
    expect(r?.k.toFixed()).toBe("0");
    expect(r?.medianSlope.toFixed()).toBe("-0.002");
  });

  it("leaves out trades of zero size", () => {
    const p = [...pts(Array(20).fill("0.001")), { id: "z", sizeUsd: new D(0), costPct: new D(1) }];
    expect(fitImpact({ points: p, feePct: f })?.trades).toBe(20);
  });
});

describe("expected impact", () => {
  const swap = { timestamp: T, sizeUsd: "1000" };
  const noPool = { program: null, reserveUsd: null, reserveAt: null };

  it("from the fit: k × size, no cap", () => {
    const r = expectedImpact({ swap, fit: { k: new D("0.0002"), trades: 25 }, pool: noPool });
    expect(r.impactPct?.toFixed()).toBe("0.2");
    expect(r.source).toBe("fit");
    expect(r.confidenceCap).toBeNull();
  });

  it("a 24-hour fit when the 6-hour window has too few trades: k × size, medium at most (owner, 9 Dec 2026)", () => {
    const r = expectedImpact({ swap, fit: null, fit24: { k: new D("0.0002"), trades: 30 }, pool: noPool });
    expect(r.impactPct?.toFixed()).toBe("0.2");
    expect(r.source).toBe("fit_24h");
    expect(r.confidenceCap).toBe("medium");
    expect(r.source === "fit_24h" && r.fitTrades).toBe(30);
  });

  it("the 6-hour fit wins over a 24-hour one, and a 24-hour fit wins over the constant-product estimate", () => {
    const cp = { program: "raydium-amm-v4", reserveUsd: "1000000", reserveAt: T };
    expect(expectedImpact({ swap, fit: { k: new D("0.0001"), trades: 25 }, fit24: { k: new D("0.0002"), trades: 90 }, pool: cp }).source).toBe("fit");
    expect(expectedImpact({ swap, fit: null, fit24: { k: new D("0.0002"), trades: 90 }, pool: cp }).source).toBe("fit_24h");
    expect(expectedImpact({ swap, fit: null, fit24: null, pool: cp }).source).toBe("constant_product");
  });

  it("constant-product fallback: input USD ÷ (reserve USD ÷ 2), medium at most", () => {
    // 1000 / (1,000,000 / 2) = 0.002 → 0.2%
    const r = expectedImpact({ swap, fit: null, pool: { program: "raydium-amm-v4", reserveUsd: "1000000", reserveAt: T + 1800 } });
    expect(r.impactPct?.toFixed()).toBe("0.2");
    expect(r.source).toBe("constant_product");
    expect(r.confidenceCap).toBe("medium");
    expect(expectedImpact({ swap, fit: null, pool: { program: "raydium-cpmm", reserveUsd: "1000000", reserveAt: T - 3599 } }).source).toBe("constant_product");
  });

  it("no fallback when the snapshot is 1 hour or more from the swap, either side", () => {
    for (const at of [T + 3600, T - 3600]) {
      const r = expectedImpact({ swap, fit: null, pool: { program: "raydium-amm-v4", reserveUsd: "1000000", reserveAt: at } });
      expect(r).toMatchObject({ impactPct: null, source: "none", confidenceCap: "low" });
    }
  });

  it("never the fallback for a concentrated-liquidity or DLMM pool", () => {
    for (const program of ["orca-whirlpool", "raydium-clmm", "meteora-dlmm", "meteora-damm-v2"]) {
      const r = expectedImpact({ swap, fit: null, pool: { program, reserveUsd: "1000000", reserveAt: T } });
      expect(r.source, program).toBe("none");
    }
  });

  it("no estimate without a fit or a usable reserve: low", () => {
    expect(expectedImpact({ swap, fit: null, pool: noPool })).toMatchObject({ impactPct: null, source: "none", confidenceCap: "low" });
    expect(expectedImpact({ swap, fit: null, pool: { program: "raydium-amm-v4", reserveUsd: "0", reserveAt: T } }).source).toBe("none");
  });
});

describe("unexplained = total − fee − expected impact", () => {
  it("in percent and in USD", () => {
    // 0.5 − 0.25 − 0.1 = 0.15%; 0.15% of $2,000 = $3
    const u = unexplained({ totalCostPct: "0.5", feePct: "0.25", impactPct: "0.1", sizeUsd: "2000" });
    expect(u.pct?.toFixed()).toBe("0.15");
    expect(u.usd?.toFixed()).toBe("3");
  });

  it("keeps a negative remainder", () => {
    expect(unexplained({ totalCostPct: "0.1", feePct: "0.25", impactPct: "0", sizeUsd: "100" }).pct?.toFixed()).toBe("-0.15");
  });

  it("is null without an impact estimate or a fee", () => {
    expect(unexplained({ totalCostPct: "0.5", feePct: "0.25", impactPct: null, sizeUsd: "100" })).toEqual({ pct: null, usd: null });
    expect(unexplained({ totalCostPct: "0.5", feePct: null, impactPct: "0.1", sizeUsd: "100" })).toEqual({ pct: null, usd: null });
  });
});
