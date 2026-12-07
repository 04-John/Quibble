// Runs the 20 hand-checked swaps (SPEC 10.1, tests/fixtures/handcheck/) through
// the engine from the raw saved API responses, and pairs each leg with the
// notebook's expected values. Shared by the test and by
// scripts/handcheck-table.ts, which prints expected against actual.
//
// Every input comes from the raw files: trades, sizes, candles and the pool
// record from saved API responses, fees from the saved on-chain accounts.

import { readFileSync } from "node:fs";
import { gunzipSync } from "node:zlib";
import { join } from "node:path";
import { confidence, recentTradeCount, type ConfidenceResult } from "@/engine/confidence";
import { totalCostPct } from "@/engine/cost";
import { swapInputUsd, swapTotalCost } from "@/engine/swaps";
import { poolFee, type OnchainFeeReading, type PoolFee } from "@/engine/fee";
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
  fee_source: string;
  fee_is_lower_bound?: boolean;
  fill_price?: string;
  median_size_usd?: string;
  reference?: { price: string; source: string; age_seconds: number } | null;
  total_cost_pct?: string | null;
  status: string;
  /** The notebook's note on confidence, where it made one ("low", "medium at most: …"). */
  confidence_note?: string;
}
interface ExpectedSwap {
  id: string;
  legs: ExpectedLeg[];
  /** Routed swaps only: the notebook's swap-level values (SPEC 4.7). */
  swap?: { status: string; total_cost_usd: string; input_usd: string; swap_cost_pct: string };
}

interface RawTrade {
  id: string;
  attributes: {
    block_number: number;
    block_timestamp: string;
    tx_hash: string;
    kind: "buy" | "sell";
    from_token_address: string;
    to_token_address: string;
    from_token_amount: string;
    to_token_amount: string;
    volume_in_usd: string;
  };
}

const spec = json(join(HC, "swaps.json")) as { pools: Record<string, { trades: string; sizes: string; record: string }>; swaps: { id: string; candles?: string }[] };
const expected = (json(join(HC, "expected.json")) as { swaps: ExpectedSwap[] }).swaps;
const blockOrders: Record<number, string[]> = Object.fromEntries(
  (json("tests/fixtures/onchain/block-order-handcheck.json") as { blocks: { slot: number; signatures: string[] }[] }).blocks.map((b) => [b.slot, b.signatures]),
);

const unix = (iso: string) => Math.floor(Date.parse(iso) / 1000);

interface OnchainFixture { pool: string; program: string; fee_rate_millionths: number; data_base64: string }
const onchain = new Map<string, OnchainFixture>();
for (const f of (json(join(HC, "swaps.json")) as { onchain_fee_files: string[] }).onchain_fee_files) {
  for (const p of (json(join("tests/fixtures/onchain", f)) as { pools: OnchainFixture[] }).pools) onchain.set(p.pool, p);
}

/** On-chain fee reading for a hand-checked pool. Orca: a fee tier index seed (u16 @43) unlike the tick spacing (u16 @41) marks an adaptive-fee pool, whose fee_rate is only the base fee (SPEC 4.4). */
function onchainReading(pool: string): OnchainFeeReading | null {
  const o = onchain.get(pool);
  if (!o) return null;
  let isLowerBound = false;
  if (o.program === "orca-whirlpool") {
    const b = Buffer.from(o.data_base64, "base64");
    isLowerBound = b.readUInt16LE(43) !== b.readUInt16LE(41);
  }
  return { feePct: dec(o.fee_rate_millionths).div(10_000), isLowerBound, source: "onchain" };
}

function poolRecord(pool: string): { feePct: string | null; name: string | null; dex: string } {
  const r = json(join(RAW, spec.pools[pool].record)).response.data;
  const fee = r.attributes.pool_fee_percentage;
  return { feePct: fee === null || fee === undefined || fee === "" ? null : String(fee), name: r.attributes.name, dex: r.relationships.dex.data.id };
}

function toEngine(t: RawTrade): EngineTrade {
  const a = t.attributes;
  // A buy gives quote and receives base; a sell gives base and receives quote.
  const [baseAmount, quoteAmount] = a.kind === "buy" ? [a.to_token_amount, a.from_token_amount] : [a.from_token_amount, a.to_token_amount];
  return { id: t.id, txHash: a.tx_hash, block: a.block_number, timestamp: unix(a.block_timestamp), side: a.kind, baseAmount, quoteAmount, sizeUsd: a.volume_in_usd };
}

