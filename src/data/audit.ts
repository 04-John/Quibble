// The server audit flow (SPEC 6 "What happens during a wallet audit", 7.6, 7.7, 8): fetch the
// wallet's swaps, load each pool's trades from Postgres (fetching and storing what is not
// held), fill in block orders and candles when the engine asks, run the engine and save the
// result. One leg failing never fails the audit (SPEC 7.6). Timings are measured per step
// so the per-swap fit can be weighed against stored hourly fits.

import { and, desc, eq, gte, inArray, min, sql } from "drizzle-orm";
import { auditLeg, auditWallet, type AuditLegInput, type LegAudit } from "../engine/audit";
import { poolFee, type PoolFee } from "../engine/fee";
import type { Candle, EngineTrade } from "../engine/reference";
import { AuditResponse } from "../types/api";
import type { AuditedLeg } from "../types/api";
import {
  AUDIT_WINDOW_SECONDS,
  capLegs,
  joinTrades,
  mergeRanges,
  missingRanges,
  rangeFor,
  SAVED_AUDIT_SECONDS,
  toAuditedLeg,
  toAuditResponse,
  walletLeg,
  type Range,
} from "./audit-plan";
import { coingecko, type CoinGeckoClient, type WalletTrade } from "./coingecko";
import { toTradeRow } from "./collector";
import { db, insertTrades, schema, withDbTimeout, type TradeRow } from "./db";
import { engineTradesInPool } from "./fits";
import { decodePoolFee, feeConfigAddress } from "./onchain-fee";
import { feeFromName } from "./refresh";
import { getAccounts, getBlockSignatures } from "./rpc";

/** Milliseconds per step. Steps run one after another; inside a step, `sum` adds up work done in parallel. */
export interface AuditTimings {
  walletMs: number;
  poolsMs: number;
  tradesMs: number;
  tradesDbSumMs: number;
  tradesApiSumMs: number;
  legsMs: number;
  engineSumMs: number;
  rpcSumMs: number;
  candlesSumMs: number;
  saveMs: number;
  totalMs: number;
  walletPages: number;
  pools: number;
  untrackedPools: number;
  poolTrades: number;
  apiTradePages: number;
  blockLookups: number;
  candleCalls: number;
  trades24h: number;
  /** Fetched trades that could not be stored (the audit still used them). */
  storeFailures: number;
}

interface PoolRow {
  id: number;
  address: string;
  dex: string;
  name: string | null;
  baseMint: string;
  quoteMint: string;
  feePct: string | null;
  feeSource: string;
  feeIsLowerBound: boolean;
  reserveUsd: string | null;
  program: string | null;
  tracked: boolean;
  updatedAt: number;
}

interface PoolState {
  row: PoolRow;
  fee: PoolFee;
  /** The range the collector holds every trade for (tracked pools), else null. */
  stored: Range | null;
  trades: EngineTrade[][];
  loaded: Range[];
}

const nowMs = () => performance.now();

/** SPEC 4.4: the stored fee as `poolFee` would give it, so the leg gets the same caps and label. */
export function storedFee(row: Pick<PoolRow, "dex" | "name" | "feePct" | "feeSource" | "feeIsLowerBound">): PoolFee {
  const onchain =
    (row.feeSource === "onchain" || row.feeSource === "program-fixed") && row.feePct !== null
      ? { feePct: row.feePct, isLowerBound: row.feeIsLowerBound, source: row.feeSource as "onchain" | "program-fixed" }
      : null;
  return poolFee({ dex: row.dex, recordFeePct: row.feeSource === "pool" ? row.feePct : null, name: row.name, onchain });
}

/** A saved audit newer than 10 minutes (SPEC 7.7), or null. */
export async function savedAudit(wallet: string, now: number): Promise<AuditResponse | null> {
  const a = schema.audits;
  const [row] = await withDbTimeout("saved audit", () =>
    db().select().from(a).where(and(eq(a.wallet, wallet), gte(a.createdAt, now - SAVED_AUDIT_SECONDS))).orderBy(desc(a.createdAt)).limit(1),
  );
  if (!row) return null;
  const parsed = AuditResponse.safeParse({ ...(row.summary as object), legs: row.legs, fromSaved: true });
  return parsed.success ? parsed.data : null;
}

async function allWalletTrades(client: CoinGeckoClient, address: string, range: Range, t: AuditTimings): Promise<WalletTrade[]> {
  const out: WalletTrade[] = [];
  let cursor: string | null = null;
  do {
    const page = await client.walletTrades({ address, from: range.from, to: range.to, cursor });
    t.walletPages++;
    out.push(...page.trades);
    cursor = page.nextCursor ?? null;
  } while (cursor);
  return out;
}

