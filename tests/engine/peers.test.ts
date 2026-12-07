// SPEC 4.5 peer benchmark, with the owner's decisions of 7 Dec 2026: peers are
// costed as for the impact fit (stored-trade references only, the audited
// swap's median for the oversize rule); the 10-peer minimum counts costed
// peers; rank = 100 × peers strictly cheaper ÷ costed peers; bounds inclusive.
import { describe, expect, it } from "vitest";
import { D } from "@/engine/decimal";
import { MIN_PEERS, peerRank, walletPeerRank } from "@/engine/peers";
import type { EngineTrade } from "@/engine/reference";

const T = 3_000_000;
let n = 0;
const trade = (ts: number, side: "buy" | "sell", quote: string, size: string, id?: string): EngineTrade => {
  n++;
  return { id: id ?? `p${n}`, txHash: `tx${n}`, block: ts, timestamp: ts, side, baseAmount: "1", quoteAmount: quote, sizeUsd: size };
};

/**
 * A costed peer at time ts: a sell anchor 10 s before (99.75, fee 0.25% → pool
 * price 100) and then a buy at price q, so the buy's cost is (q − 100)%.
 * Anchors are sells of size 1000 (outside any buy's size band, other side).
 */
const costedBuy = (ts: number, q: string, size = "100", id?: string) => [trade(ts - 10, "sell", "99.75", "1000"), trade(ts, "buy", q, size, id)];

const swap = { id: "me", side: "buy" as const, timestamp: T, sizeUsd: "100", costPct: "0.5" };
const base = { feePct: "0.25", medianSizeUsd: "100" };

describe("peer group (SPEC 4.5)", () => {
  it("needs at least 10 costed peers", () => {
    expect(MIN_PEERS).toBe(10);
  });

  it("±30 min: rank is the share of costed peers strictly cheaper", () => {
    // peer costs 0.1, 0.2, 0.3, 0.4, 0.5 (tie, not counted), 0.6 … 1.0: 10 peers, 4 strictly below 0.5
    const costs = ["100.1", "100.2", "100.3", "100.4", "100.5", "100.6", "100.7", "100.8", "100.9", "101"];
    const trades = costs.flatMap((q, i) => costedBuy(T - 1700 + i * 300, q));
    const r = peerRank({ swap, trades, ...base });
    expect(r.count).toBe(10);
    expect(r.windowMinutes).toBe(30);
    expect(r.rank?.toFixed()).toBe("40");
  });

  it("time and size bounds are inclusive; other side, other sizes and the swap itself are out", () => {
    const trades = [
      ...costedBuy(T - 1800, "100.1"), // exactly −30 min: in
      ...costedBuy(T + 1800, "100.1"), // exactly +30 min: in
      ...costedBuy(T - 1801, "100.1"), // just outside
      ...costedBuy(T + 100, "100.1", "50"), // half size: in
      ...costedBuy(T + 200, "100.1", "200"), // double: in
      ...costedBuy(T + 300, "100.1", "49.99"), // under half: out
      ...costedBuy(T + 400, "100.1", "200.01"), // over double: out
      ...costedBuy(T, "100.1", "100", "me"), // the swap itself: out
      ...costedBuy(T + 500, "100.1", "100", "my-other-leg"), // the trader's other leg: in
      ...costedBuy(T + 600, "100.1"),
      ...costedBuy(T + 700, "100.1"),
      ...costedBuy(T + 800, "100.1"),
      ...costedBuy(T + 900, "100.1"),
      ...costedBuy(T + 1000, "100.1"),
    ];
    const r = peerRank({ swap, trades, ...base });
    expect(r.count).toBe(10);
    expect(r.windowMinutes).toBe(30);
    expect(r.rank?.toFixed()).toBe("100");
  });

  it("peers without a stored-trade reference are left out of the count", () => {
    // 9 costed peers, plus 5 buys with no trade in the 60 s before them (would need a candle)
    const trades = [
      ...Array.from({ length: 9 }, (_, i) => costedBuy(T - 1000 + i * 100, "100.1")).flat(),
      ...Array.from({ length: 5 }, (_, i) => trade(T + 1000 + i * 120, "buy", "100", "100")),
    ];
    const r = peerRank({ swap, trades, ...base });
    expect(r).toEqual({ count: 9, rank: null, windowMinutes: 120 });
  });

  it("widens to ±2 h when fewer than 10 costed peers, bounds inclusive", () => {
    const trades = [
      ...Array.from({ length: 5 }, (_, i) => costedBuy(T - 1000 + i * 100, "100.1")).flat(), // in ±30 min
      ...costedBuy(T - 7200, "101"), // exactly −2 h: in
      ...costedBuy(T + 7200, "101"),
      ...costedBuy(T + 5000, "101"),
      ...costedBuy(T - 5000, "101"),
      ...costedBuy(T - 4000, "101"),
      ...costedBuy(T + 7201, "100.1"), // outside
    ];
    const r = peerRank({ swap, trades, ...base });
    expect(r.count).toBe(10);
    expect(r.windowMinutes).toBe(120);
    expect(r.rank?.toFixed()).toBe("50");
  });

  it("still fewer than 10: no peer group, rank null, the ±2 h count kept", () => {
    const trades = Array.from({ length: 9 }, (_, i) => costedBuy(T - 3000 + i * 600, "100.1")).flat();
    const r = peerRank({ swap, trades, ...base });
    expect(r).toEqual({ count: 9, rank: null, windowMinutes: 120 });
  });

  it("uses the audited swap's median for the peers' oversize rule", () => {
    // with a median of 99.9 the anchors (size 1000) are oversized: no peer has a reference
    const trades = Array.from({ length: 12 }, (_, i) => costedBuy(T - 1000 + i * 100, "100.1")).flat();
    expect(peerRank({ swap, trades, ...base }).count).toBe(12);
    expect(peerRank({ swap, trades, ...base, medianSizeUsd: "99.9" }).count).toBe(0);
  });

  it("a peer's own cost is from the trade just before it, not the audited swap's", () => {
    // 8 fillers costing 1%, then a buy costing 0.3% against its anchor
    const trades = [...Array.from({ length: 8 }, (_, i) => costedBuy(T - 1500 + i * 100, "101")).flat(), ...costedBuy(T + 100, "100.3")];
    // a second buy 5 s later at 100.3: its reference is the earlier buy (100.3 × 0.9975 = 100.04925), not the anchor
    trades.push(trade(T + 105, "buy", "100.3", "100"));
    const r = peerRank({ swap: { ...swap, costPct: "0.29" }, trades, ...base });
    // costs: eight 1%, 0.3%, and (100.3 − 100.04925) / 100.04925 = 0.2506…%: one of 10 strictly below 0.29
    expect(r.count).toBe(10);
    expect(r.rank?.toFixed()).toBe("10");
  });
});

describe("wallet peer rank (SPEC 4.5)", () => {
  it("is the median of per-leg ranks over judged legs with a peer group, with the leg count", () => {
    const r = walletPeerRank({
      legs: [
        { judged: true, rank: new D(10) },
        { judged: true, rank: new D(70) },
        { judged: true, rank: new D(40) },
        { judged: true, rank: null }, // no peer group
        { judged: false, rank: new D(99) }, // not judged
        { judged: true, rank: new D(20) },
      ],
    });
    expect(r.rank?.toFixed()).toBe("30");
    expect(r.legs).toBe(4);
  });

  it("is null with no qualifying leg", () => {
    expect(walletPeerRank({ legs: [{ judged: true, rank: null }] })).toEqual({ rank: null, legs: 0 });
  });
});
