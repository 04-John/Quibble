// SPEC 4.7 grades on the unexplained remainder: A ≤ 0.10 < B ≤ 0.50 < C ≤ 1.00 < D ≤ 2.50 < F.
import { describe, expect, it } from "vitest";
import { GRADE_BANDS, legGrade } from "@/engine/grade";

const g = (u: string | null, confidence: "high" | "medium" | "low" = "high") => legGrade({ unexplainedPct: u, confidence });

describe("leg grade (SPEC 4.7)", () => {
  it("uses the provisional cut-offs", () => {
    expect(GRADE_BANDS.map((b) => [b.grade, b.upTo?.toFixed() ?? null])).toEqual([
      ["A", "0.1"],
      ["B", "0.5"],
      ["C", "1"],
      ["D", "2.5"],
      ["F", null],
    ]);
  });

  it("each band's upper edge belongs to it; just above goes to the next", () => {
    expect(g("0.10")).toBe("A");
    expect(g("0.1000001")).toBe("B");
    expect(g("0.50")).toBe("B");
    expect(g("0.5000001")).toBe("C");
    expect(g("1.00")).toBe("C");
    expect(g("1.0000001")).toBe("D");
    expect(g("2.50")).toBe("D");
    expect(g("2.5000001")).toBe("F");
    expect(g("40")).toBe("F");
  });

  it("a negative or zero unexplained cost is an A", () => {
    expect(g("-3")).toBe("A");
    expect(g("0")).toBe("A");
  });

  it("medium legs are graded; low legs and legs without an unexplained cost are not", () => {
    expect(g("0.3", "medium")).toBe("B");
    expect(g("0.3", "low")).toBeNull();
    expect(g(null)).toBeNull();
  });
});
