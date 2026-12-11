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
import type { EngineTrade } from "@/engine/reference";
import { expectedSwaps, impactLegInputs, TOLERANCE_PP } from "./handcheck-harness";

const within = (actual: D | null, expected: DecimalInput | null) => {
  if (expected === null) return actual === null;
  return actual !== null && actual.minus(dec(expected)).abs().lte(TOLERANCE_PP);
};

const cases = impactLegInputs();
// Each leg is audited once and shared by the tests below (a busy pool's leg takes seconds).
const results = new Map(cases.map((c) => [c.id, auditLeg(c.input)] as const));

describe("auditLeg on the hand-checked impact legs", () => {
  it("covers the eight legs the notebook works through Steps 8 to 11 (P1 and P2, PumpSwap, added 11 Dec 2026)", () => {
    expect(cases.map((c) => c.id).sort()).toEqual(["A1", "A2", "M1", "M2", "P1", "P2", "R2.1", "R2.2"]);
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

  describe("a pool with too few trades in 6 hours: the fit over 24 hours (owner, 9 Dec 2026)", () => {
    // Fee 0.25%. A costed buy: a sell anchor at 99.75 (pool price 100) and, 5 s later, a buy at 100.45 (0.45%).
    // 5 such buys in the last hour and 16 more between 6 and 24 hours back: 5 usable in 6 hours, 21 in 24.
    const T = 1_796_700_000;
    let n = 0;
    const tr = (ts: number, side: "buy" | "sell", quote: string): EngineTrade => {
      n++;
      return { id: `x${n}`, txHash: `tx${n}`, block: ts, timestamp: ts, side, baseAmount: "1", quoteAmount: quote, sizeUsd: "100" };
    };
    const pair = (ts: number) => [tr(ts - 5, "sell", "99.75"), tr(ts, "buy", "100.45")];
    const recent = [3000, 2400, 1800, 1200, 600].flatMap((d) => pair(T - d));
    const older = Array.from({ length: 16 }, (_, i) => pair(T - 30_000 - i * 3000)).flat();
    const swapTrade = tr(T, "buy", "100.6");
    const anchor = tr(T - 4, "sell", "99.75");
    const exact: PoolFee = { feePct: new D("0.25"), feeSource: "pool", feeIsLowerBound: false, confidenceCap: null, label: null };
    const input = (poolTrades: EngineTrade[], tradesFrom: number, tradesTo?: number) => ({
      trade: swapTrade,
      order: 0,
      inputMint: "q",
      outputMint: "b",
      pool: { address: "p", dex: "orca", program: "orca-whirlpool", reserveUsd: null, reserveAt: null },
      fee: exact,
      poolTrades,
      tradesFrom,
      tradesTo,
    });

    it("is medium, from a 24-hour fit, with the reason and a grade", () => {
      const r = auditLeg(input([...older, ...recent, anchor, swapTrade], T - 86_460));
      expect(r.kind).toBe("done");
      if (r.kind !== "done") return;
      expect(r.leg.impact.source).toBe("fit_24h");
      expect(r.leg.fitTrades).toBe(21);
      // every slope is (0.45 − 0.25) ÷ 100 = 0.002, so impact = 0.002 × 100 = 0.2%; total 0.6%; unexplained 0.15%
      expect(r.leg.impact.impactPct!.toFixed()).toBe("0.2");
      expect(r.leg.totalCostPct!.toFixed()).toBe("0.6");
      expect(r.leg.unexplainedPct!.toFixed()).toBe("0.15");
      expect(r.leg.confidence.level).toBe("medium");
      expect(r.leg.confidence.reasons).toEqual([{ level: "medium", reason: "impact_fit_24h" }]);
      expect(r.leg.grade).not.toBeNull();
    });

    it("asks for the earlier trades when it was given only the 6 hours", () => {
      expect(auditLeg(input([...recent, anchor, swapTrade], T - 21_660))).toEqual({ kind: "need", need: { kind: "need_trades_24h", from: T - 86_460 } });
    });

    describe("peers: trades after the swap fetched to T + 30 min first, to T + 2 h only when needed (SPEC 4.5)", () => {
      // Each pair adds a costed buy of the swap's size: a peer. recent has 3 within 30 min before (T − 1800, − 1200, − 600).
      const after = (ds: number[]) => ds.flatMap((d) => pair(T + d));
      const base = [...older, ...recent, anchor, swapTrade];

      it("asks for the trades to T + 2 h when the ±30-minute window has fewer than 10 peers", () => {
        const r = auditLeg(input([...base, ...after([600, 1200])], T - 86_460, T + 1800));
        expect(r).toEqual({ kind: "need", need: { kind: "need_trades_after", to: T + 7200 } });
      });

      it("then ranks over ±2 hours", () => {
        const r = auditLeg(input([...base, ...after([600, 1200, 3000, 4000, 5000, 6000, 7000])], T - 86_460, T + 7200));
        expect(r.kind === "done" && r.leg.peers.windowMinutes).toBe(120);
        // 3 in the 30 minutes before, 2 within 30 minutes after; 2 more before (T − 3000, − 2400) and 5 after
        expect(r.kind === "done" && r.leg.peers.count).toBe(12);
      });

      it("needs nothing more when the ±30-minute window has 10 peers", () => {
        const r = auditLeg(input([...base, ...after([100, 300, 500, 700, 900, 1100, 1300])], T - 86_460, T + 1800));
        expect(r.kind === "done" && r.leg.peers).toMatchObject({ count: 10, windowMinutes: 30 });
      });

      it("treats trades as complete when no end is given", () => {
        const r = auditLeg(input([...base, ...after([600])], T - 86_460));
        expect(r.kind === "done" && r.leg.peers.windowMinutes).toBe(120);
      });
    });

    it("keeps the 6-hour fit, needing nothing earlier, when the window has 20 usable trades", () => {
      const more = Array.from({ length: 15 }, (_, i) => pair(T - 4000 - i * 1000)).flat();
      const r = auditLeg(input([...more, ...recent, anchor, swapTrade], T - 21_660));
      expect(r.kind === "done" && r.leg.impact.source).toBe("fit");
    });
  });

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
const L = (x: { tx: string; order?: number; dex: string; level: "high" | "medium" | "low"; u: string | null; usd: string | null; rank?: string | null; gap?: string }): LegAudit =>
  ({
    tradeId: `${x.tx}_${x.order ?? 0}`,
    txHash: x.tx,
    order: x.order ?? 0,
    dex: x.dex,
    inputMint: `in-${x.tx}-${x.order ?? 0}`,
    outputMint: `out-${x.tx}-${x.order ?? 0}`,
    sizeUsd: new D(100),
    fee: { feePct: new D("0.25") },
    impact: { impactPct: x.u === null ? null : new D("0.05") },
    totalCostPct: x.u === null ? null : new D(x.u).plus("0.25"),
    unexplainedPct: x.u === null ? null : new D(x.u),
    unexplainedUsd: x.usd === null ? null : new D(x.usd),
    peers: { count: 10, rank: x.rank === undefined || x.rank === null ? null : new D(x.rank), windowMinutes: 30 },
    peerVerdict: x.gap === undefined ? null : { gapPct: new D(x.gap), band: "in_line", peers: 12, windowMinutes: 30, basis: "total_cost", feeMayVary: false },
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

  // Owner, 10 Dec 2026 (screen 09's cost bar): fee, impact and unexplained USD over judged legs only.
  it("sums fee USD and impact USD over judged legs only, each leg's percent of its size", () => {
    // Four judged legs of $100: fee 0.25% → $0.25 each, impact 0.05% → $0.05 each; the low leg is left out.
    expect(w.summary.totalFeeUsd!.toFixed()).toBe("1");
    expect(w.summary.totalImpactUsd!.toFixed()).toBe("0.2");
  });

  // SPEC 4.5 "always shown with the number of legs it covers" (owner, 10 Dec 2026: and the comparable trades behind it).
  it("the wallet peer rank carries the legs it covers and the comparable trades behind them", () => {
    expect(w.summary.peerRankLegs).toBe(3);
    expect(w.summary.peerRankTrades).toBe(30);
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

  // SPEC 4.5 peer verdict (owner, 10 Dec 2026): judged share as fully judged + judged against peers, and the median gap.
  it("counts legs judged against peers only (low, with a verdict) apart, and takes the median gap over every leg with one", () => {
    const v = auditWallet({
      legs: [
        L({ tx: "a", dex: "orca", level: "high", u: "0.1", usd: "0.1", gap: "0.2" }),
        L({ tx: "b", dex: "orca", level: "low", u: null, usd: null, gap: "-0.4" }),
        L({ tx: "c", dex: "orca", level: "low", u: null, usd: null, gap: "1.0" }),
        L({ tx: "d", dex: "orca", level: "low", u: null, usd: null }),
      ],
    });
    expect([v.summary.judgedLegs, v.summary.peerJudgedLegs, v.summary.totalLegs]).toEqual([1, 2, 4]);
    expect(v.summary.medianPeerGapPct!.toFixed()).toBe("0.2");
    // Peer-judged legs stay out of every total.
    expect(v.summary.totalUnexplainedUsd!.toFixed()).toBe("0.1");
  });

  it("a wallet with no judged leg has no totals, not zeros", () => {
    const none = auditWallet({ legs: [L({ tx: "c", dex: "meteora", level: "low", u: null, usd: null })] });
    expect([none.summary.totalUnexplainedUsd, none.summary.medianUnexplainedPct, none.summary.peerRank, none.summary.totalFeeUsd, none.summary.totalImpactUsd]).toEqual([null, null, null, null, null]);
    expect([none.summary.peerRankLegs, none.summary.peerRankTrades]).toEqual([0, 0]);
    expect(none.dex).toEqual([{ dex: "meteora", medianUnexplainedPct: null, judgedLegs: 0 }]);
  });
});
