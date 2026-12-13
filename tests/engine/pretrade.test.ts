// Pre-trade check (SPEC 4.9; owner, 12 Dec 2026): for a pool and a size, the fee plus the impact the robust
// fit over the last 24 hours gives at that size (each trade's reference keeping the 6-hour median, as the
// audit's widened fit does), and the middle half of the unexplained cost that trades in the same size band
// paid in those 24 hours, against the same fit.
import { describe, expect, it } from "vitest";
import { D } from "@/engine/decimal";
import type { PoolFee } from "@/engine/fee";
import { fitImpact, fitPoints } from "@/engine/impact";
import { indexTokenBands, nearestRank, sizeBand, type IndexRowInput } from "@/engine/indexday";
import { largestSizeUnder, pretradePool } from "@/engine/pretrade";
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
    // Fewer than 20 of the thin pool's $50 trades in the under-$100 band. (Until 12 Dec this used $20,000, above every
    // trade in the pool; the owner's rule below now leaves such a size not estimated, checked here too.)
    const r = pretradePool({ trades: thin, now: NOW, fee, sizeUsd: "60" });
    expect(r.expectedImpactPct).not.toBeNull();
    expect(r.typicalUnexplained).toBeNull();
    expect(pretradePool({ trades: thin, now: NOW, fee, sizeUsd: "20000" }).notEstimated).toBe("few_trades_this_size");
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

// SPEC 4.9 (owner, 12 Dec 2026, late night): on 12 Dec at 20:00 and 21:00 UTC the 0.20% Meteora SOL/USDC pool's
// 24-hour fit was led by trades under $10 (35 of 56), and its median slope read 2.50% and 4.35% at $1,000, where
// its trades over $500 had paid 0.0003% to 0.20% above the fee. A pool shows an impact only when at least 5 of the
// fit's trades were at least half the size asked for.
describe("pretradePool: not estimated with few trades this size", () => {
  const swap = { block: Number.MAX_SAFE_INTEGER, timestamp: NOW };
  const atLeast = (trades: EngineTrade[], usd: number) =>
    fitPoints({ swap, feePct: "0.25", trades, medianSizeUsd: medianSizeUsd({ swap, trades }), spanSeconds: 86_400 }).filter((p) => p.sizeUsd.gte(usd)).length;
  // The pool above without its largest trades, then `n` of them back, so exactly `n` usable fit trades are $2,450.
  const withLargest = (n: number): EngineTrade[] => {
    const all = pool(25, () => 0);
    const small = all.filter((t) => Number(t.sizeUsd) < 2450);
    const large = all.filter((t) => Number(t.sizeUsd) === 2450);
    for (let k = 0; k <= large.length; k++) {
      const kept = [...small, ...large.slice(0, k)].sort((x, y) => x.timestamp - y.timestamp);
      if (atLeast(kept, 2450) === n) return kept;
    }
    throw new Error(`no subset with ${n} usable $2,450 trades`);
  };

  it("4 fit trades at half the size or more: no impact, no range, and the reason", () => {
    const trades = withLargest(4);
    const r = pretradePool({ trades, now: NOW, fee, sizeUsd: "4900" });
    expect(r.notEstimated).toBe("few_trades_this_size");
    expect(r.expectedImpactPct).toBeNull();
    expect(r.typicalUnexplained).toBeNull();
    expect(r.impactSource).toBe("none");
    expect(r.feePct!.toString()).toBe("0.25");
    expect(r.fitTrades).toBeGreaterThanOrEqual(20);
  });

  it("5 of them: estimated as before", () => {
    const r = pretradePool({ trades: withLargest(5), now: NOW, fee, sizeUsd: "4900" });
    expect(r.notEstimated).toBeNull();
    expect(r.impactSource).toBe("fit_24h");
    expect(r.expectedImpactPct).not.toBeNull();
  });

  it("half the size counts: a trade of exactly half is near enough", () => {
    expect(pretradePool({ trades: withLargest(5), now: NOW, fee, sizeUsd: "4900" }).notEstimated).toBeNull();
    expect(pretradePool({ trades: withLargest(5), now: NOW, fee, sizeUsd: "4900.02" }).notEstimated).toBe("few_trades_this_size");
  });

  it("a size far above every trade in the pool is not estimated; small sizes are unaffected", () => {
    const trades = pool(25, () => 0);
    expect(pretradePool({ trades, now: NOW, fee, sizeUsd: "10000" }).notEstimated).toBe("few_trades_this_size");
    expect(pretradePool({ trades, now: NOW, fee, sizeUsd: "300" }).notEstimated).toBeNull();
  });
});

