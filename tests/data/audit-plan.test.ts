import Decimal from "decimal.js";
import { describe, expect, it } from "vitest";
import { capLegs, joinTrades, legWindowTrades, mergeRanges, missingRanges, rangeFor, slicesAfterFirstPage, toAuditedLeg, toAuditResponse, tradeKey, walletLeg, subtractRanges, intersectRanges, coveredAfterPartial, tradeSources, peerTable, tradesToAfterLoad } from "@/data/audit-plan";
import { concurrency, eachLimited } from "@/lib/concurrency";
import type { WalletTrade } from "@/data/coingecko";
import { auditLeg, auditWallet, type LegAudit } from "@/engine/audit";
import { D } from "@/engine/decimal";
import type { EngineTrade } from "@/engine/reference";
import { AuditedLeg, AuditResponse } from "@/types/api";
import { impactLegInputs } from "../engine/handcheck-harness";

const T = 1_796_700_000;

describe("the 100-leg cap (SPEC 8, owner 9 Dec): whole transactions, newest first", () => {
  const tx = (h: string, ts: number, n: number) => Array.from({ length: n }, () => ({ txHash: h, timestamp: ts }));
  it("keeps every leg under the cap; not capped, so paging goes on to the end", () => {
    expect(capLegs([...tx("a", 1, 2), ...tx("b", 2, 1)], 3)).toEqual({ legs: [...tx("b", 2, 1), ...tx("a", 1, 2)], capped: false, settled: false });
  });
  it("stops before a transaction that would pass the cap, never splitting one", () => {
    const r = capLegs([...tx("new", 3, 2), ...tx("mid", 2, 2), ...tx("old", 1, 1)], 3);
    expect(r.legs.map((l) => l.txHash)).toEqual(["new", "new"]);
    expect([r.capped, r.settled]).toEqual([true, true]);
  });
  it("is not settled while the left-out transaction is as new as the oldest kept leg: its other legs may be on the next page", () => {
    const r = capLegs([...tx("new", 3, 2), ...tx("same-second", 3, 2)], 3);
    expect([r.capped, r.settled]).toEqual([true, false]);
  });
});

describe("pool trade ranges", () => {
  it("a swap needs T − 6 h − 60 s to T + 30 min first, never past now", () => {
    expect(rangeFor(T, T + 10_000)).toEqual({ from: T - 21_660, to: T + 1800 });
    expect(rangeFor(T, T + 100)).toEqual({ from: T - 21_660, to: T + 100 });
    // SPEC 4.4 fetching rule (owner, 10 Dec 2026): a fee-unknown pool's fit is never used, so no
    // 6-hour window; the hour before (the 60-minute trade count, SPEC 4.6) to 30 minutes after.
    expect(rangeFor(T, T + 10_000, false)).toEqual({ from: T - 3600, to: T + 1800 });
    expect(rangeFor(T, T + 10_000, true)).toEqual({ from: T - 21_660, to: T + 1800 });
  });
  it("joins overlapping and touching ranges", () => {
    expect(mergeRanges([{ from: 10, to: 20 }, { from: 0, to: 5 }, { from: 21, to: 30 }, { from: 6, to: 8 }])).toEqual([{ from: 0, to: 8 }, { from: 10, to: 30 }]);
  });
  it("finds the parts not held", () => {
    expect(missingRanges({ from: 0, to: 100 }, null)).toEqual([{ from: 0, to: 100 }]);
    expect(missingRanges({ from: 0, to: 100 }, { from: 20, to: 80 })).toEqual([{ from: 0, to: 19 }, { from: 81, to: 100 }]);
    expect(missingRanges({ from: 0, to: 100 }, { from: 0, to: 100 })).toEqual([]);
    expect(missingRanges({ from: 0, to: 100 }, { from: 200, to: 300 })).toEqual([{ from: 0, to: 100 }]);
  });
});

