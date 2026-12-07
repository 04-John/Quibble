// Runs the 20 hand-checked swaps (SPEC 10.1, tests/fixtures/handcheck/) through
// the engine from the raw saved API responses, and pairs each leg with the
// notebook's expected values. Shared by the test and by
// scripts/handcheck-table.ts, which prints expected against actual.
//
// Until the fee module exists (SPEC 4.4) the leg's fee is taken from the
// expected values; every other input comes from the raw files.

import { readFileSync } from "node:fs";
import { gunzipSync } from "node:zlib";
import { join } from "node:path";
import { totalCostPct } from "@/engine/cost";
import { dec, type D } from "@/engine/decimal";
import { fillPrice, medianSizeUsd, referencePrice, type Candle, type EngineTrade, type ReferenceResult } from "@/engine/reference";

const HC = "tests/fixtures/handcheck";
const RAW = join(HC, "raw");
const json = (p: string) => JSON.parse(readFileSync(p, "utf8"));

interface ExpectedLeg {
  trade_id: string;
  pool: string;
  pool_name: string;
  side: "buy" | "sell";
  fee_pct: string | null;
  fill_price?: string;
  median_size_usd?: string;
  reference?: { price: string; source: string; age_seconds: number } | null;
  total_cost_pct?: string | null;
  status: string;
}
interface ExpectedSwap { id: string; legs: ExpectedLeg[] }

interface RawTrade {
  id: string;
  attributes: {
    block_number: number;
    block_timestamp: string;
    tx_hash: string;
    kind: "buy" | "sell";
    from_token_amount: string;
    to_token_amount: string;
    volume_in_usd: string;
  };
}

const spec = json(join(HC, "swaps.json")) as { pools: Record<string, { trades: string; sizes: string }>; swaps: { id: string; candles?: string }[] };
const expected = (json(join(HC, "expected.json")) as { swaps: ExpectedSwap[] }).swaps;
const blockOrders: Record<number, string[]> = Object.fromEntries(
  (json("tests/fixtures/onchain/block-order-handcheck.json") as { blocks: { slot: number; signatures: string[] }[] }).blocks.map((b) => [b.slot, b.signatures]),
);

const unix = (iso: string) => Math.floor(Date.parse(iso) / 1000);

function toEngine(t: RawTrade): EngineTrade {
  const a = t.attributes;
  // A buy gives quote and receives base; a sell gives base and receives quote.
  const [baseAmount, quoteAmount] = a.kind === "buy" ? [a.to_token_amount, a.from_token_amount] : [a.from_token_amount, a.to_token_amount];
  return { id: t.id, txHash: a.tx_hash, block: a.block_number, timestamp: unix(a.block_timestamp), side: a.kind, baseAmount, quoteAmount, sizeUsd: a.volume_in_usd };
}

const tradeCache = new Map<string, EngineTrade[]>();
function trades(pool: string): EngineTrade[] {
  if (!tradeCache.has(pool)) {
    const doc = json(join(RAW, spec.pools[pool].trades)) as { pages: { data: RawTrade[] }[] };
    tradeCache.set(pool, doc.pages.flatMap((p) => p.data.map(toEngine)));
  }
  return tradeCache.get(pool)!;
}

const sizeCache = new Map<string, { block: number; timestamp: number; sizeUsd: string }[]>();
function sizes(pool: string) {
  if (!sizeCache.has(pool)) {
    const doc = JSON.parse(gunzipSync(readFileSync(join(RAW, spec.pools[pool].sizes))).toString("utf8")) as { rows: [number, number, string, string][] };
    sizeCache.set(pool, doc.rows.map(([block, timestamp, , sizeUsd]) => ({ block, timestamp, sizeUsd })));
  }
  return sizeCache.get(pool)!;
}

function candles(file: string | undefined, key: "second" | "minute"): Candle[] | undefined {
  if (!file) return undefined;
  const doc = json(join(RAW, file));
  return (doc[key].data.attributes.ohlcv_list as number[][]).map((c) => ({ start: c[0], close: String(c[4]) }));
}

export interface LegResult {
  id: string;
  pool: string;
  side: string;
  expected: ExpectedLeg;
  fill: D;
  median: D | null;
  reference: ReferenceResult;
  /** SPEC 4.3, for a judged reference (prior trade, block median, second candle); null otherwise. */
  totalCost: D | null;
}

/** Every hand-checked leg, run through the engine modules built so far. */
export function runHandcheck(): LegResult[] {
  const out: LegResult[] = [];
  for (const sw of expected) {
    const swapSpec = spec.swaps.find((s) => s.id === sw.id)!;
    sw.legs.forEach((leg, i) => {
      const all = trades(leg.pool);
      const t = all.find((x) => x.id === leg.trade_id)!;
      const swap = { block: t.block, timestamp: t.timestamp };
      const med = medianSizeUsd({ swap, trades: sizes(leg.pool) });
      let reference: ReferenceResult = { kind: "no_recent_price" };
      if (leg.fee_pct !== null) {
        const args = { swap, feePct: leg.fee_pct, priorTrades: all, medianSizeUsd: med, blockOrders };
        reference = referencePrice(args);
        if (reference.kind === "need_second_candles") reference = referencePrice({ ...args, secondCandles: candles(swapSpec.candles, "second") ?? [] });
        if (reference.kind === "need_minute_candles") reference = referencePrice({ ...args, secondCandles: [], minuteCandles: candles(swapSpec.candles, "minute") ?? [] });
      }
      const fill = fillPrice(t);
      const judged = reference.kind === "prior_trade" || reference.kind === "prior_block_median" || reference.kind === "second_candle";
      const totalCost = judged ? totalCostPct({ side: t.side, fill, reference: reference.price }) : null;
      out.push({ id: sw.id + (sw.legs.length > 1 ? `.${i + 1}` : ""), pool: leg.pool_name, side: leg.side, expected: leg, fill, median: med, reference, totalCost });
    });
  }
  return out;
}

/** Map the engine's reference kinds to the notebook's source names. */
export function sourceName(r: ReferenceResult): string | null {
  switch (r.kind) {
    case "prior_trade":
      return "prior_trade";
    case "prior_block_median":
      return "prior_block_median";
    case "second_candle":
      return "second_candle";
    case "minute_candle":
      return "minute_candle";
    default:
      return null;
  }
}

export function refPrice(r: ReferenceResult): D | null {
  return "price" in r ? r.price : null;
}

/** Tolerance on costs, in percentage points (SPEC 10.1). */
export const TOLERANCE_PP = "0.01";

/** Absolute difference in percentage points, or null when either is missing. */
export function ppDiff(a: D | null, b: string | null | undefined): D | null {
  if (a === null || b == null) return null;
  return a.minus(b).abs();
}

/** Relative difference |a − b| / b, or null when either is missing. */
export function relDiff(a: D | null, b: string | null | undefined): D | null {
  if (a === null || b == null) return null;
  return a.minus(b).abs().div(dec(b));
}
