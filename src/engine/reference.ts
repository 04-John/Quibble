// Reference price (SPEC 4.2): the pool's price just before a swap.
// Pure: trades, candles and block orders come in as arguments. When a rule
// needs data the caller has not fetched (a block's transaction order, 1-second
// or 1-minute candles), the result names what is needed, and the caller calls
// again with it, so data is fetched only when the rules reach it.

import { D, dec, median, type DecimalInput } from "./decimal";

export type Side = "buy" | "sell";

/** One trade in a pool, as the engine sees it. Times are UNIX seconds; sizes in USD. */
export interface EngineTrade {
  id: string;
  txHash: string;
  block: number;
  timestamp: number;
  side: Side;
  baseAmount: DecimalInput;
  quoteAmount: DecimalInput;
  sizeUsd: DecimalInput;
  /** The trader's address (`tx_from_address`), when known: only for screen 06's peer table, never in a calculation. */
  sender?: string;
}

/** A candle: its start (UNIX seconds) and closing price, quote per base. */
export interface Candle {
  start: number;
  close: DecimalInput;
}

/** How long before the swap the median-size window reaches (SPEC 4.2, 4.4). */
export const WINDOW_SECONDS = 21_600;
/** A prior trade or 1-second candle qualifies when T − t ≤ this (SPEC 4.2). */
export const MAX_AGE_SECONDS = 60;
/** A prior trade over this many times the median size is skipped (SPEC 4.2). */
export const OVERSIZE_FACTOR = 10;
/** Pool prices in one block closer than this fraction are combined by their median (SPEC 4.2). */
export const BLOCK_SPREAD_LIMIT = new D("0.0005");
/**
 * Rule 2b (owner, 10 Dec 2026): with no prior trade and no 1-second candle within 60 s, a prior
 * trade up to this old is the reference, medium confidence at most, its age shown.
 */
export const EXTENDED_MAX_AGE_SECONDS = 300;
/** Oldest minute candle used as a rough estimate (decided 7 Dec 2026). */
export const MINUTE_CANDLE_MAX_AGE_SECONDS = 3600;

/** SPEC 4.1: fill price in quote tokens per base token, for either side. */
export function fillPrice(a: { baseAmount: DecimalInput; quoteAmount: DecimalInput }): D {
  return dec(a.quoteAmount).div(dec(a.baseAmount));
}

/**
 * SPEC 4.2, "Removing the fee from a prior trade" (decided 4 Dec 2026): the
 * pool's price left by a trade, from its fill price and the pool fee in percent.
 * After a buy p × (1 − f); after a sell p ÷ (1 − f).
 */
export function poolPrice(a: { fill: DecimalInput; side: Side; feePct: DecimalInput }): D {
  const keep = new D(1).minus(dec(a.feePct).div(100));
  return a.side === "buy" ? dec(a.fill).mul(keep) : dec(a.fill).div(keep);
}

/**
 * SPEC 4.2 and 4.4, "Window edges": the median trade size (USD) over trades in
 * blocks before the swap's block with a timestamp at or after T − 21600.
 * Null when the window is empty.
 */
export function medianSizeUsd(a: { swap: { block: number; timestamp: number }; trades: Pick<EngineTrade, "block" | "timestamp" | "sizeUsd">[]; windowSeconds?: number }): D | null {
  // `windowSeconds`: 3600 for a fee-unknown swap's peer verdict (owner, 11 Dec 2026, SPEC 4.5); 6 hours otherwise.
  const from = a.swap.timestamp - (a.windowSeconds ?? WINDOW_SECONDS);
  return median(a.trades.filter((t) => t.block < a.swap.block && t.timestamp >= from).map((t) => t.sizeUsd));
}

export type ReferenceResult =
  | {
      kind: "prior_trade";
      price: D;
      ageSeconds: number;
      tradeId: string;
      txHash: string;
      priorFill: D;
      priorSide: Side;
      /** Set when the block held several normal trades too far apart and its RPC order picked this one. */
      blockOrderUsed?: true;
      spreadPct?: D;
    }
  | {
      kind: "prior_block_median";
      price: D;
      ageSeconds: number;
      block: number;
      tradeIds: string[];
      spreadPct: D;
      /** The spread was over 0.05% and the block order could not be fetched: confidence medium at most. */
      blockOrderFailed: boolean;
    }
  | { kind: "second_candle"; price: D; ageSeconds: number; uncertaintyPct: D }
  /** A rough estimate only: the leg is low confidence and shown under "Not judged". */
  | { kind: "minute_candle"; price: D; ageSeconds: number }
  | { kind: "no_recent_price" }
  | { kind: "need_block_order"; block: number }
  | { kind: "need_second_candles" }
  | { kind: "need_minute_candles" };

/**
 * SPEC 4.2: the reference price for a swap, by the first rule that applies.
 *
 * - `priorTrades`: the pool's trades before the swap (at least those within 60 s).
 * - `medianSizeUsd`: from `medianSizeUsd`; null means no trade is treated as oversized.
 * - `blockOrders`: transaction signatures of a block in order, or null if the RPC lookup failed.
 * - `secondCandles` / `minuteCandles`: undefined until fetched; an empty list means the API returned none.
 * - `fillOf`: optional, returns a prior trade's `fillPrice` already worked out (the same value, computed once).
 */
