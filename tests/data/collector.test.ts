import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { schemas } from "@/data/coingecko";
import { BACKFILL_SECONDS, DUE_SLACK_SECONDS, isDue, LAG_SECONDS, LEASE_MARGIN_SECONDS, leaseUntil, nextWindow, OVERLAP_SECONDS, toTradeRow, WINDOW_SECONDS } from "@/data/collector";

describe("collector windows", () => {
  it("starts a new pool 14 days back with no overlap", () => {
    const now = 2_000_000_000;
    expect(nextWindow({ position: null, now })).toEqual({ from: now - BACKFILL_SECONDS, to: now - BACKFILL_SECONDS + WINDOW_SECONDS });
  });

  it("covers every second up to now - lag, each window overlapping the last", () => {
    const now = 2_000_000_000;
    let position: number | null = null;
    let previous: { from: number; to: number } | null = null;
    let n = 0;
    for (let w = nextWindow({ position, now }); w; w = nextWindow({ position, now })) {
      if (previous) {
        expect(w.from).toBe(previous.to - OVERLAP_SECONDS); // overlap, never a gap
        expect(w.to - w.from).toBeLessThanOrEqual(WINDOW_SECONDS + OVERLAP_SECONDS);
      }
      previous = w;
      position = w.to;
      n++;
    }
    expect(position).toBe(now - LAG_SECONDS);
    expect(n).toBe(Math.ceil((BACKFILL_SECONDS - LAG_SECONDS) / WINDOW_SECONDS));
  });

  it("a 15-minute pass overlaps the previous one", () => {
    const first = 2_000_000_000;
    const positionAfterFirst = first - LAG_SECONDS;
    const w = nextWindow({ position: positionAfterFirst, now: first + 900 })!;
    expect(w.from).toBeLessThan(positionAfterFirst);
    expect(w.to).toBe(first + 900 - LAG_SECONDS);
  });

  it("is due once per 15-minute slot, with slack for jitter", () => {
    const pool = { id: 1, address: "a", baseMint: "b", quoteMint: "q", pollMinutes: 15, lastTimestamp: 1_000_000, lastRunAt: null };
    expect(isDue(pool, 1_000_000 + 900 - DUE_SLACK_SECONDS - 1)).toBe(false);
    expect(isDue(pool, 1_000_000 + 900 - DUE_SLACK_SECONDS)).toBe(true);
    expect(isDue({ ...pool, lastTimestamp: null }, 0)).toBe(true);
  });
});

describe("toTradeRow", () => {
  const page = schemas.poolTradesPage.parse(
    JSON.parse(readFileSync(join(__dirname, "..", "fixtures", "coingecko", "pool-trades.json"), "utf8")).response,
  );
  const pool = { id: 7, baseMint: "So11111111111111111111111111111111111111112", quoteMint: "EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v" };

  it("puts buys and sells in the pool's base and quote terms", () => {
    const buy = page.trades.find((t) => t.kind === "buy")!;
    const sell = page.trades.find((t) => t.kind === "sell")!;
    const b = toTradeRow(buy, pool)!;
    expect(b.baseAmount.eq(buy.toAmount)).toBe(true);
    expect(b.quoteAmount.eq(buy.fromAmount)).toBe(true);
    expect(b.priceQuote.eq(buy.fromAmount.div(buy.toAmount))).toBe(true);
    const s = toTradeRow(sell, pool)!;
    expect(s.baseAmount.eq(sell.fromAmount)).toBe(true);
    expect(s.priceQuote.eq(sell.toAmount.div(sell.fromAmount))).toBe(true);
  });

  it("drops a trade whose tokens do not match the pool", () => {
    const t = page.trades[0];
    expect(toTradeRow(t, { ...pool, baseMint: pool.quoteMint, quoteMint: pool.baseMint })).toBeNull();
    expect(toTradeRow({ ...t, isAnomalous: true }, pool)).toBeNull();
  });
});

describe("pool claims", () => {
  it("outlive the pass budget and the process watchdog", () => {
    const start = 2_000_000_000_000; // ms
    // Scheduled pass: 10-minute budget, watchdog at 13 minutes.
    expect(leaseUntil(start + 10 * 60_000)).toBeGreaterThan(start / 1000 + 13 * 60);
    // Backfill: 4-hour budget, watchdog at 4h15.
    expect(leaseUntil(start + 4 * 3600_000)).toBeGreaterThanOrEqual(start / 1000 + 4 * 3600 + 15 * 60);
    expect(leaseUntil(start + 1)).toBe(Math.ceil((start + 1) / 1000) + LEASE_MARGIN_SECONDS);
  });
});
