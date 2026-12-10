import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { methodData, workedExample, type HandcheckFile } from "@/components/method-data";

const coverage = JSON.parse(readFileSync("src/data/published/fit-coverage.json", "utf8"));
const tracked = JSON.parse(readFileSync("src/data/tracked-pools.json", "utf8"));
const handcheck = JSON.parse(readFileSync("tests/fixtures/handcheck/expected.json", "utf8")) as HandcheckFile;

describe("method page figures", () => {
  const data = methodData();

  it("takes the judged share by tier from the published fit coverage, unchanged", () => {
    expect(data.coverage.judgedPct).toBe(coverage.adopted.judgedPct);
    expect(data.coverage.trades).toBe(coverage.adopted.trades);
    expect(data.coverage.tiers.map((t) => t.tier)).toEqual([1, 2, 3]);
    for (const t of data.coverage.tiers) {
      expect(t.judgedPct).toBe(coverage.byTier[t.tier].adopted.judgedPct);
      expect(t.trades).toBe(coverage.byTier[t.tier].adopted.trades);
    }
  });

  it("joins the two snapshot bands of tier 3 into one range, and tier 1 has no upper edge", () => {
    expect(data.coverage.tiers[0].volMax).toBeNull();
    expect(data.coverage.tiers[2].volMax).toBe(data.coverage.tiers[1].volMin);
  });

  it("counts the tracked pools from the list itself", () => {
    expect(data.pools.total).toBe(tracked.pools.length);
    expect(data.pools.byDex.reduce((n, [, c]) => n + c, 0)).toBe(tracked.pools.length);
    expect(data.coverage.tiers.reduce((n, t) => n + t.pools, 0)).toBe(tracked.pools.length);
  });

  it("prints a worked example whose two-decimal parts add up", () => {
    const e = data.example;
    expect(Number(e.total) - Number(e.fee) - Number(e.impact)).toBeCloseTo(Number(e.unexplained), 10);
  });

  it("refuses a hand-checked leg whose rounded parts would not add up as printed", () => {
    expect(() => workedExample(handcheck, "A1")).toThrow(/two decimals/);
  });
});