const POOL_COLUMNS = {
  id: schema.pools.id,
  address: schema.pools.address,
  dex: schema.pools.dex,
  name: schema.pools.name,
  baseMint: schema.pools.baseMint,
  quoteMint: schema.pools.quoteMint,
  feePct: schema.pools.feePct,
  feeSource: schema.pools.feeSource,
  feeIsLowerBound: schema.pools.feeIsLowerBound,
  reserveUsd: schema.pools.reserveUsd,
  program: schema.pools.program,
  tracked: schema.pools.tracked,
  updatedAt: schema.pools.updatedAt,
};

/**
 * Save or refresh a pool the collector does not track (SPEC 6 step 4): its record (fee,
 * reserve, tokens) and its fee read on chain (SPEC 4.4 source 3), as for tracked pools.
 */
async function savePool(client: CoinGeckoClient, address: string, now: number): Promise<void> {
  const r = await client.pool({ address });
  const p = r.pool;
  const nameFee = feeFromName(p.name);
  let fee: { feePct: string | null; feeSource: "pool" | "name" | "onchain" | "unknown"; feeIsLowerBound: boolean } = p.feePct
    ? { feePct: p.feePct.toFixed(), feeSource: "pool", feeIsLowerBound: false }
    : nameFee
      ? { feePct: nameFee, feeSource: "name", feeIsLowerBound: false }
      : { feePct: null, feeSource: "unknown", feeIsLowerBound: false };
  let program: string | null = null;
  try {
    const [acc] = await getAccounts([address]);
    if (acc) {
      const cfgAddr = feeConfigAddress(acc.owner, acc.data);
      const cfg = cfgAddr ? ((await getAccounts([cfgAddr]))[0] ?? null) : null;
      const reading = decodePoolFee({ owner: acc.owner, data: acc.data, config: cfg?.data ?? null });
      program = reading.program;
      if (reading.ok && fee.feeSource === "unknown") fee = { feePct: reading.feePct.toFixed(), feeSource: "onchain", feeIsLowerBound: reading.feeIsLowerBound };
    }
  } catch {
    // No on-chain read: the fee stays as the record gives it, and the leg says so (SPEC 4.6).
  }
  const values = {
    address,
    dex: p.dex,
    name: p.name,
    baseMint: p.baseMint,
    quoteMint: p.quoteMint,
    ...fee,
    reserveUsd: p.reserveUsd?.toFixed() ?? null,
    program,
    updatedAt: now,
  };
  await withDbTimeout("save pool", () =>
    db().transaction(async (tx) => {
      await tx
        .insert(schema.pools)
        .values({ ...values, tracked: false })
        .onConflictDoUpdate({ target: schema.pools.address, set: values });
      if (r.tokens.length > 0) {
        await tx
          .insert(schema.tokens)
          .values(r.tokens.map((k) => ({ mint: k.mint, symbol: k.symbol, name: k.name, image: k.image, decimals: k.decimals })))
          .onConflictDoNothing();
      }
    }),
  );
}

/** Fetch a pool's trades in a range from trades/range (newest first, cursor pages), store them, and return them in the engine's shape. */
async function fetchTrades(client: CoinGeckoClient, row: PoolRow, range: Range, t: AuditTimings, onStoreError?: (pool: string | null, error: string) => void): Promise<EngineTrade[]> {
  const rows: TradeRow[] = [];
  let cursor: string | null = null;
  do {
    const page = await client.poolTradesRange({ pool: row.address, from: range.from, to: range.to, cursor });
    t.apiTradePages++;
    for (const tr of page.trades) {
      const r = toTradeRow(tr, row);
      if (r && r.timestamp >= range.from && r.timestamp <= range.to) rows.push(r);
    }
    cursor = page.nextCursor ?? null;
  } while (cursor);
  // Storing is a cache for later audits (SPEC 6 step 4): if the write fails, the trades in hand still serve this audit.
  try {
    await withDbTimeout("store fetched trades", () => insertTrades(rows));
  } catch (e) {
    t.storeFailures++;
    onStoreError?.(row.name, (e as Error).message.slice(0, 120));
  }
  return rows.map((r) => ({
    id: `${r.txHash}:${r.side}:${r.baseAmount.toFixed()}:${r.timestamp}`,
    txHash: r.txHash,
    block: r.blockNumber,
    timestamp: r.timestamp,
    side: r.side,
    baseAmount: r.baseAmount,
    quoteAmount: r.quoteAmount,
    sizeUsd: r.volumeUsd,
  }));
}

