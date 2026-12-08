// src/engine/audit.ts: one leg through SPEC 4.2 to 4.7, and a wallet's summary (SPEC 3
// "What the summary strip shows", counting decided 7 Dec 2026).
//
// Part 1 runs the hand-checked legs that have expected impact values (A1, A2, M1, M2 and
// both legs of R2) through `auditLeg` from the raw files and compares every figure with the
// notebook, to within 0.01 percentage points (SPEC 10.1). Part 2 checks the wallet summary
// on small fixed inputs.
import { describe, expect, it } from "vitest";
import { auditLeg, auditWallet, type LegAudit } from "@/engine/audit";
import { fitPoints } from "@/engine/impact";
import { peerRank } from "@/engine/peers";
import { medianSizeUsd } from "@/engine/reference";
import { storedTradeCosts } from "@/engine/tradecost";
import { D, dec, type DecimalInput } from "@/engine/decimal";
import type { PoolFee } from "@/engine/fee";
import { expectedSwaps, impactLegInputs, TOLERANCE_PP } from "./handcheck-harness";

const within = (actual: D | null, expected: DecimalInput | null) => {
  if (expected === null) return actual === null;
  return actual !== null && actual.minus(dec(expected)).abs().lte(TOLERANCE_PP);
};

const cases = impactLegInputs();
// Each leg is audited once and shared by the tests below (a busy pool's leg takes seconds).
const results = new Map(cases.map((c) => [c.id, auditLeg(c.input)] as const));

describe("auditLeg on the hand-checked impact legs", () => {
  it("covers the six legs the notebook works through Steps 8 to 11", () => {
    expect(cases.map((c) => c.id).sort()).toEqual(["A1", "A2", "M1", "M2", "R2.1", "R2.2"]);
  });

  describe.each(cases.map((c) => [c.id, c] as const))("%s", (_id, c) => {
    const r = results.get(c.id)!;
    const e = c.expected;
    const x = e.impact!;
    it("needs no further data", () => {
      expect(r.kind).toBe("done");
    });
    const leg = r.kind === "done" ? r.leg : (null as unknown as LegAudit);
    it("same reference and total cost", () => {
      if (e.reference) {
        expect(leg.reference.kind).toBe(e.reference.source);
        expect(within("price" in leg.reference ? leg.reference.price : null, e.reference.price)).toBe(true);
      } else expect(leg.reference.kind).toBe("no_recent_price");
      expect(within(leg.totalCostPct, e.total_cost_pct ?? null)).toBe(true);
    });
    it("same fee, impact source, fit size and expected impact", () => {
      expect(within(leg.fee.feePct, e.fee_pct)).toBe(true);
      expect(leg.impact.source).toBe(x.impact_source);
      expect(leg.fitTrades).toBe(x.fit_trades);
      expect(within(leg.impact.impactPct, x.expected_impact_pct)).toBe(true);
    });
    it("same unexplained cost, recent trades, confidence and grade", () => {
      expect(within(leg.unexplainedPct, x.unexplained_pct)).toBe(true);
      if (x.unexplained_usd === null) expect(leg.unexplainedUsd).toBeNull();
      else expect(leg.unexplainedUsd!.minus(dec(x.unexplained_usd)).abs().lte("0.01")).toBe(true);
      expect(leg.recentTrades).toBe(x.recent_trades);
      expect(leg.confidence.level).toBe(x.confidence);
      expect(leg.grade).toBe(x.grade);
    });
  });

  it("R2 as a wallet: one routed swap, graded on summed unexplained USD ÷ input", () => {
    const legs = cases.filter((c) => c.id.startsWith("R2.")).map((c) => results.get(c.id)!).map((r) => (r.kind === "done" ? r.leg : null)!);
    const w = auditWallet({ legs });
    const e = expectedSwaps.find((s) => s.id === "R2")!.swap!;
    expect(w.swaps).toHaveLength(1);
    expect(w.swaps[0].status).toBe("graded");
    expect(within(w.swaps[0].unexplainedPct, e.unexplained_pct!)).toBe(true);
    expect(w.swaps[0].grade).toBe(e.grade);
    expect(w.summary.coverage).toEqual({ highTransactions: 1, transactions: 1 });
  });

  it("one shared costing pass gives the same fit points and peer rank as each module alone", () => {
    for (const id of ["M1", "M2"]) {
      const a = cases.find((c) => c.id === id)!.input;
      const t = a.trade;
      const swap = { block: t.block, timestamp: t.timestamp };
      const feePct = a.fee.feePct!;
      const med = medianSizeUsd({ swap, trades: a.poolTrades });
      const costs = storedTradeCosts({ trades: a.poolTrades, feePct, medianSizeUsd: med, select: () => true });
      const strip = (ps: ReturnType<typeof fitPoints>) => ps.map((p) => [p.id, p.sizeUsd.toString(), p.costPct.toString()]);
      expect(strip(fitPoints({ swap, feePct, trades: a.poolTrades, medianSizeUsd: med, costs }))).toEqual(strip(fitPoints({ swap, feePct, trades: a.poolTrades, medianSizeUsd: med })));
      const leg = results.get(id)!;
      if (leg.kind !== "done" || leg.leg.totalCostPct === null) throw new Error(`${id} has no total cost`);
      const peerSwap = { id: t.id, side: t.side, timestamp: t.timestamp, sizeUsd: t.sizeUsd, costPct: leg.leg.totalCostPct };
      const alone = peerRank({ swap: peerSwap, trades: a.poolTrades, feePct, medianSizeUsd: med });
      const shared = peerRank({ swap: peerSwap, trades: a.poolTrades, feePct, medianSizeUsd: med, costs });
      expect([shared.count, shared.rank?.toString() ?? null, shared.windowMinutes]).toEqual([alone.count, alone.rank?.toString() ?? null, alone.windowMinutes]);
    }
  }, 60_000); // real pool data, costed three times over: under 2 s here, can pass 5 s on a busy machine

  it("returns what it still needs instead of guessing", () => {
    const a1 = cases.find((c) => c.id === "A1")!.input;
    // Without the prior trades the reference falls through to the candles, which are not given.
    const r = auditLeg({ ...a1, poolTrades: [a1.trade], secondCandles: undefined, minuteCandles: undefined });
    expect(r).toEqual({ kind: "need", need: { kind: "need_second_candles" } });
  });

  it("a pool whose fee is unknown is low, with the fee as the reason and no figures", () => {
    const a1 = cases.find((c) => c.id === "A1")!.input;
    const unknown: PoolFee = { feePct: null, feeSource: "unknown", feeIsLowerBound: false, confidenceCap: "low", label: "Not judged: pool fee unknown" };
    const r = auditLeg({ ...a1, fee: unknown });
    expect(r.kind).toBe("done");
    if (r.kind !== "done") return;
    expect(r.leg.confidence.level).toBe("low");
    expect(r.leg.confidence.reasons.map((x) => x.reason)).toContain("fee_unknown");
    expect(r.leg.confidence.reasons.map((x) => x.reason)).not.toContain("no_recent_price");
    expect([r.leg.totalCostPct, r.leg.unexplainedPct, r.leg.unexplainedUsd, r.leg.grade, r.leg.peers.rank]).toEqual([null, null, null, null, null]);
  });
});

