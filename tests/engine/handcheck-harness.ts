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
import { legGrade, type Grade } from "@/engine/grade";
import { expectedImpact, fitImpact, fitPoints, unexplained, type ImpactFit, type ImpactResult } from "@/engine/impact";
import { decodePoolFee, programOf } from "@/data/onchain-fee";
import { swapInputUsd, swapTotalCost } from "@/engine/swaps";
import { poolFee, type OnchainFeeReading, type PoolFee } from "@/engine/fee";
import { D, dec } from "@/engine/decimal";
import { decodePumpFeeConfig, decodePumpSwapPool, pumpFeeSchedule } from "@/data/pumpswap-fee";
import { decodePumpSwapEvent, pumpSwapTradeFees } from "@/data/pumpswap-audit";
import { base58Decode } from "@/lib/base58";
import { fillPrice, medianSizeUsd, referencePrice, type Candle, type EngineTrade, type ReferenceResult } from "@/engine/reference";
import type { AuditLegInput } from "@/engine/audit";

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
  /** Legs checked for impact (7 Dec 2026): the notebook's SPEC 4.4 to 4.7 values. */
  impact?: {
    fit_trades: number;
    impact_source: "fit" | "constant_product" | "none";
    k?: string;
    median_slope?: string;
    expected_impact_pct: string | null;
    unexplained_pct: string | null;
    unexplained_usd: string | null;
    recent_trades: number;
    confidence: "high" | "medium" | "low";
    grade: string | null;
  };
  /** The notebook's note on confidence, where it made one ("low", "medium at most: …"). */
  confidence_note?: string;
}
interface ExpectedSwap {
  id: string;
  legs: ExpectedLeg[];
  /** Routed swaps only: the notebook's swap-level values (SPEC 4.7). */
  swap?: { status: string; total_cost_usd: string; input_usd: string; swap_cost_pct: string; unexplained_usd?: string; unexplained_pct?: string; grade?: string | null };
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

const spec = json(join(HC, "swaps.json")) as { pools: Record<string, { trades: string; sizes?: string; window?: string; window24?: string; record: string; pumpswap?: string }>; swaps: { id: string; candles?: string; legs: { pool: string; trade_id: string; impact?: boolean }[] }[] };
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

/** Raw accounts of the tracked pools (7 Dec 2026): the fee source for the swaps added then, read with the data layer's reader. */
interface TrackedAccount { address: string; owner: string; data_base64: string; config?: { data_base64: string } }
const tracked = new Map(
  (json("tests/fixtures/onchain/tracked-pool-accounts.json") as { accounts: TrackedAccount[] }).accounts.map((a) => [a.address, a] as const),
);
const b64 = (x: string) => Uint8Array.from(Buffer.from(x, "base64"));

/** The pool's program, for the constant-product fallback (SPEC 4.4); null for pools outside the tracked list. */
function poolProgram(pool: string): string | null {
  const a = tracked.get(pool);
  return a ? programOf(a.owner) : null;
}

/** On-chain fee reading for a hand-checked pool. Orca: a fee tier index seed (u16 @43) unlike the tick spacing (u16 @41) marks an adaptive-fee pool, whose fee_rate is only the base fee (SPEC 4.4). */
function onchainReading(pool: string): OnchainFeeReading | null {
  const o = onchain.get(pool);
  if (!o) {
    const a = tracked.get(pool);
    if (!a) return null;
    const r = decodePoolFee({ owner: a.owner, data: b64(a.data_base64), config: a.config ? b64(a.config.data_base64) : null });
    return r.ok ? { feePct: r.feePct.toString(), isLowerBound: r.feeIsLowerBound, source: "onchain" } : null;
  }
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

type WindowRow = [number, number, "buy" | "sell", string, string, string];
const windowCache = new Map<string, WindowRow[]>();
/** The 6-hour window with amounts (impact fit, SPEC 4.4): [block, unix, kind, from_token_amount, to_token_amount, volume_in_usd]. */
function windowRows(pool: string): WindowRow[] {
  if (!windowCache.has(pool)) {
    const doc = JSON.parse(gunzipSync(readFileSync(join(RAW, spec.pools[pool].window!))).toString("utf8")) as { rows: WindowRow[] };
    windowCache.set(pool, doc.rows);
  }
  return windowCache.get(pool)!;
}

type WindowDoc = { _meta: { window: [number, number] }; rows: WindowRow[] };
const gz = (file: string) => JSON.parse(gunzipSync(readFileSync(join(RAW, file))).toString("utf8")) as WindowDoc;

/** Where a leg's pool trades are complete from: the 18 hours before the 6-hour window when saved (24-hour fit), else the window's start. */
function tradesFrom(pool: string): number {
  const p = spec.pools[pool];
  return gz(p.window24 ?? p.window!)._meta.window[0];
}

/** The 18 hours before the 6-hour window, saved only where the 24-hour fit applies (owner, 9 Dec 2026). */
function window24Trades(pool: string): EngineTrade[] {
  const file = spec.pools[pool].window24;
  if (!file) return [];
  return gz(file).rows.map(([block, timestamp, side, from, to, sizeUsd], i) => ({
    id: `v${i}`,
    txHash: `v${i}`,
    block,
    timestamp,
    side,
    baseAmount: side === "buy" ? to : from,
    quoteAmount: side === "buy" ? from : to,
    sizeUsd,
  }));
}

/** The window's trades for the engine. A buy gives quote for base; a sell gives base for quote. */
function windowTrades(pool: string): EngineTrade[] {
  return windowRows(pool).map(([block, timestamp, side, from, to, sizeUsd], i) => ({
    id: `w${i}`,
    txHash: `w${i}`,
    block,
    timestamp,
    side,
    baseAmount: side === "buy" ? to : from,
    quoteAmount: side === "buy" ? from : to,
    sizeUsd,
  }));
}

const sizeCache = new Map<string, { block: number; timestamp: number; sizeUsd: string }[]>();
function sizes(pool: string) {
  if (!sizeCache.has(pool)) {
    const file = spec.pools[pool].sizes;
    if (!file) sizeCache.set(pool, windowRows(pool).map(([block, timestamp, , , , sizeUsd]) => ({ block, timestamp, sizeUsd })));
    else {
      const doc = JSON.parse(gunzipSync(readFileSync(join(RAW, file))).toString("utf8")) as { rows: [number, number, string, string][] };
      sizeCache.set(pool, doc.rows.map(([block, timestamp, , sizeUsd]) => ({ block, timestamp, sizeUsd })));
    }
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
  /** For legs checked for impact: SPEC 4.4 to 4.7 from the engine. */
  impact: {
    fitTrades: number;
    fit: ImpactFit | null;
    result: ImpactResult;
    unexplained: { pct: D | null; usd: D | null };
    confidence: ConfidenceResult;
    grade: Grade | null;
  } | null;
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
      let fee = poolFee({ dex: rec.dex, recordFeePct: rec.feePct, name: rec.name, onchain: onchainReading(leg.pool) });
      // PumpSwap (owner, 11 Dec 2026; SPEC 4.4): the swap's fee from its own event, other trades at their own tier.
      const pump = spec.pools[leg.pool].pumpswap ? pumpFixture(leg.pool, t.side) : null;
      if (pump) fee = { feePct: pump.eventFeePct, feeSource: "onchain", feeIsLowerBound: false, confidenceCap: null, label: null };
      let reference: ReferenceResult = { kind: "no_recent_price" };
      if (fee.feePct !== null) {
        const args = { swap, feePct: fee.feePct, feeOf: pump?.feeOf, priorTrades: all, medianSizeUsd: med, blockOrders };
        reference = referencePrice(args);
        if (reference.kind === "need_second_candles") reference = referencePrice({ ...args, secondCandles: candles(swapSpec.candles, "second") ?? [] });
        if (reference.kind === "need_minute_candles") reference = referencePrice({ ...args, secondCandles: [], minuteCandles: candles(swapSpec.candles, "minute") ?? [] });
      }
      const fill = fillPrice(t);
      const r = reference;
      const totalCost = r.kind === "prior_trade" || r.kind === "prior_block_median" || r.kind === "second_candle" ? totalCostPct({ side: t.side, fill, reference: r.price }) : null;
      const recentTrades = recentTradeCount({ swap, trades: sizes(leg.pool) });
      let impact: LegResult["impact"] = null;
      if (swapSpec.legs[i].impact && fee.feePct !== null) {
        const pts = fitPoints({ swap, feePct: fee.feePct, feeOf: pump?.feeOf, trades: windowTrades(leg.pool), medianSizeUsd: med });
        const fit = fitImpact({ points: pts, feePct: fee.feePct });
        const rec = json(join(RAW, spec.pools[leg.pool].record));
        const reserveAt = Math.floor(Date.parse(rec._meta.fetched_at) / 1000);
        const result = expectedImpact({ swap: { timestamp: t.timestamp, sizeUsd: t.sizeUsd }, fit, pool: { program: poolProgram(leg.pool), reserveUsd: rec.response.data.attributes.reserve_in_usd, reserveAt } });
        const total = reference.kind === "prior_trade" || reference.kind === "prior_block_median" || reference.kind === "second_candle" ? totalCostPct({ side: t.side, fill: fillPrice(t), reference: reference.price }) : null;
        const u = total ? unexplained({ totalCostPct: total, feePct: fee.feePct, impactPct: result.impactPct, sizeUsd: t.sizeUsd }) : { pct: null, usd: null };
        const refTrade = reference.kind === "prior_trade" ? all.find((x) => x.id === reference.tradeId) : undefined;
        const conf = confidence({ reference, fee, impact: result, recentTrades, feeTierBoundary: pump && refTrade ? pump.nearBoundary(refTrade) : false });
        impact = { fitTrades: pts.filter((p) => p.sizeUsd.gt(0)).length, fit, result, unexplained: u, confidence: conf, grade: legGrade({ unexplainedPct: u.pct, confidence: conf.level }) };
      }
      const confidenceBound = confidence({ reference, fee, impact: { source: "fit", confidenceCap: null }, recentTrades });
      out.push({ id: sw.id + (sw.legs.length > 1 ? `.${i + 1}` : ""), pool: leg.pool_name, side: leg.side, expected: leg, fill, median: med, fee, reference, totalCost, recentTrades, confidenceBound, impact, txHash: t.txHash, order: Number(t.id.split("_")[3]), sizeUsd: String(t.sizeUsd), ...mints.get(t.id)! });
    });
  }
  return out;
}