/** Make sure the pool's trades in `need` are held: from Postgres where the collector has them, from the API (then stored) elsewhere. */
async function load(client: CoinGeckoClient, pool: PoolState, need: Range, t: AuditTimings, onStoreError?: (pool: string | null, error: string) => void): Promise<void> {
  let gaps = [need];
  for (const have of pool.loaded) gaps = gaps.flatMap((g) => missingRanges(g, have));
  for (const gap of gaps) {
    const inDb = pool.stored && pool.stored.from <= gap.to && pool.stored.to >= gap.from ? { from: Math.max(gap.from, pool.stored.from), to: Math.min(gap.to, pool.stored.to) } : null;
    if (inDb) {
      const s = nowMs();
      pool.trades.push(await engineTradesInPool({ poolId: pool.row.id, from: inDb.from, to: inDb.to + 1 }));
      t.tradesDbSumMs += nowMs() - s;
    }
    for (const part of missingRanges(gap, inDb)) {
      const s = nowMs();
      pool.trades.push(await fetchTrades(client, pool.row, part, t, onStoreError));
      t.tradesApiSumMs += nowMs() - s;
    }
  }
  pool.loaded = mergeRanges([...pool.loaded, need]);
}

/** Run `fn` over `items`, at most `limit` at a time. */
async function eachLimited<T>(items: T[], limit: number, fn: (x: T) => Promise<void>): Promise<void> {
  let next = 0;
  await Promise.all(
    Array.from({ length: Math.min(limit, items.length) }, async () => {
      while (next < items.length) await fn(items[next++]);
    }),
  );
}

const toCandles = (list: { t: number; close: unknown }[]): Candle[] => list.map((c) => ({ start: c.t, close: c.close as Candle["close"] }));

/** At most this many fetch rounds per leg: a block order, candles of each kind and the 24-hour trades, with room to spare. */
const MAX_ROUNDS = 8;
/** Pools loaded at once: the shared CoinGecko limiter keeps the call rate in bounds. */
const POOL_CONCURRENCY = 4;

/**
 * SPEC 6: audit a wallet's last 30 days, save it and return it in the contract's shape. Throws
 * only when the wallet's own trades cannot be fetched; a pool or leg that fails is counted in
 * `notices.legsFailed`.
 */
