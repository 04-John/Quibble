import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { ageText, fmtPrice, legsOf, partUsd, swapNav } from "@/components/swap-evidence";
import { AuditResponse } from "@/types/api";

const audit = AuditResponse.parse((JSON.parse(readFileSync("tests/fixtures/api/audit-saved-routed.json", "utf8")) as { body: { audit: unknown } }).body.audit);

describe("swap evidence (06)", () => {
  it("turns a part's percent into dollars of the leg's size with decimal maths", () => {
    expect(partUsd(1240, 0.25)).toBe(3.1);
    expect(partUsd(0.1, 0.3)).toBe(0.0003);
    expect(partUsd(100, null)).toBeNull();
  });

  it("states a reference's age", () => {
    expect(ageText(4)).toBe("4 s earlier");
    expect(ageText(124)).toBe("2 min 4 s earlier");
    expect(ageText(120)).toBe("2 min earlier");
  });

  it("shows prices to five significant figures", () => {
    expect(fmtPrice(0.00412049)).toBe("0.0041205");
    expect(fmtPrice(151.2345)).toBe("151.23");
    expect(fmtPrice(12345.67)).toBe("12,346");
  });

  it("steps through the swaps newest first", () => {
    const sorted = [...audit.swaps].sort((a, b) => b.timestamp - a.timestamp);
    const first = swapNav(audit, sorted[0].txHash);
    expect(first).toMatchObject({ index: 0, count: sorted.length, previous: null, next: sorted[1] ?? null });
    const last = swapNav(audit, sorted[sorted.length - 1].txHash);
    expect(last.next).toBeNull();
    expect(swapNav(audit, "missing").index).toBe(-1);
  });

  it("finds every leg of a routed transaction in order", () => {
    const routed = audit.swaps.find((s) => s.legCount > 1)!;
    const legs = legsOf(audit, routed);
    expect(legs).toHaveLength(routed.legCount);
    for (let i = 1; i < legs.length; i++) expect(legs[i].order).toBeGreaterThan(legs[i - 1].order);
  });
});
