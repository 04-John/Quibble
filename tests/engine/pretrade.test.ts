// Pre-trade check (SPEC 4.9; owner, 12 Dec 2026): for a pool and a size, the fee plus the impact the robust
// fit over the last 24 hours gives at that size (each trade's reference keeping the 6-hour median, as the
// audit's widened fit does), and the middle half of the unexplained cost that trades in the same size band
// paid in those 24 hours, against the same fit.
import { describe, expect, it } from "vitest";
import { D } from "@/engine/decimal";
import type { PoolFee } from "@/engine/fee";
import { fitImpact, fitPoints } from "@/engine/impact";
import { indexTokenBands, nearestRank, sizeBand, type IndexRowInput } from "@/engine/indexday";
import { pretradePool } from "@/engine/pretrade";
import { medianSizeUsd, type EngineTrade } from "@/engine/reference";

const NOW = 200_000;
const fee: PoolFee = { feePct: new D("0.25"), feeSource: "pool", feeIsLowerBound: false, confidenceCap: null, label: null };

// A trade every 20 s for `hours`, alternating sell and buy, sizes 50 to 2,450. `extra(i, size)`: percent a buy
// pays above the pool price of 100 on top of the 0.25% fee (sells always fill at 99.75, the price of 100 less the fee).
function pool(hours: number, extra: (i: number, size: number) => number): EngineTrade[] {
  const out: EngineTrade[] = [];
  for (let i = 0, ts = NOW - hours * 3600; ts < NOW; i++, ts += 20) {
    const sell = i % 2 === 0;
    const size = 50 + (i % 7) * 400;
    const quote = sell ? "99.75" : (100 * (1 + (0.25 + extra(i, size)) / 100)).toFixed(12);
    out.push({ id: `t${i}`, txHash: `t${i}`, block: ts, timestamp: ts, side: sell ? "sell" : "buy", baseAmount: "1", quoteAmount: quote, sizeUsd: String(size) });
  }
  return out;
}

describe("pretradePool", () => {
  it("a flat pool: every trade costs the fee give or take the fee convention (4.2), so impact is 0 and the middle half of unexplained is within 0.001 pp of 0", () => {
    const r = pretradePool({ trades: pool(25, () => 0), now: NOW, fee, sizeUsd: "300" });
    expect(r.impactSource).toBe("fit_24h");
    expect(r.expectedImpactPct!.toFixed()).toBe("0");
    expect(r.typicalUnexplained!.p25.abs().lt("0.001") && r.typicalUnexplained!.p75.abs().lt("0.001")).toBe(true);
    // Trades in the last 24 hours (86,400 s every 20 s).
    expect(r.tradeCount).toBe(4320);
  });

  it("is the audit's 24-hour fit for a swap made now, at the size asked for, with the same-band range against it", () => {
    const trades = pool(26, (i, size) => (i % 3) * 0.02 + size / 100_000);
    const swap = { block: Number.MAX_SAFE_INTEGER, timestamp: NOW };
    const points = fitPoints({ swap, feePct: "0.25", trades, medianSizeUsd: medianSizeUsd({ swap, trades }), spanSeconds: 86_400 });
    const fit = fitImpact({ points, feePct: "0.25" })!;
    const r = pretradePool({ trades, now: NOW, fee, sizeUsd: "450" });
    expect(r.expectedImpactPct!.toFixed()).toBe(fit.k.mul(450).toFixed());
    expect(r.fitTrades).toBe(fit.trades);
    const similar = points.filter((p) => sizeBand(p.sizeUsd) === "100to1k").map((p) => p.costPct.minus("0.25").minus(fit.k.mul(p.sizeUsd)));
    expect(r.typicalUnexplained).toEqual({ p25: nearestRank(similar, 0.25), p75: nearestRank(similar, 0.75), trades: similar.length });
    expect(r.typicalUnexplained!.p75.gt(r.typicalUnexplained!.p25)).toBe(true);
  });

  it("trades older than 24 hours are not used", () => {
    const recent = pool(24, () => 0);
    const old = pool(30, () => 5).filter((t) => t.timestamp < NOW - 86_400 - 120);
    const r = pretradePool({ trades: [...old, ...recent], now: NOW, fee, sizeUsd: "300" });
    expect(r.expectedImpactPct!.toFixed()).toBe("0");
  });

  it("fewer than 20 same-band trades: no range; fewer than 20 usable trades: no impact and no range", () => {
    const thin = pool(25, () => 0).filter((_, i) => i % 50 < 2);
    // No trade in the last 24 hours is $10,000 or over.
    const r = pretradePool({ trades: thin, now: NOW, fee, sizeUsd: "20000" });
    expect(r.expectedImpactPct).not.toBeNull();
    expect(r.typicalUnexplained).toBeNull();
    const r2 = pretradePool({ trades: pool(25, () => 0).slice(-15), now: NOW, fee, sizeUsd: "300" });
    expect([r2.expectedImpactPct, r2.impactSource, r2.typicalUnexplained]).toEqual([null, "none", null]);
  });

  it("with the fee unknown nothing is estimated", () => {
    const r = pretradePool({ trades: pool(25, () => 0), now: NOW, fee: { ...fee, feePct: null, feeSource: "unknown", confidenceCap: "low" }, sizeUsd: "300" });
    expect([r.feePct, r.expectedImpactPct, r.typicalUnexplained]).toEqual([null, null, null]);
  });
});

describe("nearestRank", () => {
  it("is the ⌈q × n⌉-th smallest", () => {
    const v = [5, 1, 4, 2, 3].map((x) => new D(x));
    expect([0.25, 0.5, 0.75, 0.9, 0].map((q) => nearestRank(v, q)!.toNumber())).toEqual([2, 3, 4, 5, 1]);
    expect(nearestRank([], 0.5)).toBeNull();
  });
});

describe("indexTokenBands (owner, 12 Dec 2026)", () => {
  const row = (mint: string, size: number, total: string | null): IndexRowInput => ({ pool: "p", dex: "orca", tier: 1, token: { mint, symbol: mint }, sizeUsd: new D(size), judged: total === null ? null : { totalPct: new D(total), unexplainedPct: new D(0), level: "high", grade: "A" } });

  it("per token and size band: the median total cost and count of index trades, bands under 20 left out", () => {
    const rows = [
      ...Array.from({ length: 20 }, (_, i) => row("SOL", 50, String(0.1 + i / 100))),
      ...Array.from({ length: 19 }, () => row("SOL", 500, "0.5")),
      ...Array.from({ length: 25 }, () => row("BONK", 20_000, "0.3")),
      row("SOL", 50, null),
    ];
    const b = indexTokenBands(rows);
    expect(b.map((x) => [x.mint, x.band, x.tradeCount, x.medianTotalPct.toFixed()])).toEqual([
      ["BONK", "gte10k", 25, "0.3"],
      ["SOL", "lt100", 20, "0.195"],
    ]);
  });
});