export async function runAudit(a: {
  address: string;
  now: number;
  client?: CoinGeckoClient;
  /** Return each finished leg's engine input too (scripts/audit.ts times the fit with them). */
  keepInputs?: boolean;
  /** Called as each step ends (and for each pool and leg), with its duration, so a slow or stuck run shows where it is. */
  onStep?: (step: string, ms: number, detail?: Record<string, unknown>) => void;
}): Promise<{ response: AuditResponse; timings: AuditTimings; legs: LegAudit[]; inputs: AuditLegInput[] }> {
  const client = a.client ?? coingecko();
  const t0 = nowMs();
  const t: AuditTimings = {
    walletMs: 0, poolsMs: 0, tradesMs: 0, tradesDbSumMs: 0, tradesApiSumMs: 0, legsMs: 0, engineSumMs: 0, rpcSumMs: 0, candlesSumMs: 0, saveMs: 0, totalMs: 0,
    walletPages: 0, pools: 0, untrackedPools: 0, poolTrades: 0, apiTradePages: 0, blockLookups: 0, candleCalls: 0, trades24h: 0, storeFailures: 0,
  };
  const window = { from: a.now - AUDIT_WINDOW_SECONDS, to: a.now };
  const step = a.onStep ?? (() => {});
  const storeError = (pool: string | null, error: string) => step("store failed (trades still used)", 0, { pool, error });

  // 1. The wallet's swaps, one row per pool leg (SPEC 13), anomalous rows left out as the API does by default.
  let s = nowMs();
  const all = (await allWalletTrades(client, a.address, window, t)).filter((x) => !x.isAnomalous);
  const { legs: picked, legsFound, cappedAt } = capLegs(all);
  t.walletMs = nowMs() - s;
  step("wallet", t.walletMs, { pages: t.walletPages, trades: all.length, legsFound, legsPicked: picked.length, cappedAt });

  // 2. The pools: stored rows, and a record and on-chain fee for pools seen for the first time.
  s = nowMs();
  const addresses = [...new Set(picked.map((x) => x.poolAddress))];
  const p = schema.pools;
  const readRows = () => withDbTimeout("audit pools", () => db().select(POOL_COLUMNS).from(p).where(inArray(p.address, addresses)));
  let rows: PoolRow[] = addresses.length ? await readRows() : [];
  const stale = addresses.filter((ad) => {
    const r = rows.find((x) => x.address === ad);
    return !r || (!r.tracked && r.updatedAt < a.now - 3600);
  });
  const failedPools = new Set<string>();
  await eachLimited(stale, POOL_CONCURRENCY, async (ad) => {
    try {
      await savePool(client, ad, a.now);
    } catch {
      if (!rows.some((x) => x.address === ad)) failedPools.add(ad);
    }
  });
  if (stale.length) rows = await readRows();
  t.untrackedPools = rows.filter((r) => !r.tracked).length;
  const positions = new Map(
    (rows.some((r) => r.tracked)
      ? await withDbTimeout("collector positions", () =>
          db()
            .select({ address: schema.collectorState.poolAddress, last: schema.collectorState.lastTimestamp })
            .from(schema.collectorState)
            .where(inArray(schema.collectorState.poolAddress, rows.filter((r) => r.tracked).map((r) => r.address))),
        )
      : []
    ).map((r) => [r.address, r.last]),
  );
  const pools = new Map<string, PoolState>();
  for (const row of rows) {
    let stored: Range | null = null;
    const last = positions.get(row.address);
    if (row.tracked && last != null) {
      const [first] = await withDbTimeout("first stored trade", () => db().select({ ts: min(schema.trades.timestamp) }).from(schema.trades).where(eq(schema.trades.poolId, row.id)));
      if (first?.ts != null) stored = { from: first.ts, to: last };
    }
    pools.set(row.address, { row, fee: storedFee(row), stored, trades: [], loaded: [] });
  }
  const mints = [...new Set(rows.flatMap((r) => [r.baseMint, r.quoteMint]))];
  const symbols = new Map(
    (mints.length ? await withDbTimeout("token symbols", () => db().select({ mint: schema.tokens.mint, symbol: schema.tokens.symbol }).from(schema.tokens).where(inArray(schema.tokens.mint, mints))) : []).map((r) => [r.mint, r.symbol]),
  );
  t.pools = pools.size;
  t.poolsMs = nowMs() - s;
  step("pools", t.poolsMs, { pools: t.pools, newOrRefreshed: stale.length, untracked: t.untrackedPools, failed: failedPools.size });

  // 3. Each leg in its pool's terms; then each pool's trades around its legs.
  let legsFailed = 0;
  const legs: { w: WalletTrade; leg: NonNullable<ReturnType<typeof walletLeg>>; pool: PoolState }[] = [];
  for (const w of picked) {
    const pool = pools.get(w.poolAddress);
    const leg = pool && !failedPools.has(w.poolAddress) ? walletLeg(w, pool.row) : null;
    if (!pool || !leg) {
      legsFailed++;
      continue;
    }
    legs.push({ w, leg, pool });
  }
  s = nowMs();
  const failedLoads = new Set<PoolState>();
  await eachLimited([...pools.values()], POOL_CONCURRENCY, async (pool) => {
    const mine = legs.filter((l) => l.pool === pool);
    const ps = nowMs();
    const pages = t.apiTradePages;
    try {
      for (const r of mergeRanges(mine.map((l) => rangeFor(l.leg.trade.timestamp, a.now)))) await load(client, pool, r, t, storeError);
      step("pool trades", nowMs() - ps, { pool: pool.row.name, tracked: pool.row.tracked, legs: mine.length, trades: pool.trades.reduce((n, x) => n + x.length, 0), apiPagesSoFar: t.apiTradePages - pages });
    } catch (e) {
      failedLoads.add(pool);
      step("pool trades failed", nowMs() - ps, { pool: pool.row.name, error: (e as Error).message });
    }
  });
  t.tradesMs = nowMs() - s;
  step("trades", t.tradesMs, { dbSumMs: Math.round(t.tradesDbSumMs), apiSumMs: Math.round(t.tradesApiSumMs), apiPages: t.apiTradePages });

  // 4. The engine, leg by leg, fetching what it asks for (SPEC 4.2 block order and candles, 4.4 the 24-hour window).
  s = nowMs();
  const blocks = new Map<number, string[] | null>();
  const done: LegAudit[] = [];
  const inputs: AuditLegInput[] = [];
  const legPools = new Map<string, PoolState>();
  for (const l of legs) {
    if (failedLoads.has(l.pool)) {
      legsFailed++;
      continue;
    }
    const pool = l.pool;
    const T = l.leg.trade.timestamp;
    const walletInPool = legs.filter((x) => x.pool === pool).map((x) => x.leg.trade);
    const input: AuditLegInput = {
      ...l.leg,
      pool: { address: pool.row.address, dex: pool.row.dex, program: pool.row.program, reserveUsd: pool.row.reserveUsd, reserveAt: pool.row.reserveUsd === null ? null : pool.row.updatedAt },
      fee: pool.fee,
      poolTrades: joinTrades(pool.trades, walletInPool),
      tradesFrom: pool.loaded.find((r) => r.from <= T && T <= r.to)!.from,
      blockOrders: {},
    };
    try {
      let result: ReturnType<typeof auditLeg> | null = null;
      for (let round = 0; round < MAX_ROUNDS; round++) {
        const e = nowMs();
        result = auditLeg(input);
        t.engineSumMs += nowMs() - e;
        if (result.kind === "done") break;
        const need = result.need;
        const f = nowMs();
        if (need.kind === "need_block_order") {
          if (!blocks.has(need.block)) {
            blocks.set(need.block, await getBlockSignatures(need.block));
            t.blockLookups++;
          }
          input.blockOrders = { ...input.blockOrders, [need.block]: blocks.get(need.block)! };
          t.rpcSumMs += nowMs() - f;
        } else if (need.kind === "need_second_candles") {
          input.secondCandles = toCandles(await client.poolOhlcv({ pool: pool.row.address, timeframe: "second", beforeTimestamp: T - 1, limit: 5 }));
          t.candleCalls++;
          t.candlesSumMs += nowMs() - f;
        } else if (need.kind === "need_minute_candles") {
          input.minuteCandles = toCandles(await client.poolOhlcv({ pool: pool.row.address, timeframe: "minute", beforeTimestamp: T - 60, limit: 5 }));
          t.candleCalls++;
          t.candlesSumMs += nowMs() - f;
        } else {
          await load(client, pool, { from: need.from, to: input.tradesFrom - 1 }, t, storeError);
          t.trades24h++;
          input.poolTrades = joinTrades(pool.trades, walletInPool);
          input.tradesFrom = pool.loaded.find((r) => r.from <= T && T <= r.to)!.from;
        }
      }
      if (!result || result.kind !== "done") throw new Error("leg still needs data");
      done.push(result.leg);
      step("leg", 0, { n: done.length, of: legs.length, pool: pool.row.name, confidence: result.leg.confidence.level, impact: result.leg.impact.source });
      legPools.set(result.leg.tradeId, pool);
      if (a.keepInputs) inputs.push(input);
    } catch (e) {
      legsFailed++;
      step("leg failed", 0, { pool: pool.row.name, error: (e as Error).message });
    }
  }
  t.poolTrades = [...pools.values()].reduce((n, p) => n + p.trades.reduce((m, x) => m + x.length, 0), 0);
  t.legsMs = nowMs() - s;
  step("legs", t.legsMs, { done: done.length, failed: legsFailed, engineSumMs: Math.round(t.engineSumMs), rpcSumMs: Math.round(t.rpcSumMs), candlesSumMs: Math.round(t.candlesSumMs) });

  // 5. Newest first, legs of a transaction in their order; then the swaps and summary, checked against the contract, and saved.
  done.sort((x, y) => y.timestamp - x.timestamp || (x.txHash < y.txHash ? -1 : x.txHash > y.txHash ? 1 : 0) || x.order - y.order);
  const auditedLegs: AuditedLeg[] = done.map((leg) => toAuditedLeg(leg, legPools.get(leg.tradeId)!.row, symbols));
  const response = AuditResponse.parse(
    toAuditResponse({ wallet: a.address, window, createdAt: a.now, audit: auditWallet({ legs: done }), legs: auditedLegs, legsFailed, legsFound, cappedAt }),
  );
  s = nowMs();
  const { legs: savedLegs, ...rest } = response;
  await withDbTimeout("save audit", () =>
    db()
      .insert(schema.audits)
      .values({ wallet: a.address, createdAt: a.now, windowStart: window.from, windowEnd: window.to, summary: rest, legs: savedLegs })
      .onConflictDoUpdate({ target: [schema.audits.wallet, schema.audits.createdAt], set: { summary: sql`excluded.summary`, legs: sql`excluded.legs` } }),
  );
  t.saveMs = nowMs() - s;
  step("save", t.saveMs);
  t.totalMs = nowMs() - t0;
  return { response, timings: t, legs: done, inputs };
}
