import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import Decimal from "decimal.js";
import { allRow, fmtBp, fmtShare, groupCount, groupItems, groupLabel, latestDate, tokenItems, totalTrades, GROUP_MIN_TRADES } from "@/components/index-data";
import { IndexResponse } from "@/types/api";

const index = IndexResponse.parse((JSON.parse(readFileSync("tests/fixtures/api/index-all-7d.json", "utf8")) as { body: unknown }).body);

describe("execution index (10, SPEC 4.9)", () => {
  const day = latestDate(index)!;

  it("shows the latest day, since daily medians cannot be combined", () => {
    expect(day).toBe(index.range.to);
    expect(allRow(index, day)?.tradeCount).toBeGreaterThan(0);
  });

  it("adds trade counts over the range", () => {
    const sum = index.rows.filter((r) => r.groupType === "all").reduce((n, r) => n + r.tradeCount, 0);
    expect(totalTrades(index)).toBe(sum);
  });

  it("keeps every group with at least 20 trades that day, each with its trade count, and hides the rest", () => {
    for (const type of ["dex", "tier", "size"] as const) {
      const rows = index.rows.filter((r) => r.groupType === type && r.date === day && r.tradeCount >= GROUP_MIN_TRADES);
      const items = groupItems(index, type, day);
      expect(items.map((i) => i.trades).sort()).toEqual(rows.map((r) => r.tradeCount).sort());
      for (const i of items) {
        expect(i.width).toBeGreaterThanOrEqual(0);
        expect(i.width).toBeLessThanOrEqual(100);
        if (i.trades === 0) {
          expect(i.total).toBe("No trades that day");
          expect(i.tail).toBeNull();
          continue;
        }
        expect(i.total).toMatch(/^\d+\.\d bp$/);
        for (const t of [i.tail!.median, i.tail!.p90]) expect(t).not.toMatch(/^[-−]0\.0 bp$/);
      }
    }
  });

  it("orders size bands and tiers in their own order", () => {
    expect(groupItems(index, "size", day).map((i) => i.value)).toEqual(["lt100", "100to1k", "1kto10k", "gte10k"].filter((v) => index.rows.some((r) => r.date === day && r.groupValue === v)));
    expect(groupItems(index, "tier", day).map((i) => i.value)).toEqual(["1", "2", "3"]);
  });

  it("names groups for people", () => {
    expect(groupLabel("tier", "1")).toBe("Tier 1, busiest");
    expect(groupLabel("size", "gte10k")).toBe("$10,000 and over");
    expect(groupLabel("dex", "raydium-clmm")).toBe("Raydium CLMM");
  });

  it("draws no bar when every displayed median total is zero", () => {
    const zero = { ...index, rows: index.rows.map((r) => ({ ...r, medianTotalPct: 0 })) };
    expect(groupItems(zero, "dex", day).every((i) => i.width === 0)).toBe(true);
  });

  it("leads with the median total cost in basis points, one decimal (owner, 11 Dec 2026)", () => {
    const all = allRow(index, day)!;
    expect(fmtBp(all.medianTotalPct)).toBe(`${new Decimal(all.medianTotalPct!).times(100).toFixed(1)} bp`);
    expect(fmtBp(null)).toBeNull();
  });

  it("bars scale to the largest displayed median total; DEXes from the highest down", () => {
    for (const type of ["dex", "tier", "size"] as const) expect(Math.max(...groupItems(index, type, day).map((i) => i.width))).toBe(100);
    const dex = groupItems(index, "dex", day).filter((i) => i.trades > 0).map((i) => parseFloat(i.total));
    expect(dex.every((v, i) => i === 0 || v <= dex[i - 1])).toBe(true);
  });

  it("near-zero unexplained medians read 0.0 bp, never with a minus sign", () => {
    const tiny = [...index.rows, ...index.tokens].map((r) => r.medianUnexplainedPct).filter((p): p is number => p !== null && p < 0 && p > -0.0005);
    expect(tiny.length).toBeGreaterThan(0);
    for (const p of tiny) expect(fmtBp(p)).toBe("0.0 bp");
    const negative = [...index.rows, ...index.tokens].map((r) => r.medianUnexplainedPct).find((p): p is number => p !== null && p <= -0.0005);
    if (negative !== undefined) expect(fmtBp(negative)).toMatch(/^−\d+\.\d bp$/);
  });

  it("shows shares with one decimal, and a share above zero that rounds away as under 0.1%", () => {
    const all = allRow(index, day)!;
    expect(fmtShare(all.highShare)).toBe(`${new Decimal(all.highShare!).times(100).toFixed(1)}%`);
    const small = index.tokens.map((t) => t.shareCOrWorse).find((v): v is number => v !== null && v > 0 && v < 0.0005);
    expect(small).toBeDefined();
    expect(fmtShare(small!)).toBe("under 0.1%");
  });

  it("lists every tracked token, busiest first as the route gives it, each with its trades", () => {
    const items = tokenItems(index, day);
    expect(items).toHaveLength(index.tokens.length);
    expect(items.map((t) => t.mint)).toEqual(index.tokens.map((t) => t.mint));
    expect(items.map((t) => t.trades)).toEqual(index.tokens.map((t) => t.tradeCount));
    for (const [i, t] of items.entries()) {
      expect(t.name.length).toBeGreaterThan(0);
      expect(t.date).toBe(index.tokens[i].date === day ? null : index.tokens[i].date);
    }
  });

  it("counts only the groups with trades that day", () => {
    for (const type of ["dex", "tier", "size"] as const) {
      expect(groupCount(index, type, day)).toBe(index.rows.filter((r) => r.groupType === type && r.date === day && r.tradeCount > 0).length);
    }
  });
});

