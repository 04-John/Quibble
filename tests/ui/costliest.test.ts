import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { costliestSwaps } from "@/components/costliest";
import { AuditResponse } from "@/types/api";

const audit = AuditResponse.parse(JSON.parse(readFileSync("tests/fixtures/ui/handcheck-audit.json", "utf8")));

describe("costliest swaps (owner, 10 Dec 2026)", () => {
  const list = costliestSwaps(audit);

  it("lists judged swaps that cost more than expected, by unexplained USD, largest first", () => {
    const expected = audit.swaps
      .filter((s) => s.unexplainedUsd !== null && s.unexplainedUsd >= 0.01)
      .map((s) => s.unexplainedUsd as number)
      .sort((a, b) => b - a)
      .slice(0, 3);
    expect(list.map((c) => c.swap.unexplainedUsd)).toEqual(expected);
    expect(list.length).toBeLessThanOrEqual(3);
  });

  it("names each swap by its first leg's pair", () => {
    for (const { swap, pair } of list) {
      const first = audit.legs.filter((l) => l.txHash === swap.txHash).sort((a, b) => a.order - b.order)[0];
      expect(pair.startsWith(`${first.baseSymbol} / ${first.quoteSymbol}`)).toBe(true);
    }
  });

  it("breaks ties by the most recent swap", () => {
    const [a, b] = audit.swaps;
    const tied = { swaps: [{ ...a, unexplainedUsd: 5, timestamp: 100 }, { ...b, unexplainedUsd: 5, timestamp: 200 }], legs: audit.legs };
    expect(costliestSwaps(tied).map((c) => c.swap.timestamp)).toEqual([200, 100]);
  });

  it("leaves out swaps that were not judged, did better, or cost under $0.01 more than expected", () => {
    const [a, b, c] = audit.swaps;
    const none = { swaps: [{ ...a, unexplainedUsd: null }, { ...b, unexplainedUsd: -1 }, { ...c, unexplainedUsd: 0.0099 }], legs: audit.legs };
    expect(costliestSwaps(none)).toEqual([]);
    const cent = { swaps: [{ ...c, unexplainedUsd: 0.01 }], legs: audit.legs };
    expect(costliestSwaps(cent)).toHaveLength(1);
  });
});
