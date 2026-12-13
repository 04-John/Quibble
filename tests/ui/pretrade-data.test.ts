import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import Decimal from "decimal.js";
import {
  bandBars,
  BAND_MIN_TRADES,
  cheapestPool,
  deepestPool,
  estimateOf,
  fmtLiquidity,
  fmtRange,
  headline,
  PAID_MORE_GAP_PCT,
  parseSide,
  parseSize,
  poolLabel,
  poolRows,
  READ_MAX,
  READ_TEMPLATES,
  readLines,
  scaleMax,
  searchTokens,
  tokenCards,
} from "@/components/pretrade-data";
import { IndexResponse, PretradeResponse } from "@/types/api";

// Lane A's real responses from the deployed site (tests/fixtures/api, fixtures runs 48945025233 and 48972513061).
const load = (name: string) => PretradeResponse.parse((JSON.parse(readFileSync(`tests/fixtures/api/pretrade-${name}.json`, "utf8")) as { body: unknown }).body);
const sol = load("busy-sol"); // SOL $1,000 buy: three pools, each with a full range
const peaq = load("thin-peaq"); // PEAQ $500 sell: one pool with a full range
const peaq20k = load("thin-peaq-20k-buy"); // PEAQ $20,000 buy: impact above the fee, no range
const sol10k = load("busy-sol-10k-sell"); // SOL $10,000 sell: three pools, none with a range
const byAddress = (r: PretradeResponse, a: string) => r.pools.find((p) => p.poolAddress.startsWith(a))!;

describe("pre-trade estimate per pool (SPEC 4.9)", () => {
  it("is fee + expected impact + the middle half of the unexplained cost, in Decimal", () => {
    for (const p of sol.pools) {
      const e = estimateOf(p);
      expect(e.kind).toBe("range");
      if (e.kind !== "range") continue;
      const expected = new Decimal(p.feePct!).plus(p.expectedImpactPct!);
      expect(e.lowPct).toBe(expected.plus(p.typicalUnexplained!.p25).toNumber());
      expect(e.highPct).toBe(expected.plus(p.typicalUnexplained!.p75).toNumber());
    }
  });

  it("is fee + impact alone when similar trades are too few for a range", () => {
    for (const p of [...peaq20k.pools, ...sol10k.pools]) {
      expect(p.typicalUnexplained).toBeNull();
      expect(estimateOf(p)).toEqual({ kind: "expected", expectedPct: new Decimal(p.feePct!).plus(p.expectedImpactPct!).toNumber() });
    }
  });

  it("says why when there are few trades this size (SPEC 4.9, owner 12 Dec 2026, late night)", () => {
    const p = { ...sol.pools[0], expectedImpactPct: null, typicalUnexplained: null, impactSource: "none" as const, notEstimated: "few_trades_this_size" as const };
    expect(estimateOf(p)).toEqual({ kind: "none", reason: "Not estimated: few trades this size in the last 24 hours" });
  });

  it("on a real response at $4,000: the pool with few trades this size says so, the other two are estimated", () => {
    const r = load("busy-sol-4k-buy");
    const ne = r.pools.filter((p) => p.notEstimated === "few_trades_this_size");
    expect(ne.map((p) => p.poolAddress.slice(0, 8))).toEqual(["BVRbyLjj"]);
    expect(estimateOf(ne[0])).toEqual({ kind: "none", reason: "Not estimated: few trades this size in the last 24 hours" });
    for (const p of r.pools.filter((x) => x.notEstimated === null)) expect(estimateOf(p).kind).not.toBe("none");
  });

  it("has no figure without a fee or a fit (the real pool with that field missing)", () => {
    const p = sol.pools[0];
    expect(estimateOf({ ...p, feePct: null }).kind).toBe("none");
    expect(estimateOf({ ...p, expectedImpactPct: null, typicalUnexplained: null }).kind).toBe("none");
  });
});

describe("the pool with the lowest likely cost (owner, 12 Dec 2026)", () => {
  it("is the lowest upper end among pools with a full range", () => {
    const pick = cheapestPool(sol.pools)!;
    expect(pick.poolAddress).toBe(byAddress(sol, "BGm1").poolAddress);
    const highs = sol.pools.map((p) => new Decimal(p.feePct!).plus(p.expectedImpactPct!).plus(p.typicalUnexplained!.p75));
    const min = Decimal.min(...highs);
    expect(new Decimal(pick.feePct!).plus(pick.expectedImpactPct!).plus(pick.typicalUnexplained!.p75).eq(min)).toBe(true);
  });

  it("falls back to the lowest fee + impact when no pool has a range", () => {
    const pick = cheapestPool(sol10k.pools)!;
    const sums = sol10k.pools.map((p) => new Decimal(p.feePct!).plus(p.expectedImpactPct!));
    expect(new Decimal(pick.feePct!).plus(pick.expectedImpactPct!).eq(Decimal.min(...sums))).toBe(true);
  });

  it("never picks a pool with no fee or no fit", () => {
    const pools = sol.pools.map((p) => (p.poolAddress.startsWith("BGm1") ? { ...p, feePct: null } : p));
    expect(cheapestPool(pools)!.poolAddress).not.toBe(byAddress(sol, "BGm1").poolAddress);
    expect(cheapestPool(sol.pools.map((p) => ({ ...p, expectedImpactPct: null, typicalUnexplained: null })))).toBeNull();
  });

  it("the deepest pool is the highest liquidity", () => {
    expect(deepestPool(sol.pools)!.reserveUsd).toBe(Math.max(...sol.pools.map((p) => p.reserveUsd!)));
  });
});