describe("slices after a range's first page", () => {
  it("one slice (follow the cursor) when the rest needs at most 12 pages", () => {
    // first page covered [900, 1000] (101 s); the rest [0, 900] is about 9 pages
    expect(slicesAfterFirstPage({ from: 0, to: 1000 }, 900)).toEqual([{ from: 0, to: 900 }]);
  });
  it("a busy rest is split into slices of about 12 pages, covering it once, the oldest second again", () => {
    // first page covered [9900, 10000]; the rest [0, 9900] is about 99 pages: 9 slices
    const s = slicesAfterFirstPage({ from: 0, to: 10_000 }, 9900);
    expect(s).toHaveLength(9);
    expect(s[0].from).toBe(0);
    expect(s[s.length - 1].to).toBe(9900);
    for (let k = 1; k < s.length; k++) expect(s[k].from).toBe(s[k - 1].to + 1);
  });
  it("never more than the cap, and never slices shorter than a second", () => {
    expect(slicesAfterFirstPage({ from: 0, to: 100_000 }, 99_999)).toHaveLength(16);
    expect(slicesAfterFirstPage({ from: 5, to: 5 }, 5)).toEqual([{ from: 5, to: 5 }]);
  });
});

describe("concurrency limit", () => {
  it("never runs more than n at once, and runs them all", async () => {
    const run = concurrency(3);
    let active = 0;
    let peak = 0;
    const done: number[] = [];
    await Promise.all(
      Array.from({ length: 10 }, (_, i) =>
        run(async () => {
          active++;
          peak = Math.max(peak, active);
          await new Promise((r) => setTimeout(r, 2));
          active--;
          done.push(i);
        }),
      ),
    );
    expect(peak).toBe(3);
    expect(done.sort((a, b) => a - b)).toEqual([0, 1, 2, 3, 4, 5, 6, 7, 8, 9]);
  });
  it("eachLimited waits for every item", async () => {
    const seen: number[] = [];
    await eachLimited([1, 2, 3, 4], 2, async (x) => void seen.push(x));
    expect(seen.sort()).toEqual([1, 2, 3, 4]);
  });
});

const pool = { id: 1, baseMint: "BASE", quoteMint: "QUOTE" };
const wt = (over: Partial<WalletTrade> = {}): WalletTrade => ({
  id: `solana_100_tx1_3_${T}`,
  legIndex: 3,
  blockNumber: 100,
  timestamp: T,
  txHash: "tx1",
  sender: "me",
  kind: "buy",
  fromToken: "QUOTE",
  toToken: "BASE",
  fromAmount: new Decimal("250"),
  toAmount: new Decimal("2"),
  priceFromUsd: null,
  priceToUsd: null,
  volumeUsd: new Decimal("250"),
  isAnomalous: false,
  poolAddress: "P",
  dex: "orca",
  ...over,
});

describe("the wallet's leg in the pool's terms (SPEC 4.1)", () => {
  it("a buy gives quote for base, keeping the API id and leg order", () => {
    const l = walletLeg(wt(), pool)!;
    expect(l.trade.id).toBe(`solana_100_tx1_3_${T}`);
    expect([l.trade.side, String(l.trade.baseAmount), String(l.trade.quoteAmount), l.order, l.inputMint, l.outputMint]).toEqual(["buy", "2", "250", 3, "QUOTE", "BASE"]);
  });
  it("a sell gives base for quote", () => {
    const l = walletLeg(wt({ kind: "sell", fromToken: "BASE", toToken: "QUOTE", fromAmount: new Decimal("2"), toAmount: new Decimal("249") }), pool)!;
    expect([l.trade.side, String(l.trade.baseAmount), String(l.trade.quoteAmount)]).toEqual(["sell", "2", "249"]);
  });
  it("none for tokens that do not match the pool, or an anomalous row", () => {
    expect(walletLeg(wt({ toToken: "OTHER" }), pool)).toBeNull();
    expect(walletLeg(wt({ isAnomalous: true }), pool)).toBeNull();
  });
});

describe("joining stored, fetched and wallet trades", () => {
  const tr = (id: string, txHash: string, base: string, ts: number): EngineTrade => ({ id, txHash, block: ts, timestamp: ts, side: "buy", baseAmount: new D(base), quoteAmount: new D("1"), sizeUsd: new D("1") });
  it("keeps each trade once, amounts compared as numbers", () => {
    expect(tradeKey(tr("a", "h", "1.50", T))).toBe(tradeKey(tr("b", "h", "1.5", T)));
    const j = joinTrades([[tr("s1", "h1", "1", T - 2)], [tr("f1", "h1", "1.0", T - 2), tr("f2", "h2", "1", T - 1)]], []);
    expect(j.map((x) => x.id)).toEqual(["s1", "f2"]);
  });
  it("puts the wallet's leg in the place of its stored copy", () => {
    const j = joinTrades([[tr("stored", "mine", "2", T), tr("other", "h", "1", T - 1)]], [tr("api-id", "mine", "2.000", T)]);
    expect(j.map((x) => x.id)).toEqual(["other", "api-id"]);
  });
});