// Owner, 13 Dec 2026: a fetched token's capped pool adds large trades with the 5 minutes before each, which only
// serve as their references. `pointIds` names the trades that may be fit points; without it, all may.
describe("pretradePool: reference-only trades", () => {
  it("trades outside pointIds price the others but are neither fit points nor counted", () => {
    const trades = pool(25, () => 0);
    const all = pretradePool({ trades, now: NOW, fee, sizeUsd: "300" });
    const ids = new Set(trades.filter((_, i) => i % 3 !== 0).map((t) => t.id));
    const some = pretradePool({ trades, now: NOW, fee, sizeUsd: "300", pointIds: ids });
    const inWindow = trades.filter((t) => t.timestamp >= NOW - 86_400 && t.timestamp <= NOW);
    expect(some.tradeCount).toBe(inWindow.filter((t) => ids.has(t.id)).length);
    expect(some.fitTrades).toBeLessThan(all.fitTrades);
    expect(some.fitTrades).toBeGreaterThan(0);
    // Same trades, same references: with every id named, nothing changes.
    expect(pretradePool({ trades, now: NOW, fee, sizeUsd: "300", pointIds: new Set(trades.map((t) => t.id)) })).toEqual(all);
  });
});

// Owner, 13 Dec 2026 (item 3; SPEC 4.9 "Largest size under 1%"): the largest size whose likely total, fee + fitted
// impact + the median unexplained cost of that size's band (owner's choice, 13 Dec 2026), stays under 1%. Worked by hand.
describe("largestSizeUnder", () => {
  const m = (v: string) => new D(v);
  const flat = (v: string) => ({ lt100: m(v), "100to1k": m(v), "1kto10k": m(v), gte10k: m(v) });

  it("where the total reaches 1%: 0.25 + 0.05 + 0.0001 × S = 1 at S = $7,000", () => {
    const r = largestSizeUnder({ feePct: "0.25", k: "0.0001", bandMedians: flat("0.05"), largestSeenUsd: "100000" });
    expect(r).toEqual({ kind: "up_to", sizeUsd: new D(7000), reason: null });
  });

  it("never past the largest trade seen: with $5,000 the largest, 'at least $5,000'", () => {
    expect(largestSizeUnder({ feePct: "0.25", k: "0.0001", bandMedians: flat("0.05"), largestSeenUsd: "5000" })).toEqual({ kind: "at_least", sizeUsd: new D(5000), reason: "largest_trade" });
  });

  it("no impact (k = 0) and a total under 1%: at least the largest trade seen", () => {
    expect(largestSizeUnder({ feePct: "0.3", k: "0", bandMedians: flat("0.1"), largestSeenUsd: "20000" })).toEqual({ kind: "at_least", sizeUsd: new D(20000), reason: "largest_trade" });
  });

  it("a fee of 1% or more: none", () => {
    for (const f of ["1", "1.2"]) expect(largestSizeUnder({ feePct: f, k: "0", bandMedians: flat("0"), largestSeenUsd: "1000" })).toEqual({ kind: "none", sizeUsd: null, reason: "fee_at_limit" });
  });

  // One cent under the edge (owner, 13 Dec 2026): $1,000 itself is in the next band, whose median puts it over 1%.
  it("a band's median lifts the total over 1% at its lower edge: up to $999.99 (0.25 + 0.8 + 0.00001 × 1,000 = 1.06)", () => {
    const r = largestSizeUnder({ feePct: "0.25", k: "0.00001", bandMedians: { lt100: m("0"), "100to1k": m("0"), "1kto10k": m("0.8"), gte10k: m("0.8") }, largestSeenUsd: "50000" });
    expect(r).toEqual({ kind: "up_to", sizeUsd: new D("999.99"), reason: null });
  });

  it("a band without a median (under 20 trades) stops the walk: at least one cent under its lower edge", () => {
    const r = largestSizeUnder({ feePct: "0.25", k: "0.00001", bandMedians: { lt100: m("0"), "100to1k": m("0"), "1kto10k": null, gte10k: m("0") }, largestSeenUsd: "50000" });
    expect(r).toEqual({ kind: "at_least", sizeUsd: new D("999.99"), reason: "band_data" });
  });

  it("capped at the largest size the estimate covers when that is below the largest trade (owner, 13 Dec 2026)", () => {
    expect(largestSizeUnder({ feePct: "0.3", k: "0", bandMedians: flat("0.1"), largestSeenUsd: "20000", coveredUsd: "4321.567" })).toEqual({ kind: "at_least", sizeUsd: new D("4321.56"), reason: "largest_estimate" });
    expect(largestSizeUnder({ feePct: "0.3", k: "0", bandMedians: flat("0.1"), largestSeenUsd: "20000", coveredUsd: "30000" }).reason).toBe("largest_trade");
  });

  it("sizes are whole cents, rounded down: 0.25 + 0.05 + 0.0003 × S = 1 at S = $2,333.33", () => {
    expect(largestSizeUnder({ feePct: "0.25", k: "0.0003", bandMedians: flat("0.05"), largestSeenUsd: "100000" }).sizeUsd).toEqual(new D("2333.33"));
  });

  it("the smallest band without a median, or over 1% already: none", () => {
    expect(largestSizeUnder({ feePct: "0.25", k: "0", bandMedians: { lt100: null }, largestSeenUsd: "50" }).reason).toBe("few_trades");
    expect(largestSizeUnder({ feePct: "0.5", k: "0", bandMedians: flat("0.6"), largestSeenUsd: "500" }).reason).toBe("over_at_smallest");
  });

  it("a negative median lowers the total: 0.25 − 0.05 + 0.0001 × S = 1 at S = $8,000", () => {
    expect(largestSizeUnder({ feePct: "0.25", k: "0.0001", bandMedians: flat("-0.05"), largestSeenUsd: "100000" })).toEqual({ kind: "up_to", sizeUsd: new D(8000), reason: null });
  });

  it("in the top band: 0.04 + 0.01 + 0.000002 × S = 1 at S = $475,000", () => {
    expect(largestSizeUnder({ feePct: "0.04", k: "0.000002", bandMedians: flat("0.01"), largestSeenUsd: "1000000" })).toEqual({ kind: "up_to", sizeUsd: new D(475000), reason: null });
  });

  it("no trades seen: none", () => {
    expect(largestSizeUnder({ feePct: "0.25", k: "0", bandMedians: flat("0"), largestSeenUsd: "0" }).reason).toBe("no_estimate");
  });
});

describe("pretradePool: largest size under 1%", () => {
  it("a flat pool costs about the fee at every size: at least the largest trade in the last 24 hours ($2,450), whatever size is asked", () => {
    for (const sizeUsd of ["300", "50000"]) {
      const r = pretradePool({ trades: pool(25, () => 0), now: NOW, fee, sizeUsd });
      expect(r.largestUnder1Pct).toEqual({ kind: "at_least", sizeUsd: new D(2450), reason: "largest_trade" });
    }
  });

  it("an unknown fee: none, no estimate; a 1% fee: none, fee at the limit", () => {
    expect(pretradePool({ trades: pool(25, () => 0), now: NOW, fee: { ...fee, feePct: null }, sizeUsd: "300" }).largestUnder1Pct.reason).toBe("no_estimate");
    expect(pretradePool({ trades: pool(25, () => 0), now: NOW, fee: { ...fee, feePct: new D(1) }, sizeUsd: "300" }).largestUnder1Pct.reason).toBe("fee_at_limit");
  });
});