// Lane A's 10 Dec index rows (all and DEX) from the fixture as saved at 9789afd: that day one DEX group,
// Meteora DAMM v2, had no trades, which the refreshed fixture no longer has.
const zero = IndexResponse.parse((JSON.parse(readFileSync("tests/fixtures/ui/index-zero-trade-group.json", "utf8")) as { body: unknown }).body);

describe("execution index, a group with too few trades that day", () => {
  const day = latestDate(zero)!;
  const empty = zero.rows.filter((r) => r.groupType === "dex" && r.date === day && r.tradeCount === 0);

  it("the saved day has exactly one DEX group with no trades and no figures", () => {
    expect(empty).toHaveLength(1);
    expect(empty[0].medianTotalPct).toBeNull();
  });

  it("hides it, as every group under 20 trades that day (owner, 12 Dec 2026)", () => {
    const items = groupItems(zero, "dex", day);
    expect(items.find((i) => i.value === empty[0].groupValue)).toBeUndefined();
    expect(items.every((i) => i.trades >= GROUP_MIN_TRADES)).toBe(true);
  });

  it("leaves it out of the DEX count in the pools line", () => {
    const all = zero.rows.filter((r) => r.groupType === "dex" && r.date === day);
    expect(groupCount(zero, "dex", day)).toBe(all.length - 1);
  });
});

describe("tracked tokens: liquidity with its snapshot time (owner, 12 Dec 2026)", () => {
  it("shows each token's liquidity and when it was read, as drawn in Index.dc.html", async () => {
    const { createElement } = await import("react");
    const { renderToStaticMarkup } = await import("react-dom/server");
    const { TokenTable } = await import("@/components/TokenTable");
    const { fmtLiquidity } = await import("@/components/pretrade-data");
    const { fmtShortTime } = await import("@/components/format");
    const latest = latestDate(index)!;
    const tokens = tokenItems(index, latest);
    const withLiq = tokens.find((t) => t.liquidityUsd !== null && t.liquidityAt !== null)!;
    expect(withLiq).toBeDefined();
    const html = renderToStaticMarkup(createElement(TokenTable, { tokens, date: latest }));
    expect(html).toContain(">Liquidity<");
    expect(html).toContain(fmtLiquidity(withLiq.liquidityUsd!));
    expect(html).toContain(`at ${fmtShortTime(withLiq.liquidityAt!)}`);
  });
});
