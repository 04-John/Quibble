// SPEC 4.7 "Routed swaps" (decided 4 Dec and 7 Dec 2026): legs grouped by
// transaction; the swap's input is the legs whose input token no other leg of
// the transaction produces (in a cycle, the first leg); percentages are summed leg USD ÷ input USD; the
// swap is graded on its unexplained cost only when every leg is medium or high.
import { describe, expect, it } from "vitest";
import { D } from "@/engine/decimal";
import { groupSwaps, swapSummary, type SwapLeg } from "@/engine/swaps";

const leg = (x: Partial<SwapLeg> & Pick<SwapLeg, "inputMint" | "outputMint" | "sizeUsd">): SwapLeg => ({
  txHash: "tx",
  order: 0,
  totalCostPct: new D("0.2"),
  unexplainedUsd: new D("0"),
  confidence: "high",
  ...x,
});

describe("swap input (decided 4 Dec)", () => {
  it("a two-hop route counts only its first hop", () => {
    // USDC → SOL ($1000), SOL → ZEC ($998)
    const s = swapSummary({ legs: [leg({ inputMint: "USDC", outputMint: "SOL", sizeUsd: "1000" }), leg({ inputMint: "SOL", outputMint: "ZEC", sizeUsd: "998" })] });
    expect(s.inputUsd?.toFixed()).toBe("1000");
  });

  it("legs of a split route add up", () => {
    const s = swapSummary({ legs: [leg({ inputMint: "USDC", outputMint: "SOL", sizeUsd: "600" }), leg({ inputMint: "USDC", outputMint: "SOL", sizeUsd: "400" })] });
    expect(s.inputUsd?.toFixed()).toBe("1000");
  });

  it("a split after a hop: only the first hop is input", () => {
    // CASH → USDC, then USDC → SOL in two pools (hand-checked R3's shape)
    const s = swapSummary({
      legs: [leg({ inputMint: "CASH", outputMint: "USDC", sizeUsd: "57" }), leg({ inputMint: "USDC", outputMint: "SOL", sizeUsd: "30" }), leg({ inputMint: "USDC", outputMint: "SOL", sizeUsd: "27" })],
    });
    expect(s.inputUsd?.toFixed()).toBe("57");
  });

  it("a cycle: the first leg in transaction order is the input (decided 7 Dec)", () => {
    // SOL → USDC (order 3, $101) then USDC → SOL (order 7, $100), listed out of order
    const s = swapSummary({
      legs: [
        leg({ order: 7, inputMint: "USDC", outputMint: "SOL", sizeUsd: "100", unexplainedUsd: new D("0.2") }),
        leg({ order: 3, inputMint: "SOL", outputMint: "USDC", sizeUsd: "101", unexplainedUsd: new D("0.3") }),
      ],
    });
    expect(s.inputUsd?.toFixed()).toBe("101");
    expect(s.status).toBe("graded");
    expect(s.unexplainedPct?.eq(new D("0.5").div(101).mul(100))).toBe(true);
    expect(s.grade).toBe("B");
  });
});

describe("swap percentages and grade", () => {
  // two hops: $1000 at 0.2% total ($2), $998 at 0.1% total ($0.998); unexplained $0.5 and $0.3
  const legs = [
    leg({ inputMint: "USDC", outputMint: "SOL", sizeUsd: "1000", totalCostPct: new D("0.2"), unexplainedUsd: new D("0.5") }),
    leg({ inputMint: "SOL", outputMint: "ZEC", sizeUsd: "998", totalCostPct: new D("0.1"), unexplainedUsd: new D("0.3"), confidence: "medium" }),
  ];

  it("total cost: Σ (leg total % × leg USD) ÷ input USD", () => {
    const s = swapSummary({ legs });
    expect(s.totalCostUsd?.toFixed()).toBe("2.998");
    expect(s.totalCostPct?.toFixed()).toBe("0.2998");
  });

  it("graded on Σ unexplained USD ÷ input USD (decided 7 Dec)", () => {
    const s = swapSummary({ legs });
    expect(s.unexplainedUsd?.toFixed()).toBe("0.8");
    expect(s.unexplainedPct?.toFixed()).toBe("0.08");
    expect(s.grade).toBe("A");
    expect(s.status).toBe("graded");
  });

  it("any low leg: 'Partly judged', no swap figures or grade", () => {
    const s = swapSummary({ legs: [legs[0], { ...legs[1], confidence: "low", totalCostPct: null, unexplainedUsd: null }] });
    expect(s).toMatchObject({ status: "partly_judged", totalCostPct: null, unexplainedPct: null, grade: null });
    expect(s.inputUsd?.toFixed()).toBe("1000");
  });
});

describe("grouping by transaction", () => {
  it("groups legs by tx hash, in order of first appearance", () => {
    const g = groupSwaps({
      legs: [
        leg({ txHash: "b", inputMint: "USDC", outputMint: "SOL", sizeUsd: "10" }),
        leg({ txHash: "a", inputMint: "USDC", outputMint: "SOL", sizeUsd: "20" }),
        leg({ txHash: "b", inputMint: "SOL", outputMint: "ZEC", sizeUsd: "10" }),
      ],
    });
    expect(g.map((s) => [s.txHash, s.legs, s.inputUsd?.toFixed()])).toEqual([
      ["b", 2, "10"],
      ["a", 1, "20"],
    ]);
  });
});