export function referencePrice(a: {
  swap: { block: number; timestamp: number };
  feePct: DecimalInput;
  /**
   * Optional: each prior trade's own fee (PumpSwap market-cap tiers, owner, 11 Dec 2026; SPEC 4.4):
   * a reference removes the fee its own trade paid. Without it every trade pays `feePct`.
   */
  feeOf?: (t: EngineTrade) => DecimalInput;
  priorTrades: EngineTrade[];
  medianSizeUsd: DecimalInput | null;
  blockOrders?: Record<number, string[] | null>;
  secondCandles?: Candle[];
  minuteCandles?: Candle[];
  fillOf?: (t: EngineTrade) => D;
}): ReferenceResult {
  const T = a.swap.timestamp;
  const near = fromPriorTrades(a, MAX_AGE_SECONDS);
  if (near) return near;

  // Rule 2: the last 1-second candle that ended before T (the candle starting at T holds the trade itself).
  if (a.secondCandles === undefined) return { kind: "need_second_candles" };
  if (a.secondCandles.length > 0) {
    const before = a.secondCandles.filter((c) => c.start + 1 <= T).sort((x, y) => y.start - x.start)[0];
    if (before && T - before.start <= MAX_AGE_SECONDS) return { kind: "second_candle", price: dec(before.close), ageSeconds: T - before.start, uncertaintyPct: dec(a.feePct) };
  }

  // Rule 2b (owner, 10 Dec 2026): a prior trade up to 5 minutes old, by the same steps as rule 1.
  const older = fromPriorTrades(a, EXTENDED_MAX_AGE_SECONDS);
  if (older) return older;
  if (a.secondCandles.length > 0) return { kind: "no_recent_price" };

  // Rule 3, only when the API returned no 1-second candles at all.
  if (a.minuteCandles === undefined) return { kind: "need_minute_candles" };
  const minute = a.minuteCandles.filter((c) => c.start + 60 <= T).sort((x, y) => y.start - x.start)[0];
  if (!minute || T - minute.start > MINUTE_CANDLE_MAX_AGE_SECONDS) return { kind: "no_recent_price" };
  return { kind: "minute_candle", price: dec(minute.close), ageSeconds: T - minute.start };
}

/**
 * SPEC 4.2 rules 1 and 2b: the prior trade (or block median) from the nearest earlier block within
 * `maxAge` seconds holding a normal-sized trade; a block of only oversized trades is stepped over.
 * Null when no block qualifies.
 */
export function fromPriorTrades(a: Parameters<typeof referencePrice>[0], maxAge: number): ReferenceResult | null {
  const fillOf = a.fillOf ?? fillPrice;
  const T = a.swap.timestamp;
  const limit = a.medianSizeUsd === null ? null : dec(a.medianSizeUsd).mul(OVERSIZE_FACTOR);
  const byBlock = new Map<number, EngineTrade[]>();
  for (const t of a.priorTrades) {
    if (t.block >= a.swap.block || T - t.timestamp > maxAge) continue;
    byBlock.set(t.block, [...(byBlock.get(t.block) ?? []), t]);
  }

  // Walk back from the nearest earlier block; a block of only oversized trades is stepped over.
  for (const block of [...byBlock.keys()].sort((x, y) => y - x)) {
    const normal = byBlock.get(block)!.filter((t) => limit === null || dec(t.sizeUsd).lte(limit));
    if (normal.length === 0) continue;
    const priced = normal.map((t) => {
      const fill = fillOf(t);
      return { t, fill, price: poolPrice({ fill, side: t.side, feePct: a.feeOf ? a.feeOf(t) : a.feePct }) };
    });
    const pick = (p: (typeof priced)[number], extra: { blockOrderUsed?: true; spreadPct?: D } = {}): ReferenceResult => ({
      kind: "prior_trade",
      price: p.price,
      ageSeconds: T - p.t.timestamp,
      tradeId: p.t.id,
      txHash: p.t.txHash,
      priorFill: p.fill,
      priorSide: p.t.side,
      ...extra,
    });
    if (priced.length === 1) return pick(priced[0]);

    // Several normal trades and no order inside the block (SPEC 4.2, decided 4 Dec 2026).
    const prices = priced.map((p) => p.price);
    const lo = D.min(...prices);
    const spread = D.max(...prices).minus(lo).div(lo);
    const medianOf = (blockOrderFailed: boolean): ReferenceResult => ({
      kind: "prior_block_median",
      price: median(prices)!,
      ageSeconds: T - Math.max(...normal.map((t) => t.timestamp)),
      block,
      tradeIds: normal.map((t) => t.id),
      spreadPct: spread.mul(100),
      blockOrderFailed,
    });
    if (spread.lte(BLOCK_SPREAD_LIMIT)) return medianOf(false);
    if (!a.blockOrders || !(block in a.blockOrders)) return { kind: "need_block_order", block };
    const order = a.blockOrders[block];
    const positions = priced.map((p) => order?.indexOf(p.t.txHash) ?? -1);
    if (!order || positions.some((i) => i < 0)) return medianOf(true);
    const last = priced[positions.indexOf(Math.max(...positions))];
    return pick(last, { blockOrderUsed: true, spreadPct: spread.mul(100) });
  }
  return null;
}
