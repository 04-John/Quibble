import { describe, expect, it } from "vitest";
import { withWalletGrade } from "@/data/audit-plan";
import { walletGrade } from "@/engine/swaps";
import { AuditResponse } from "@/types/api";
import good from "../fixtures/ui/sample-good.json";
import average from "../fixtures/ui/sample-average.json";
import poor from "../fixtures/ui/sample-poor.json";

// SPEC 4.7 "Wallet grade" (owner, 12 Dec 2026): the bands on Σ unexplained USD ÷ Σ input USD over graded swaps.
const g = (status: "graded" | "partly_judged" | "no_input", inputUsd: string | null, unexplainedUsd: string | null) => ({ status, inputUsd, unexplainedUsd });

describe("walletGrade", () => {
  it("sums USD over graded swaps, then divides: (3 + 1) ÷ (1,000 + 600) = 0.25%, a B", () => {
    const r = walletGrade({ swaps: [g("graded", "1000", "3"), g("graded", "600", "1")] });
    expect(r.pct!.toString()).toBe("0.25");
    expect(r.grade).toBe("B");
    expect(r.swaps).toBe(2);
  });

  it("is not the average of the swaps' percentages", () => {
    // 0.30% on $1,000 and 2.00% on $50: averaged 1.15% (D); summed (3 + 1) ÷ 1,050 = 0.381% (B).
    const r = walletGrade({ swaps: [g("graded", "1000", "3"), g("graded", "50", "1")] });
    expect(r.pct!.toFixed(4)).toBe("0.3810");
    expect(r.grade).toBe("B");
  });

  it("leaves out partly judged swaps and swaps with no input value", () => {
    const r = walletGrade({ swaps: [g("graded", "200", "0.1"), g("partly_judged", "5000", null), g("no_input", null, null)] });
    expect(r.pct!.toString()).toBe("0.05");
    expect(r.grade).toBe("A");
    expect(r.swaps).toBe(1);
  });

  it("uses the band edges as written: 0.10 is an A, 0.50 a B, 1.00 a C, 2.50 a D, above an F; negative is an A", () => {
    const at = (u: string) => walletGrade({ swaps: [g("graded", "100", u)] }).grade;
    expect([at("-5"), at("0.10"), at("0.1001"), at("0.50"), at("1.00"), at("2.50"), at("2.5001")]).toEqual(["A", "A", "B", "B", "C", "D", "F"]);
  });

  it("is null when no swap is graded", () => {
    expect(walletGrade({ swaps: [] })).toEqual({ grade: null, pct: null, swaps: 0 });
    expect(walletGrade({ swaps: [g("partly_judged", "100", null)] })).toEqual({ grade: null, pct: null, swaps: 0 });
  });
});

describe("withWalletGrade on the saved sample audits", () => {
  for (const [name, file] of [["good", good], ["average", average], ["poor", poor]] as const) {
    it(`${name}: matches a direct sum over its graded swaps`, () => {
      const a = withWalletGrade(AuditResponse.parse((file as { body: unknown }).body));
      const graded = a.swaps.filter((s) => s.status === "graded");
      const pct = (100 * graded.reduce((n, s) => n + s.unexplainedUsd!, 0)) / graded.reduce((n, s) => n + s.inputUsd!, 0);
      expect(a.summary.walletGradeSwaps).toBe(graded.length);
      expect(a.summary.walletGradePct).toBeCloseTo(pct, 9);
      expect(a.summary.walletGrade).toMatch(/^[ABCDF]$/);
    });
  }
});