/** A PumpSwap pool's fee model from its saved accounts, and the swap's own fee from its saved transaction (app decoders). */
function pumpFixture(pool: string, side: "buy" | "sell") {
  const doc = json(join(RAW, spec.pools[pool].pumpswap!)) as {
    pool: { data_base64: string };
    fee_config: { data_base64: string };
    mint: { data_base64: string };
    transaction: { result: { meta: { innerInstructions: { instructions: { data: string }[] }[] } } };
  };
  const p = decodePumpSwapPool(b64(doc.pool.data_base64));
  const schedule = pumpFeeSchedule(p, decodePumpFeeConfig(b64(doc.fee_config.data_base64)));
  if (schedule.kind !== "tiers") throw new Error("hand-checked PumpSwap pools are tier pools");
  const mint = Buffer.from(doc.mint.data_base64, "base64");
  const model = { kind: "tiers" as const, tiers: schedule.tiers, quoteUnits: new D(schedule.quote === "SOL" ? 1e9 : 1e6), supply: new D(mint.readBigUInt64LE(36).toString()).div(new D(10).pow(mint[44])), estimated: false };
  const events = doc.transaction.result.meta.innerInstructions
    .flatMap((g) => g.instructions)
    .map((ix) => Buffer.from(base58Decode(ix.data)))
    .filter((raw) => raw.length > 16)
    .map((raw) => decodePumpSwapEvent(raw.subarray(8)))
    .filter((e) => e !== null && e.pool === pool && e.side === side);
  if (events.length < 1) throw new Error(`no ${side} event for ${pool}`);
  return { ...pumpSwapTradeFees(model), eventFeePct: events[0]!.feePct };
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

/**
 * The input `auditLeg` (src/engine/audit.ts) takes, for each hand-checked leg checked for
 * impact, built from the raw files only. The pool's trades are the 6-hour window (with
 * amounts) joined with the scan around the swap; a window row that is also in the scan is
 * kept once, as the scan's trade (which has its real id and hash).
 */
export function impactLegInputs(): { id: string; expected: ExpectedLeg; input: AuditLegInput }[] {
  const out: { id: string; expected: ExpectedLeg; input: AuditLegInput }[] = [];
  for (const sw of expected) {
    const swapSpec = spec.swaps.find((s) => s.id === sw.id)!;
    sw.legs.forEach((leg, i) => {
      if (!swapSpec.legs[i].impact) return;
      const scan = trades(leg.pool);
      const t = scan.find((x) => x.id === leg.trade_id)!;
      const key = (x: EngineTrade) => `${x.block}|${x.side}|${x.baseAmount}|${x.quoteAmount}`;
      const inScan = new Map<string, number>();
      for (const x of scan) inScan.set(key(x), (inScan.get(key(x)) ?? 0) + 1);
      const fromWindow = windowTrades(leg.pool).filter((x) => {
        const n = inScan.get(key(x)) ?? 0;
        if (n === 0) return true;
        inScan.set(key(x), n - 1);
        return false;
      });
      const rec = poolRecord(leg.pool);
      const raw = json(join(RAW, spec.pools[leg.pool].record));
      out.push({
        id: sw.id + (sw.legs.length > 1 ? `.${i + 1}` : ""),
        expected: leg,
        input: {
          trade: t,
          order: Number(t.id.split("_")[3]),
          ...mints.get(t.id)!,
          pool: {
            address: leg.pool,
            dex: rec.dex,
            program: poolProgram(leg.pool),
            reserveUsd: raw.response.data.attributes.reserve_in_usd,
            reserveAt: Math.floor(Date.parse(raw._meta.fetched_at) / 1000),
          },
          // PumpSwap (11 Dec 2026): the swap's fee from its event; window trades at their own tier.
          ...(spec.pools[leg.pool].pumpswap
            ? (() => {
                const pump = pumpFixture(leg.pool, t.side);
                return { fee: { feePct: pump.eventFeePct, feeSource: "onchain" as const, feeIsLowerBound: false, confidenceCap: null, label: null }, feeOf: pump.feeOf, feeNearBoundary: pump.nearBoundary };
              })()
            : { fee: poolFee({ dex: rec.dex, recordFeePct: rec.feePct, name: rec.name, onchain: onchainReading(leg.pool) }) }),
          poolTrades: [...window24Trades(leg.pool), ...fromWindow, ...scan],
          tradesFrom: tradesFrom(leg.pool),
          blockOrders,
          secondCandles: candles(swapSpec.candles, "second"),
          minuteCandles: candles(swapSpec.candles, "minute"),
        },
      });
    });
  }
  return out;
}

export { expected as expectedSwaps };