describe("the contract shape (SPEC 7.5), from real hand-checked legs", () => {
  const legs: LegAudit[] = impactLegInputs().map(({ input }) => {
    const r = auditLeg(input);
    if (r.kind !== "done") throw new Error("hand-checked leg needs data");
    return r.leg;
  });
  const meta = { name: "X / Y", baseMint: "BASE", quoteMint: "QUOTE" };
  const audited = legs.map((l) => toAuditedLeg(l, meta, new Map([["BASE", "X"]])));

  it("every leg passes the contract, figures unchanged", () => {
    for (const [i, a] of audited.entries()) {
      expect(AuditedLeg.safeParse(a).success).toBe(true);
      expect(a.totalCostPct).toBe(legs[i].totalCostPct?.toNumber() ?? null);
      expect(a.unexplainedUsd).toBe(legs[i].unexplainedUsd?.toNumber() ?? null);
      expect(a.impactSource).toBe(legs[i].impact.source);
      expect([a.baseSymbol, a.quoteSymbol]).toEqual(["X", null]);
    }
  }, 60_000);

  it("the whole response passes the contract, with each swap at its first leg's time", () => {
    const r = toAuditResponse({ wallet: "W", window: { from: T - 1, to: T }, createdAt: T, audit: auditWallet({ legs }), legs: audited, legsFailed: 1, moreSwaps: true });
    expect(AuditResponse.safeParse(r).success).toBe(true);
    expect(r.swaps.every((s) => s.timestamp === audited.find((l) => l.txHash === s.txHash)!.timestamp)).toBe(true);
    expect(r.notices).toEqual({ legsFailed: 1, legCap: 100, moreSwaps: true, savedOnly: false });
  }, 60_000);
});

describe("each leg gets only the trades its engine pass can look at", () => {
  const T = 1_796_700_000;
  const at = (d: number) => ({ timestamp: T + d });
  const trades = [at(-86_461), at(-86_460), at(-3600), at(0), at(7200), at(7201)];

  it("keeps T − 24 h − 60 s to T + 2 h, both ends included", () => {
    expect(legWindowTrades(trades, T).map((x) => x.timestamp - T)).toEqual([-86_460, -3600, 0, 7200]);
  });

  it("matches a plain filter on a long sorted list", () => {
    const many = Array.from({ length: 5000 }, (_, i) => at(-200_000 + i * 60));
    const plain = many.filter((x) => x.timestamp >= T - 86_460 && x.timestamp <= T + 7200);
    expect(legWindowTrades(many, T)).toEqual(plain);
  });

  it("is empty when nothing falls in the window", () => {
    expect(legWindowTrades([at(-100_000), at(10_000)], T)).toEqual([]);
  });
});

// Fetching fix (owner, 10 Dec 2026): held ranges are subtracted, partial fetches claim only what
// they fully hold, and each leg names where its trades came from.
describe("range bookkeeping for continuation and reuse", () => {
  it("subtracts several held ranges from a need, and intersects with them", () => {
    const need = { from: 100, to: 200 };
    const have = [{ from: 120, to: 130 }, { from: 90, to: 105 }, { from: 150, to: 300 }];
    expect(subtractRanges(need, have)).toEqual([{ from: 106, to: 119 }, { from: 131, to: 149 }]);
    expect(intersectRanges(need, have)).toEqual([{ from: 100, to: 105 }, { from: 120, to: 130 }, { from: 150, to: 200 }]);
    expect(subtractRanges(need, [])).toEqual([need]);
    expect(intersectRanges(need, [{ from: 0, to: 50 }])).toEqual([]);
  });

  it("a fetch stopped after pages reaching back to second t holds (t, to] only: trades at t may be on the next page", () => {
    expect(coveredAfterPartial({ from: 100, to: 200 }, 150)).toEqual({ from: 151, to: 200 });
    expect(coveredAfterPartial({ from: 100, to: 200 }, 200)).toBeNull();
  });

  it("names a leg's sources in a fixed order, from the segments its window touches", () => {
    const segments = [
      { range: { from: 0, to: 99 }, source: "fetched" as const },
      { range: { from: 100, to: 199 }, source: "collector" as const },
      { range: { from: 200, to: 299 }, source: "earlier_audit" as const },
    ];
    expect(tradeSources({ from: 150, to: 250 }, segments)).toEqual(["collector", "earlier_audit"]);
    expect(tradeSources({ from: 50, to: 120 }, segments)).toEqual(["collector", "fetched"]);
    expect(tradeSources({ from: 400, to: 500 }, segments)).toEqual([]);
  });
});

