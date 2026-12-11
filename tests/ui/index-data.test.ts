import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { allRow, groupItems, groupLabel, latestDate, totalTrades } from "@/components/index-data";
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

  it("keeps every group's rows for the day, each with its trade count", () => {
    for (const type of ["dex", "tier", "size"] as const) {
      const rows = index.rows.filter((r) => r.groupType === type && r.date === day);
      const items = groupItems(index, type, day);
      expect(items.map((i) => i.trades).sort()).toEqual(rows.map((r) => r.tradeCount).sort());
      for (const i of items) {
        expect(i.width).toBeGreaterThanOrEqual(0);
        expect(i.width).toBeLessThanOrEqual(100);
        expect(i.text).not.toMatch(/-0\.00%|−0\.00%/);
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

  it("draws no bar when every displayed median is zero", () => {
    const zero = { ...index, rows: index.rows.map((r) => ({ ...r, medianUnexplainedPct: 0 })) };
    expect(groupItems(zero, "dex", day).every((i) => i.width === 0)).toBe(true);
  });
});