describe("How to read this (owner, 12 Dec 2026)", () => {
  const name = (r: PretradeResponse, p: (typeof r.pools)[number]) => poolLabel(p, r.pools);

  it("1: the deepest pool is not the cheapest", () => {
    // SOL $10,000 sell: the cheapest pool is not the deepest, and no pool paid more beyond fee and impact.
    expect(readLines(sol10k.pools)).toContain(READ_TEMPLATES.deepestNotCheapest(name(sol10k, cheapestPool(sol10k.pools)!)));
    expect(readLines(peaq.pools).some((l) => l.startsWith("The deepest pool"))).toBe(false);
  });

  it("2: a pool's p75 is at least 5 bp above the next-highest pool's", () => {
    const top = byAddress(sol, "BGm1");
    expect(new Decimal(top.typicalUnexplained!.p75).minus(byAddress(sol, "BVRb").typicalUnexplained!.p75).gte(PAID_MORE_GAP_PCT)).toBe(true);
    // Without that pool, the other two are 2.9 bp apart: no line.
    const rest = sol.pools.filter((p) => p !== top);
    expect(readLines(rest).some((l) => l.includes("paid more"))).toBe(false);
  });

  it("1 and 2 naming the same pool become one line: SOL $1,000 (owner, 12 Dec 2026)", () => {
    const top = byAddress(sol, "BGm1");
    expect(cheapestPool(sol.pools)).toBe(top);
    const lines = readLines(sol.pools);
    expect(lines[0]).toBe(
      `${name(sol, top)} has the lowest likely cost at this size, though its trades have recently paid more beyond fee and impact, so its range is wider.`,
    );
    expect(lines).not.toContain(READ_TEMPLATES.deepestNotCheapest(name(sol, top)));
    expect(lines).not.toContain(READ_TEMPLATES.paidMore(name(sol, top)));
  });

  it("3: in the cheapest pool, expected impact exceeds the fee", () => {
    expect(readLines(peaq20k.pools)).toContain(READ_TEMPLATES.impactOverFee(name(peaq20k, peaq20k.pools[0])));
    expect(readLines(sol.pools).some((l) => l.startsWith("At this size"))).toBe(false);
  });

  it("4: a pool with a fee has no full range, and at least one pool on screen has a range (owner with lane A, 13 Dec 2026)", () => {
    expect(READ_TEMPLATES.rough()).toBe("Few similar trades in the last 24 hours, so these ranges are rough.");
    // SOL at $4,000: two pools with a range, one with a fee and few trades this size.
    const sol4k = load("busy-sol-4k-buy");
    expect(sol4k.pools.some((p) => estimateOf(p).kind === "range")).toBe(true);
    expect(readLines(sol4k.pools)).toContain(READ_TEMPLATES.rough());
    // Every pool with a range: nothing is rough.
    expect(readLines(sol.pools)).not.toContain(READ_TEMPLATES.rough());
    // No range on screen at all (PEAQ at $20,000; lane A's fetched SOLO and USELESS): no "these ranges".
    for (const r of [peaq20k, load("untracked-nofee"), load("untracked-fee")]) {
      expect(r.pools.some((p) => estimateOf(p).kind === "range")).toBe(false);
      expect(readLines(r.pools)).not.toContain(READ_TEMPLATES.rough());
    }
  });

  it("keeps the fixed order, at most three lines, and is empty (card hidden) when none holds", () => {
    expect(readLines(sol10k.pools)).toEqual([
      READ_TEMPLATES.deepestNotCheapest(name(sol10k, cheapestPool(sol10k.pools)!)),
      READ_TEMPLATES.impactOverFee(name(sol10k, cheapestPool(sol10k.pools)!)),
    ]);
    const sol4k = load("busy-sol-4k-buy");
    expect(readLines(sol4k.pools)).toEqual([READ_TEMPLATES.cheapestPaidMore(name(sol4k, cheapestPool(sol4k.pools)!)), READ_TEMPLATES.rough()]);
    for (const r of [sol, peaq, peaq20k, sol10k]) expect(readLines(r.pools).length).toBeLessThanOrEqual(READ_MAX);
    expect(readLines(peaq.pools)).toEqual([]);
  });
});