// Part 2: the summary strip on fixed inputs. Only the fields the summary reads are set.
const L = (x: { tx: string; order?: number; dex: string; level: "high" | "medium" | "low"; u: string | null; usd: string | null; rank?: string | null }): LegAudit =>
  ({
    tradeId: `${x.tx}_${x.order ?? 0}`,
    txHash: x.tx,
    order: x.order ?? 0,
    dex: x.dex,
    inputMint: `in-${x.tx}-${x.order ?? 0}`,
    outputMint: `out-${x.tx}-${x.order ?? 0}`,
    sizeUsd: new D(100),
    totalCostPct: x.u === null ? null : new D(x.u).plus("0.25"),
    unexplainedPct: x.u === null ? null : new D(x.u),
    unexplainedUsd: x.usd === null ? null : new D(x.usd),
    peers: { count: 10, rank: x.rank === undefined || x.rank === null ? null : new D(x.rank), windowMinutes: 30 },
    confidence: { level: x.level, reasons: [] },
    grade: null,
  }) as unknown as LegAudit;

describe("auditWallet summary (SPEC 3, decided 7 Dec 2026)", () => {
  const legs = [
    L({ tx: "a", dex: "orca", level: "high", u: "0.1", usd: "0.1", rank: "40" }),
    L({ tx: "b", dex: "orca", level: "medium", u: "0.3", usd: "0.3", rank: "60" }),
    L({ tx: "c", dex: "meteora", level: "low", u: null, usd: null }),
    L({ tx: "d", order: 1, dex: "meteora", level: "high", u: "-0.2", usd: "-0.2", rank: "20" }),
    L({ tx: "d", order: 2, dex: "orca", level: "high", u: "0.5", usd: "0.5", rank: null }),
  ];
  const w = auditWallet({ legs });

  it("totals and the median are over judged legs only (medium or high)", () => {
    expect(w.summary.totalUnexplainedUsd!.toFixed()).toBe("0.7");
    expect(w.summary.medianUnexplainedPct!.toFixed()).toBe("0.2");
    expect([w.summary.judgedLegs, w.summary.totalLegs]).toEqual([4, 5]);
  });

  it("peer rank is the median of judged legs' ranks that have a peer group", () => {
    expect(w.summary.peerRank!.toFixed()).toBe("40");
  });

  it("coverage counts transactions whose every leg is high", () => {
    expect(w.summary.coverage).toEqual({ highTransactions: 2, transactions: 4 });
  });

  it("the DEX chart takes the median of judged legs per DEX, in order of first appearance", () => {
    expect(w.dex.map((d) => [d.dex, d.medianUnexplainedPct?.toFixed() ?? null, d.judgedLegs])).toEqual([
      ["orca", "0.3", 3],
      ["meteora", "-0.2", 1],
    ]);
  });

  it("a wallet with no judged leg has no totals, not zeros", () => {
    const none = auditWallet({ legs: [L({ tx: "c", dex: "meteora", level: "low", u: null, usd: null })] });
    expect([none.summary.totalUnexplainedUsd, none.summary.medianUnexplainedPct, none.summary.peerRank]).toEqual([null, null, null]);
    expect(none.dex).toEqual([{ dex: "meteora", medianUnexplainedPct: null, judgedLegs: 0 }]);
  });
});