/** Each raw trade's input and output token, by trade id. */
const mints = new Map<string, { inputMint: string; outputMint: string }>();
const tradeCache = new Map<string, EngineTrade[]>();
function trades(pool: string): EngineTrade[] {
  if (!tradeCache.has(pool)) {
    const doc = json(join(RAW, spec.pools[pool].trades)) as { pages: { data: RawTrade[] }[] };
    for (const p of doc.pages) for (const t of p.data) mints.set(t.id, { inputMint: t.attributes.from_token_address, outputMint: t.attributes.to_token_address });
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
  fee: PoolFee;
  reference: ReferenceResult;
  /** SPEC 4.3, for a judged reference (prior trade, block median, second candle); null otherwise. */
  totalCost: D | null;
  /** Stored trades in the hour before the swap (SPEC 4.6, decided 7 Dec 2026). */
  recentTrades: number;
  /**
   * SPEC 4.6 from the reference, fee and recent trades, with the impact taken
   * as fitted: the best the leg can reach. The set has no expected impact, so
   * this bound is what can be checked against the notebook's notes.
   */
  confidenceBound: ConfidenceResult;
  txHash: string;
  /** Position inside the transaction, from the trade id (SPEC 13). */
  order: number;
  sizeUsd: string;
  inputMint: string;
  outputMint: string;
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
      const rec = poolRecord(leg.pool);
      const fee = poolFee({ dex: rec.dex, recordFeePct: rec.feePct, name: rec.name, onchain: onchainReading(leg.pool) });
      let reference: ReferenceResult = { kind: "no_recent_price" };
      if (fee.feePct !== null) {
        const args = { swap, feePct: fee.feePct, priorTrades: all, medianSizeUsd: med, blockOrders };
        reference = referencePrice(args);
        if (reference.kind === "need_second_candles") reference = referencePrice({ ...args, secondCandles: candles(swapSpec.candles, "second") ?? [] });
        if (reference.kind === "need_minute_candles") reference = referencePrice({ ...args, secondCandles: [], minuteCandles: candles(swapSpec.candles, "minute") ?? [] });
      }
      const fill = fillPrice(t);
      const r = reference;
      const totalCost = r.kind === "prior_trade" || r.kind === "prior_block_median" || r.kind === "second_candle" ? totalCostPct({ side: t.side, fill, reference: r.price }) : null;
      const recentTrades = recentTradeCount({ swap, trades: sizes(leg.pool) });
      const confidenceBound = confidence({ reference, fee, impact: { source: "fit", confidenceCap: null }, recentTrades });
      out.push({ id: sw.id + (sw.legs.length > 1 ? `.${i + 1}` : ""), pool: leg.pool_name, side: leg.side, expected: leg, fill, median: med, fee, reference, totalCost, recentTrades, confidenceBound, txHash: t.txHash, order: Number(t.id.split("_")[3]), sizeUsd: String(t.sizeUsd), ...mints.get(t.id)! });
    });
  }
  return out;
}

export interface RoutedResult {
  id: string;
  label: string;
  expected: NonNullable<ExpectedSwap["swap"]>;
  inputUsd: D | null;
  totalCostUsd: D | null;
  totalCostPct: D | null;
}

/** The routed hand-checked swaps (R1 to R4): swap input and total cost (SPEC 4.7) from the engine's legs. */
export function runRoutedHandcheck(legs: LegResult[] = runHandcheck()): RoutedResult[] {
  return (expected as (ExpectedSwap & { label: string })[])
    .filter((sw) => sw.swap)
    .map((sw) => {
      const mine = legs.filter((l) => l.id === sw.id || l.id.startsWith(`${sw.id}.`));
      const inputUsd = swapInputUsd({ legs: mine });
      const total = inputUsd && mine.every((l) => l.totalCost) ? swapTotalCost({ legs: mine.map((l) => ({ sizeUsd: l.sizeUsd, totalCostPct: l.totalCost })), inputUsd }) : null;
      return { id: sw.id, label: sw.label, expected: sw.swap!, inputUsd, totalCostUsd: total?.usd ?? null, totalCostPct: total?.pct ?? null };
    });
}

/** Whether the engine's confidence bound agrees with the notebook's note: "low" must be low, "medium at most" must not be high. */
export function confidenceAgrees(l: LegResult): boolean {
  const note = l.expected.confidence_note;
  if (!note) return true;
  if (note === "low") return l.confidenceBound.level === "low";
  if (note.startsWith("medium at most")) return l.confidenceBound.level !== "high";
  throw new Error(`unknown confidence note: ${note}`);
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