// Screen 06's peer table (owner, 11 Dec 2026): the peers a verdict used, each with its gap and position.
describe("peerTable", () => {
  const T = 1000;
  const trade = (id: string, sender?: string) => ({ id, txHash: id, block: T, timestamp: T + Number(id.slice(1)), side: "buy" as const, baseAmount: "1", quoteAmount: "1", sizeUsd: "25", sender });
  const trades = new Map(["p1", "p2", "p3"].map((id) => [id, trade(id, id === "p2" ? "7xKXtg2CW87d97TXJSDpbD5jBkheTqA83TZRuJosgAsU" : undefined)]));
  const verdict = {
    gapPct: new D("0.5"),
    band: "costlier" as const,
    peers: 3,
    windowMinutes: 30 as const,
    basis: "total_cost" as const,
    feeMayVary: false,
    members: [
      { id: "p1", ratio: new D("1.003") },
      { id: "p2", ratio: new D("1.001") },
      { id: "p3", ratio: new D("1.002") },
    ],
  };

  it("orders peers cheapest first, with each one's gap to the median, total cost, size and shortened trader", () => {
    const t = peerTable({ verdict, side: "buy", trades })!;
    expect(t.peers.map((p) => [p.position, p.trader, p.totalCostPct, p.gapPct])).toEqual([
      [1, "7xKX…gAsU", Number(new D("0.1").toFixed()), Number(new D("1.001").div("1.002").minus(1).mul(100).toFixed())],
      [2, null, 0.2, 0],
      [3, null, 0.3, Number(new D("1.003").div("1.002").minus(1).mul(100).toFixed())],
    ]);
    expect(t.peers[0]).toMatchObject({ timestamp: T + 2, sizeUsd: 25 });
  });

  it("places the swap among them: one more than the peers cheaper than it", () => {
    expect(peerTable({ verdict, side: "buy", trades })).toMatchObject({ swapGapPct: 0.5, swapPosition: 4, windowMinutes: 30, basis: "total_cost" });
  });

  it("gives no total cost when the fee is unknown, and none for a sell's costs on a buy's formula", () => {
    const t = peerTable({ verdict: { ...verdict, basis: "fill_ratio" }, side: "sell", trades })!;
    expect(t.peers.every((p) => p.totalCostPct === null)).toBe(true);
    // A sell's cheapest peer is the highest ratio.
    expect(t.peers[0].gapPct).toBeLessThan(0);
    expect(t.peers[0].timestamp).toBe(T + 1);
  });
});

describe("tradesToAfterLoad (owner, 12 Dec 2026: the failed leg of 812AJc…)", () => {
  // The real case: swap at 1797079138, peer window to 1797086333 (as the engine asked), audit created at
  // 1797084788, so its data time (60 s margin) is 1797084728.
  const T = 1797079138;
  const wantedTo = T + 7195;
  const dataEnd = 1797084788 - 60;

  it("is complete once the trades reach the audit's data time, when the window ends after it", () => {
    expect(tradesToAfterLoad({ loadedTo: dataEnd, wantedTo, dataEnd })).toBeUndefined();
  });

  it("is complete once the trades reach the window's end, when that comes first", () => {
    expect(tradesToAfterLoad({ loadedTo: wantedTo, wantedTo, dataEnd: wantedTo + 3600 })).toBeUndefined();
  });

  it("is the end of what is loaded while trades that exist are still missing", () => {
    expect(tradesToAfterLoad({ loadedTo: T + 600, wantedTo, dataEnd })).toBe(T + 600);
    expect(tradesToAfterLoad({ loadedTo: T + 600, wantedTo: T + 1800, dataEnd })).toBe(T + 600);
  });
});
