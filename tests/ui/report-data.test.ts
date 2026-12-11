import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { avatarFor, dexBars, DOWN_PX, feeIsLowerBound, filterLegs, swapColumns, UP_PX } from "@/components/report-data";
import { AuditResponse } from "@/types/api";

const audit = AuditResponse.parse((JSON.parse(readFileSync("tests/fixtures/api/audit-saved-judged.json", "utf8")) as { body: { audit: unknown } }).body.audit);

describe("wallet report data (05), on lane A's saved 100-leg audit", () => {
  it("lists every leg newest first under All", () => {
    const all = filterLegs(audit.legs, "all");
    expect(all).toHaveLength(audit.legs.length);
    for (let i = 1; i < all.length; i++) expect(all[i - 1].timestamp).toBeGreaterThanOrEqual(all[i].timestamp);
  });

  it("puts the highest unexplained cost first and every unjudged leg last under Worst first", () => {
    const worst = filterLegs(audit.legs, "worst");
    const judged = worst.filter((l) => l.unexplainedPct !== null);
    expect(worst.slice(0, judged.length)).toEqual(judged);
    for (let i = 1; i < judged.length; i++) expect(judged[i - 1].unexplainedPct!).toBeGreaterThanOrEqual(judged[i].unexplainedPct!);
  });

  it("keeps only high-confidence legs under High confidence", () => {
    const high = filterLegs(audit.legs, "high");
    expect(high.every((l) => l.confidence === "high")).toBe(true);
    expect(high).toHaveLength(audit.legs.filter((l) => l.confidence === "high").length);
  });

  it("charts each judged leg once, oldest first, on one scale that fits both halves", () => {
    const cols = swapColumns(audit.legs);
    expect(cols).toHaveLength(audit.legs.filter((l) => l.unexplainedPct !== null).length);
    expect(Math.max(...cols.map((c) => c.up))).toBeLessThanOrEqual(UP_PX + 1e-9);
    expect(Math.max(...cols.map((c) => c.down))).toBeLessThanOrEqual(DOWN_PX + 1e-9);
    expect(Math.max(...cols.map((c) => c.up / UP_PX), ...cols.map((c) => c.down / DOWN_PX))).toBeCloseTo(1, 9);
    for (const c of cols) expect(c.up > 0 && c.down > 0).toBe(false);
    // Heights keep the legs' ratios across zero.
    const [a, b] = cols.filter((c) => c.up > 0);
    if (a && b) expect(a.up / b.up).toBeCloseTo(a.leg.unexplainedPct! / b.leg.unexplainedPct!, 9);
  });

  it("sizes DEX bars against the largest median and gives a DEX with no judged leg no bar", () => {
    const bars = dexBars(audit.dex);
    expect(bars).toHaveLength(audit.dex.length);
    const widths = bars.map((b) => b.width).filter((w): w is number => w !== null);
    if (widths.length) expect(Math.max(...widths)).toBeCloseTo(100, 9);
    for (const b of bars) if (b.row.medianUnexplainedPct === null) expect(b.width).toBeNull();
  });

  it("marks the wallet fee as a lower bound when a judged leg's fee is one", () => {
    expect(feeIsLowerBound(audit.legs)).toBe(audit.legs.some((l) => l.confidence !== "low" && l.feeIsLowerBound));
    expect(feeIsLowerBound(audit.legs.map((l) => ({ ...l, feeIsLowerBound: false })))).toBe(false);
  });

  it("gives each symbol a three-letter code and a fixed tone", () => {
    expect(avatarFor("GOOGLx", ["SOL", "GOOGLx"])).toEqual({ code: "GOO", tone: "green" });
    expect(avatarFor(null, [])).toEqual({ code: "?", tone: "yellow" });
  });
});