describe("pool table and headline", () => {
  it("names twin pools apart by fee, and tags the cheapest and the deepest", () => {
    const rows = poolRows(sol.pools);
    expect(rows.map((r) => r.label)).toEqual(["Raydium · SOL / USDC", "Meteora DLMM · SOL / USDC, 0.10% fee", "Meteora DLMM · SOL / USDC, 0.20% fee"]);
    expect(rows.map((r) => r.tags)).toEqual([["Deepest pool"], ["Lowest likely cost"], []]);
    expect(rows.every((r) => r.age === "57 min old")).toBe(true);
    expect(rows[1].feeAtLeast).toBe(true);
  });

  it("does not call a lone pool the deepest", () => {
    expect(poolRows(peaq.pools)[0].tags).toEqual(["Lowest likely cost"]);
  });

  it("bars run from 0% to 2%, or further when a figure is higher", () => {
    expect(scaleMax(sol.pools)).toBe(2);
    expect(scaleMax(peaq20k.pools)).toBe(11);
    for (const r of [sol, peaq, peaq20k, sol10k]) for (const row of poolRows(r.pools)) expect(row.bar!.left + row.bar!.width).toBeLessThanOrEqual(101);
  });

  it("the headline is the cheapest pool's range in USD at the size", () => {
    const p = cheapestPool(sol.pools)!;
    const e = new Decimal(p.feePct!).plus(p.expectedImpactPct!);
    const usd = (pct: Decimal) => `$${pct.times(sol.sizeUsd).div(100).toFixed(2)}`;
    expect(headline(sol)).toEqual({ kind: "range", low: usd(e.plus(p.typicalUnexplained!.p25)), high: usd(e.plus(p.typicalUnexplained!.p75)), atLeast: true });
    expect(headline(peaq20k)).toMatchObject({ kind: "expected", atLeast: false });
  });

  it("ranges use a true minus sign and never −0.00", () => {
    expect(fmtRange(-0.0012, 0.18)).toBe("0.00–0.18%");
    expect(fmtRange(-0.05, 0.18)).toBe("−0.05–0.18%");
  });

  it("liquidity in short form", () => {
    expect(fmtLiquidity(sol.liquidity!.reserveUsd)).toBe("$12.8M");
    expect(fmtLiquidity(peaq.liquidity!.reserveUsd)).toBe("$161k");
  });
});

describe("cost by trade size (owner, 12 Dec 2026)", () => {
  it("shows each band's most recent day with at least 20 trades", () => {
    const bars = bandBars(sol.bands);
    expect(bars.map((b) => [b.band, b.date])).toEqual([
      ["lt100", "2026-12-11"],
      ["100to1k", "2026-12-11"],
      ["1kto10k", "2026-12-11"],
      ["gte10k", "2026-12-10"],
    ]);
    const gte = sol.bands.find((b) => b.band === "gte10k" && b.date === "2026-12-10")!;
    expect(bars[3]).toMatchObject({ trades: gte.tradeCount, text: "20.0 bp" });
    for (const b of bars) expect(b.trades).toBeGreaterThanOrEqual(BAND_MIN_TRADES);
  });

  it("hides a band with no such day", () => {
    expect(bandBars(peaq.bands).map((b) => b.band)).toEqual(["lt100", "100to1k"]);
  });

  it("hides a day under 20 trades (that day dropped from the real series)", () => {
    const thin = sol.bands.map((b) => (b.band === "gte10k" && b.date === "2026-12-10" ? { ...b, tradeCount: BAND_MIN_TRADES - 1 } : b));
    expect(bandBars(thin).find((b) => b.band === "gte10k")!.date).toBe("2026-12-09");
  });

  it("has no bars when no band qualifies", () => {
    expect(bandBars([])).toEqual([]);
  });
});

describe("tracked tokens (11)", () => {
  const index = IndexResponse.parse((JSON.parse(readFileSync("tests/fixtures/api/index-all-7d.json", "utf8")) as { body: unknown }).body);
  const cards = tokenCards(index.tokens);

  it("carry liquidity, pools and the median total cost in bp", () => {
    const solCard = cards.find((c) => c.name === "SOL")!;
    expect(solCard.liquidity).toBe(fmtLiquidity(index.tokens.find((t) => t.symbol === "SOL")!.liquidityUsd!));
    expect(solCard.total).toMatch(/^\d+\.\d bp$/);
    expect(cards).toHaveLength(index.tokens.length);
  });

  it("search matches a symbol's start or the whole mint", () => {
    expect(searchTokens(cards, "so").map((c) => c.name)).toContain("SOL");
    expect(searchTokens(cards, sol.mint).map((c) => c.mint)).toEqual([sol.mint]);
    expect(searchTokens(cards, "  ")).toHaveLength(cards.length);
  });
});

describe("the address bar", () => {
  it("reads size and side, falling back to $1,000 and buy", () => {
    expect(parseSize("10000")).toBe(10_000);
    expect(parseSize("$2,500")).toBe(2_500);
    expect(parseSize("0")).toBe(1_000);
    expect(parseSize("abc")).toBe(1_000);
    expect(parseSize(undefined)).toBe(1_000);
    expect(parseSide("sell")).toBe("sell");
    expect(parseSide("x")).toBe("buy");
  });
});
