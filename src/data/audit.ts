// The server audit flow (SPEC 6 "What happens during a wallet audit", 7.6, 7.7, 8): fetch the
// wallet's swaps, load each pool's trades (stored trades first, CoinGecko for the rest), fill
// in block orders and candles when the engine asks, run the engine and save the result. One leg
// failing never fails the audit (SPEC 7.6).
//
// Speed (owner, 9 Dec 2026: a typical audit under 60 s, worst case under 3 minutes): wallet
// paging stops once the 100 most recent legs are settled; pool records come 30 a call and their
// on-chain fees in one RPC batch; each leg's trade window is fetched in parallel slices up to the
// shared rate limit; fetched trades are written one transaction per pool, in the background;
// legs are measured several at a time. Progress is reported for screen 04's live count.

import { and, desc, eq, gte, inArray, sql } from "drizzle-orm";
import { auditLeg, auditWallet, type AuditLegInput, type LegAudit } from "../engine/audit";
import { poolFee, type PoolFee } from "../engine/fee";
import type { Candle, EngineTrade } from "../engine/reference";
import { tradeCostCache, type TradeCostCache } from "../engine/tradecost";
import { concurrency, eachLimited, serial } from "../lib/concurrency";
import { withDeadline } from "../lib/deadline";
import { errorText } from "../lib/error-text";
import { AuditResponse, type AuditedLeg, type AuditStep } from "../types/api";
import {
  AUDIT_WINDOW_SECONDS,
  capLegs,
  joinTrades,
  mergeRanges,
  missingRanges,
  rangeFor,
  SAVED_AUDIT_SECONDS,
  slicesAfterFirstPage,
  toAuditedLeg,
  toAuditResponse,
  tradeKey,
  walletLeg,
  legWindowTrades,
  type Range,
} from "./audit-plan";
import { coingecko, POOLS_PER_MULTI, type CoinGeckoClient, type Pool, type TokenMeta, type WalletTrade } from "./coingecko";
import { toTradeRow } from "./collector";
import { db, insertTrades, schema, withDbTimeout, type TradeRow } from "./db";
import { engineTradesInPool } from "./fits";
import { decodePoolFee, feeConfigAddress } from "./onchain-fee";
import { feeFromName } from "./refresh";
import { getAccounts, getBlockSignatures } from "./rpc";

/** CoinGecko requests in flight at once; the shared limiter (420 a minute, SPEC 7.6) still sets the rate. */
export const API_CONCURRENCY = 12;
/** Database reads in flight at once (the pool holds 5 connections; one is left for writes). */
const DB_CONCURRENCY = 4;
/** Legs measured at once: their candle and block lookups overlap. */
const LEG_CONCURRENCY = 8;
/** At most this many fetch rounds per leg: a block order, candles of each kind and the 24-hour trades, with room to spare. */
const MAX_ROUNDS = 8;
/**
 * CoinGecko ranges end this long before now: a range ending at the current second is refused
 * ("to/from cannot be in the future") whenever its clock is a moment behind ours. Swaps of the last
 * minute appear in the next audit; the API indexes them with a delay anyway.
 */
export const API_CLOCK_MARGIN_SECONDS = 60;
/**
 * Trades stop being fetched after this long, so the worst case finishes inside 3 minutes (owner,
 * 9 Dec 2026), well inside the 300 s function limit: about 150 s of fetching, then measuring and saving.
 */
export const AUDIT_DEADLINE_MS = 150_000;
/**
 * No leg starts a new request (candles, block order, more trades) after this long: legs still waiting
 * fail, and the report is saved well inside the 300 s function limit (Vercel Hobby).
 */
export const AUDIT_HARD_DEADLINE_MS = 240_000;
/** A leg still unfinished this long after the hard deadline fails, whatever it waits on: the report is saved inside 300 s. */
export const LEG_GRACE_MS = 30_000;
/** Thrown when the audit passes its deadline: the pools still loading are counted as failed legs. */
export class AuditDeadlineError extends Error {
  constructor() {
    super("audit deadline passed");
    this.name = "AuditDeadlineError";
  }
}
/** An untracked pool's record is refreshed when older than this (fee, reserve, SPEC 7.7). */
const POOL_RECORD_MAX_AGE = 3600;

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
  rankMs: number;
  saveMs: number;
  /** Until the report was saved: what the visitor waits for. Background trade writes come after. */
  totalMs: number;
  /** Background writes of fetched trades, after the report was saved. */
  writesMs: number;
  walletPages: number;
  pools: number;
  untrackedPools: number;
  poolRecordCalls: number;
  poolTrades: number;
  apiTradePages: number;
  blockLookups: number;
  candleCalls: number;
  trades24h: number;
  /** Legs that needed the trades to T + 2 h (fewer than 10 peers within 30 minutes). */
  tradesAfter: number;
  /** Pools whose fetched trades could not be stored (the audit still used them). */
  storeFailures: number;
}

/** What screen 04 shows while the audit runs (AuditJob in the contract). */
export interface AuditProgress {
  step: AuditStep;
  legsFound: number | null;
  moreSwaps: boolean;
  pools: number | null;
  legsDone: number;
  /** Legs measured so far, newest first. */
  legs: AuditedLeg[];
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
  /** Fetched rows not yet written. */
  unsaved: TradeRow[];
  /** The wallet's own legs in this pool, which replace their stored copies. */
  walletLegs: EngineTrade[];
  /** The pool's trades joined for the engine; cleared when more are loaded. */
  joined: EngineTrade[] | null;
  /** Loads of more trades for this pool (the 24-hour window) run one at a time. */
  lock: ReturnType<typeof serial>;
  /** Stored-trade costs shared by this pool's legs (owner, 10 Dec 2026); exact, see `TradeCostCache`. */
  costCache: TradeCostCache;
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
export async function savedAudit(wallet: string, now: number, maxAgeSeconds: number | null = SAVED_AUDIT_SECONDS): Promise<AuditResponse | null> {
  const a = schema.audits;
  const fresh = maxAgeSeconds === null ? eq(a.wallet, wallet) : and(eq(a.wallet, wallet), gte(a.createdAt, now - maxAgeSeconds));
  const [row] = await withDbTimeout("saved audit", () => db().select().from(a).where(fresh).orderBy(desc(a.createdAt)).limit(1));
  if (!row) return null;
  const parsed = AuditResponse.safeParse({ ...(row.summary as object), legs: row.legs, fromSaved: true });
  return parsed.success ? parsed.data : null;
}

/** The wallet's swaps, newest first, until the 100 most recent legs are settled (owner, 9 Dec 2026) or the 30 days end. */
async function walletTrades(client: CoinGeckoClient, address: string, range: Range, t: AuditTimings): Promise<{ legs: WalletTrade[]; moreSwaps: boolean }> {
  const all: WalletTrade[] = [];
  let cursor: string | null = null;
  do {
    const page = await client.walletTrades({ address, from: range.from, to: range.to, cursor });
    t.walletPages++;
    all.push(...page.trades.filter((x) => !x.isAnomalous));
    cursor = page.nextCursor ?? null;
    if (capLegs(all).settled) break;
  } while (cursor);
  const { legs, capped } = capLegs(all);
  return { legs, moreSwaps: capped };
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
 * Save or refresh pools the collector does not track (SPEC 6 step 4): records 30 a call, every
 * pool account and fee config read in one RPC batch each (SPEC 4.4 source 3), and all written in
 * one transaction. Returns the addresses whose record could not be fetched.
 */
async function savePools(client: CoinGeckoClient, addresses: string[], now: number, t: AuditTimings): Promise<Set<string>> {
  const records = new Map<string, Pool>();
  const tokens = new Map<string, TokenMeta>();
  const chunks: string[][] = [];
  for (let i = 0; i < addresses.length; i += POOLS_PER_MULTI) chunks.push(addresses.slice(i, i + POOLS_PER_MULTI));
  await eachLimited(chunks, API_CONCURRENCY, async (chunk) => {
    try {
      const r = await client.poolsMulti({ addresses: chunk });
      t.poolRecordCalls++;
      for (const p of r.pools) records.set(p.address, p);
      for (const k of r.tokens) tokens.set(k.mint, k);
    } catch {
      // These pools stay unsaved; their legs are counted as failed.
    }
  });
  const found = addresses.filter((a) => records.has(a));

  // On-chain fees: the pool accounts in one batch, then their fee configs in one more.
  const onchain = new Map<string, { program: string | null; fee: { feePct: string; isLowerBound: boolean } | null }>();
  try {
    const accounts = await getAccounts(found);
    const cfgOf = new Map<string, string>();
    accounts.forEach((acc, i) => {
      const c = acc ? feeConfigAddress(acc.owner, acc.data) : null;
      if (c) cfgOf.set(found[i], c);
    });
    const cfgAddrs = [...new Set(cfgOf.values())];
    const cfgs = new Map((cfgAddrs.length ? await getAccounts(cfgAddrs) : []).map((a, i) => [cfgAddrs[i], a]));
    accounts.forEach((acc, i) => {
      if (!acc) return;
      const cfg = cfgOf.has(found[i]) ? (cfgs.get(cfgOf.get(found[i])!) ?? null) : null;
      const r = decodePoolFee({ owner: acc.owner, data: acc.data, config: cfg?.data ?? null });
      onchain.set(found[i], { program: r.program, fee: r.ok ? { feePct: r.feePct.toFixed(), isLowerBound: r.feeIsLowerBound } : null });
    });
  } catch {
    // No on-chain read: each fee stays as the record gives it, and the leg says so (SPEC 4.6).
  }

  const values = found.map((address) => {
    const p = records.get(address)!;
    const nameFee = feeFromName(p.name);
    const chain = onchain.get(address);
    const fee = p.feePct
      ? { feePct: p.feePct.toFixed(), feeSource: "pool" as const, feeIsLowerBound: false }
      : nameFee
        ? { feePct: nameFee, feeSource: "name" as const, feeIsLowerBound: false }
        : chain?.fee
          ? { feePct: chain.fee.feePct, feeSource: "onchain" as const, feeIsLowerBound: chain.fee.isLowerBound }
          : { feePct: null, feeSource: "unknown" as const, feeIsLowerBound: false };
    return { address, dex: p.dex, name: p.name, baseMint: p.baseMint, quoteMint: p.quoteMint, ...fee, reserveUsd: p.reserveUsd?.toFixed() ?? null, program: chain?.program ?? null, updatedAt: now, tracked: false };
  });
  if (values.length) {
    const ex = (c: string) => sql.raw(`excluded.${c}`);
    await withDbTimeout("save pools", () =>
      db().transaction(async (tx) => {
        await tx
          .insert(schema.pools)
          .values(values)
          .onConflictDoUpdate({
            target: schema.pools.address,
            // A pool the collector tracks keeps its own fee and tracking fields.
            set: { name: ex("name"), reserveUsd: ex("reserve_usd"), updatedAt: ex("updated_at"), feePct: ex("fee_pct"), feeSource: ex("fee_source"), feeIsLowerBound: ex("fee_is_lower_bound"), program: sql`coalesce(excluded.program, pools.program)` },
            setWhere: sql`not pools.tracked`,
          });
        if (tokens.size) {
          await tx
            .insert(schema.tokens)
            .values([...tokens.values()].map((k) => ({ mint: k.mint, symbol: k.symbol, name: k.name, image: k.image, decimals: k.decimals })))
            .onConflictDoNothing();
        }
      }),
    );
  }
  return new Set(addresses.filter((a) => !records.has(a)));
}

const toEngine = (r: TradeRow): EngineTrade => ({
  id: `${r.txHash}:${r.side}:${r.baseAmount.toFixed()}:${r.timestamp}`,
  txHash: r.txHash,
  block: r.blockNumber,
  timestamp: r.timestamp,
  side: r.side,
  baseAmount: r.baseAmount,
  quoteAmount: r.quoteAmount,
  sizeUsd: r.volumeUsd,
});

/**
 * A pool's trades in a range from trades/range. The first page comes newest first; if more follow,
 * the cursor is followed, unless the rest is expected to need more than 12 pages: then it is split
 * into slices of about 12 pages fetched in parallel, each following its own cursor.
 */
async function fetchRange(client: CoinGeckoClient, api: ReturnType<typeof concurrency>, row: PoolRow, range: Range, t: AuditTimings, deadline: number): Promise<TradeRow[]> {
  const call = <T>(fn: () => Promise<T>) =>
    api(() => {
      if (Date.now() > deadline) throw new AuditDeadlineError();
      return fn();
    });
  const rows: TradeRow[] = [];
  const keep = (trades: Parameters<typeof toTradeRow>[0][]) => {
    for (const tr of trades) {
      const r = toTradeRow(tr, row);
      if (r && r.timestamp >= range.from && r.timestamp <= range.to) rows.push(r);
    }
  };
  const first = await call(() => client.poolTradesRange({ pool: row.address, from: range.from, to: range.to }));
  t.apiTradePages++;
  keep(first.trades);
  if (!first.nextCursor || first.trades.length === 0) return rows;
  const oldest = Math.min(...first.trades.map((x) => x.timestamp));
  const slices = range.from < range.to && oldest < range.to ? slicesAfterFirstPage(range, oldest) : [];
  if (slices.length <= 1) {
    // Follow the cursor: every page full, no call wasted.
    let cursor: string | null = first.nextCursor;
    while (cursor) {
      const c: string = cursor;
      const page = await call(() => client.poolTradesRange({ pool: row.address, from: range.from, to: range.to, cursor: c }));
      t.apiTradePages++;
      keep(page.trades);
      // An empty page, or one that repeats the cursor, ends the range: never ask again forever.
      cursor = page.trades.length > 0 && page.nextCursor && page.nextCursor !== c ? page.nextCursor : null;
    }
    return rows;
  }
  const parts = await Promise.all(slices.map((x) => fetchRange(client, api, row, x, t, deadline)));
  for (const p of parts) rows.push(...p);
  return rows;
}

/** Make sure the pool's trades in `need` are held: stored trades where the collector has them, CoinGecko for the rest (written later). */
async function load(client: CoinGeckoClient, api: ReturnType<typeof concurrency>, dbRead: ReturnType<typeof concurrency>, pool: PoolState, need: Range, t: AuditTimings, deadline: number): Promise<void> {
  let gaps = [need];
  for (const have of pool.loaded) gaps = gaps.flatMap((g) => missingRanges(g, have));
  await Promise.all(
    gaps.flatMap((gap) => {
      const inDb = pool.stored && pool.stored.from <= gap.to && pool.stored.to >= gap.from ? { from: Math.max(gap.from, pool.stored.from), to: Math.min(gap.to, pool.stored.to) } : null;
      const jobs: Promise<void>[] = [];
      if (inDb) {
        jobs.push(
          dbRead(async () => {
            const s = nowMs();
            // A large stored range may take a while over a slow link: it may run to the deadline, which
            // also ends a hung socket (a fixed 60 s limit failed whole busy pools from a home connection).
            pool.trades.push(await engineTradesInPool({ poolId: pool.row.id, from: inDb.from, to: inDb.to + 1, timeoutMs: Math.max(5_000, deadline - Date.now()) }));
            t.tradesDbSumMs += nowMs() - s;
          }),
        );
      }
      for (const part of missingRanges(gap, inDb)) {
        jobs.push(
          (async () => {
            const s = nowMs();
            const rows = await fetchRange(client, api, pool.row, part, t, deadline);
            t.tradesApiSumMs += nowMs() - s;
            pool.unsaved.push(...rows);
            pool.trades.push(rows.map(toEngine));
          })(),
        );
      }
      return jobs;
    }),
  );
  pool.loaded = mergeRanges([...pool.loaded, need]);
  pool.joined = null;
}

/** Write a pool's fetched trades in one transaction (SPEC 6 step 4). A failure only costs the cache. */
async function writePool(pool: PoolState, t: AuditTimings): Promise<void> {
  if (!pool.unsaved.length) return;
  const byKey = new Map<string, TradeRow>();
  for (const r of pool.unsaved) byKey.set(tradeKey({ txHash: r.txHash, side: r.side, baseAmount: r.baseAmount, timestamp: r.timestamp }), r);
  pool.unsaved = [];
  try {
    await withDbTimeout("store fetched trades", () => db().transaction((tx) => insertTrades([...byKey.values()], tx)), 120_000);
  } catch {
    t.storeFailures++;
  }
}

const toCandles = (list: { t: number; close: unknown }[]): Candle[] => list.map((c) => ({ start: c.t, close: c.close as Candle["close"] }));

/**
 * SPEC 6: audit a wallet's last 30 days, save it and return it in the contract's shape. Throws
 * only when the wallet's own trades cannot be fetched; a pool or leg that fails is counted in
 * `notices.legsFailed`. `writes` settles when the fetched trades are stored: await it before the
 * process ends, after telling the visitor the report is ready.
 */
export async function runAudit(a: {
  address: string;
  now: number;
  client?: CoinGeckoClient;
  /** Return each finished leg's engine input too (scripts/audit.ts times the fit with them). */
  keepInputs?: boolean;
  /** Called as each step ends, with its duration, so a slow or stuck run shows where it is. */
  onStep?: (step: string, ms: number, detail?: Record<string, unknown>) => void;
  /** Called whenever screen 04's figures change. */
  onProgress?: (p: AuditProgress) => void;
  /**
   * Stop fetching trades after this long (ms from the start): pools still loading become failed legs
   * (SPEC 8 "Some legs failed"), and the report is built from the rest. Keeps the job inside the
   * function's time limit. Default `AUDIT_DEADLINE_MS`.
   */
  deadlineMs?: number;
}): Promise<{ response: AuditResponse; timings: AuditTimings; legs: LegAudit[]; inputs: AuditLegInput[]; writes: Promise<void> }> {
  const client = a.client ?? coingecko();
  const api = concurrency(API_CONCURRENCY);
  const dbRead = concurrency(DB_CONCURRENCY);
  const t0 = nowMs();
  const deadline = Date.now() + (a.deadlineMs ?? AUDIT_DEADLINE_MS);
  const hardDeadline = Date.now() + Math.max(a.deadlineMs ?? AUDIT_DEADLINE_MS, AUDIT_HARD_DEADLINE_MS);
  const t: AuditTimings = {
    walletMs: 0, poolsMs: 0, tradesMs: 0, tradesDbSumMs: 0, tradesApiSumMs: 0, legsMs: 0, engineSumMs: 0, rpcSumMs: 0, candlesSumMs: 0, rankMs: 0, saveMs: 0, totalMs: 0, writesMs: 0,
    walletPages: 0, pools: 0, untrackedPools: 0, poolRecordCalls: 0, poolTrades: 0, apiTradePages: 0, blockLookups: 0, candleCalls: 0, trades24h: 0, tradesAfter: 0, storeFailures: 0,
  };
  const step = a.onStep ?? (() => {});
  const progress: AuditProgress = { step: "find_swaps", legsFound: null, moreSwaps: false, pools: null, legsDone: 0, legs: [] };
  const report = () => a.onProgress?.({ ...progress, legs: [...progress.legs] });
  report();
  // The latest time any CoinGecko range may reach.
  const apiNow = a.now - API_CLOCK_MARGIN_SECONDS;
  const window = { from: apiNow - AUDIT_WINDOW_SECONDS, to: apiNow };

  // 1. The wallet's swaps, one row per pool leg (SPEC 13).
  let s = nowMs();
  const { legs: picked, moreSwaps } = await walletTrades(client, a.address, window, t);
  t.walletMs = nowMs() - s;
  step("wallet", t.walletMs, { pages: t.walletPages, legs: picked.length, moreSwaps });
  Object.assign(progress, { step: "load_trades", legsFound: picked.length, moreSwaps });
  report();

  // 2. The pools: stored rows; records and on-chain fees for pools new or stale.
  s = nowMs();
  const addresses = [...new Set(picked.map((x) => x.poolAddress))];
  progress.pools = addresses.length;
  report();
  const p = schema.pools;
  const readRows = () => withDbTimeout("audit pools", () => db().select(POOL_COLUMNS).from(p).where(inArray(p.address, addresses)));
  let rows: PoolRow[] = addresses.length ? await readRows() : [];
  const stale = addresses.filter((ad) => {
    const r = rows.find((x) => x.address === ad);
    return !r || (!r.tracked && r.updatedAt < a.now - POOL_RECORD_MAX_AGE);
  });
  const notFetched = stale.length ? await savePools(client, stale, a.now, t) : new Set<string>();
  if (stale.length) rows = await readRows();
  const failedPools = new Set([...notFetched].filter((ad) => !rows.some((x) => x.address === ad)));
  t.untrackedPools = rows.filter((r) => !r.tracked).length;
  const tracked = rows.filter((r) => r.tracked);
  const storedRanges = new Map<string, Range>();
  if (tracked.length) {
    // Every trade from the first stored one up to the collector's position is held. One query, each
    // pool's first trade found by its index (a lateral subquery, not a scan).
    const ids = sql.join(tracked.map((r) => sql`${r.id}`), sql`, `);
    const held = await withDbTimeout("stored ranges", () =>
      db().execute<{ address: string; first: number | null; last: number | null }>(
        sql`select p.address, (select min(t.timestamp) from trades t where t.pool_id = p.id) as first, s.last_timestamp as last
            from pools p join collector_state s on s.pool_address = p.address where p.id in (${ids})`,
      ),
    );
    for (const h of held) if (h.first != null && h.last != null) storedRanges.set(h.address, { from: Number(h.first), to: Number(h.last) });
  }
  const pools = new Map<string, PoolState>();
  for (const row of rows) {
    pools.set(row.address, { row, fee: storedFee(row), stored: storedRanges.get(row.address) ?? null, trades: [], loaded: [], unsaved: [], walletLegs: [], joined: null, lock: serial(), costCache: tradeCostCache() });
  }
  const mints = [...new Set(rows.flatMap((r) => [r.baseMint, r.quoteMint]))];
  const symbols = new Map(
    (mints.length ? await withDbTimeout("token symbols", () => db().select({ mint: schema.tokens.mint, symbol: schema.tokens.symbol }).from(schema.tokens).where(inArray(schema.tokens.mint, mints))) : []).map((r) => [r.mint, r.symbol]),
  );
  t.pools = pools.size;
  t.poolsMs = nowMs() - s;
  step("pools", t.poolsMs, { pools: t.pools, newOrStale: stale.length, recordCalls: t.poolRecordCalls, untracked: t.untrackedPools, failed: failedPools.size });

  // 3. Each leg in its pool's terms; then each pool's trades around its legs, all pools at once.
  let legsFailed = 0;
  const legs: { leg: NonNullable<ReturnType<typeof walletLeg>>; pool: PoolState }[] = [];
  for (const w of picked) {
    const pool = pools.get(w.poolAddress);
    const leg = pool && !failedPools.has(w.poolAddress) ? walletLeg(w, pool.row) : null;
    if (!pool || !leg) {
      legsFailed++;
      step("leg failed", 0, { pool: pool?.row.name ?? w.poolAddress, error: !pool || failedPools.has(w.poolAddress) ? "pool record not loaded" : "swap not in the pool's tokens" });
      continue;
    }
    pool.walletLegs.push(leg.trade);
    legs.push({ leg, pool });
  }
  progress.legsDone = legsFailed;
  report();
  s = nowMs();
  const failedLoads = new Set<PoolState>();
  // Pools with fetched trades to write; the writes start once the report is saved, so they never hold up a read.
  const toWrite = new Set<PoolState>();
  await Promise.all(
    [...pools.values()].map(async (pool) => {
      if (!pool.walletLegs.length) return;
      const ps = nowMs();
      try {
        // The deadline holds for stored trades too, and for a request that never settles.
        await withDeadline(
          Promise.all(mergeRanges(pool.walletLegs.map((l) => rangeFor(l.timestamp, apiNow))).map((r) => load(client, api, dbRead, pool, r, t, deadline))),
          deadline,
          () => new AuditDeadlineError(),
        );
        toWrite.add(pool);
        step("pool trades", nowMs() - ps, { pool: pool.row.name, tracked: pool.row.tracked, legs: pool.walletLegs.length, ranges: pool.loaded.length, trades: pool.trades.reduce((n, x) => n + x.length, 0), apiPagesSoFar: t.apiTradePages });
      } catch (e) {
        failedLoads.add(pool);
        step("pool trades failed", nowMs() - ps, { pool: pool.row.name, error: errorText(e) });
      }
    }),
  );
  t.tradesMs = nowMs() - s;
  step("trades", t.tradesMs, { dbSumMs: Math.round(t.tradesDbSumMs), apiSumMs: Math.round(t.tradesApiSumMs), apiPages: t.apiTradePages });
  progress.step = "measure";
  report();

  // 4. The engine, several legs at a time, fetching what each asks for (SPEC 4.2 block order and candles, 4.4 the 24-hour window).
  s = nowMs();
  const blocks = new Map<number, Promise<string[] | null>>();
  const done: { leg: LegAudit; pool: PoolState }[] = [];
  const inputs: AuditLegInput[] = [];
  const joined = (pool: PoolState) => (pool.joined ??= joinTrades(pool.trades, pool.walletLegs));
  // Each leg gets only the trades its engine pass can look at (T − 24 h − 60 s to T + 2 h).
  const legTrades = (pool: PoolState, T: number) => legWindowTrades(joined(pool), T);
  const loadedAround = (pool: PoolState, T: number) => pool.loaded.find((r) => r.from <= T && T <= r.to)!;
  const fromFor = (pool: PoolState, T: number) => loadedAround(pool, T).from;
  // Held up to now means complete: nothing later exists yet (the engine then asks for nothing after).
  const toFor = (pool: PoolState, T: number) => (loadedAround(pool, T).to >= apiNow ? undefined : loadedAround(pool, T).to);
  await eachLimited(legs, LEG_CONCURRENCY, async ({ leg, pool }) => {
    if (failedLoads.has(pool)) {
      legsFailed++;
      progress.legsDone++;
      report();
      return;
    }
    const T = leg.trade.timestamp;
    const input: AuditLegInput = {
      ...leg,
      pool: { address: pool.row.address, dex: pool.row.dex, program: pool.row.program, reserveUsd: pool.row.reserveUsd, reserveAt: pool.row.reserveUsd === null ? null : pool.row.updatedAt },
      fee: pool.fee,
      costCache: pool.costCache,
      poolTrades: legTrades(pool, T),
      tradesFrom: fromFor(pool, T),
      tradesTo: toFor(pool, T),
      blockOrders: {},
    };
    try {
      const measure = async (): Promise<LegAudit> => {
        let result: ReturnType<typeof auditLeg> | null = null;
        for (let round = 0; round < MAX_ROUNDS; round++) {
          const e = nowMs();
          result = auditLeg(input);
          t.engineSumMs += nowMs() - e;
          if (result.kind === "done") break;
          if (Date.now() > hardDeadline) throw new AuditDeadlineError();
          const need = result.need;
          const f = nowMs();
          if (need.kind === "need_block_order") {
            if (!blocks.has(need.block)) {
              blocks.set(need.block, getBlockSignatures(need.block));
              t.blockLookups++;
            }
            input.blockOrders = { ...input.blockOrders, [need.block]: await blocks.get(need.block)! };
            t.rpcSumMs += nowMs() - f;
          } else if (need.kind === "need_second_candles") {
            input.secondCandles = toCandles(await api(() => client.poolOhlcv({ pool: pool.row.address, timeframe: "second", beforeTimestamp: T - 1, limit: 5 })));
            t.candleCalls++;
            t.candlesSumMs += nowMs() - f;
          } else if (need.kind === "need_minute_candles") {
            input.minuteCandles = toCandles(await api(() => client.poolOhlcv({ pool: pool.row.address, timeframe: "minute", beforeTimestamp: T - 60, limit: 5 })));
            t.candleCalls++;
            t.candlesSumMs += nowMs() - f;
          } else if (need.kind === "need_trades_after") {
            // SPEC 4.5: the ±2-hour peer window.
            await pool.lock(async () => {
              const to = Math.min(need.to, apiNow);
              if (loadedAround(pool, T).to < to) {
                await load(client, api, dbRead, pool, { from: loadedAround(pool, T).to + 1, to }, t, hardDeadline);
                toWrite.add(pool);
                t.tradesAfter++;
              }
            });
            input.poolTrades = legTrades(pool, T);
            input.tradesTo = toFor(pool, T) ?? (loadedAround(pool, T).to >= need.to ? undefined : loadedAround(pool, T).to);
          } else {
            await pool.lock(async () => {
              if (fromFor(pool, T) > need.from) {
                await load(client, api, dbRead, pool, { from: need.from, to: fromFor(pool, T) - 1 }, t, hardDeadline);
                toWrite.add(pool);
                t.trades24h++;
              }
            });
            input.poolTrades = legTrades(pool, T);
            input.tradesFrom = fromFor(pool, T);
          }
        }
        if (!result || result.kind !== "done") throw new Error("leg still needs data");
        return result.leg;
      };
      const legDone = await withDeadline(measure(), hardDeadline + LEG_GRACE_MS, () => new AuditDeadlineError());
      done.push({ leg: legDone, pool });
      progress.legs.push(toAuditedLeg(legDone, pool.row, symbols));
      progress.legs.sort((x, y) => y.timestamp - x.timestamp || x.order - y.order);
      if (a.keepInputs) inputs.push(input);
    } catch (e) {
      legsFailed++;
      step("leg failed", 0, { pool: pool.row.name, error: errorText(e) });
    }
    progress.legsDone++;
    report();
  });
  t.poolTrades = [...pools.values()].reduce((n, x) => n + x.trades.reduce((m, y) => m + y.length, 0), 0);
  t.legsMs = nowMs() - s;
  step("legs", t.legsMs, { done: done.length, failed: legsFailed, engineSumMs: Math.round(t.engineSumMs), rpcSumMs: Math.round(t.rpcSumMs), candlesSumMs: Math.round(t.candlesSumMs), costCacheHits: [...pools.values()].reduce((n, p) => n + p.costCache.hits, 0), costCacheMisses: [...pools.values()].reduce((n, p) => n + p.costCache.misses, 0) });
  progress.step = "rank";
  report();

  // 5. Newest first, legs of a transaction in their order; the swaps and summary, checked against the contract, and saved.
  s = nowMs();
  done.sort((x, y) => y.leg.timestamp - x.leg.timestamp || (x.leg.txHash < y.leg.txHash ? -1 : x.leg.txHash > y.leg.txHash ? 1 : 0) || x.leg.order - y.leg.order);
  const auditedLegs = done.map((d) => toAuditedLeg(d.leg, d.pool.row, symbols));
  const response = AuditResponse.parse(
    toAuditResponse({ wallet: a.address, window, createdAt: a.now, audit: auditWallet({ legs: done.map((d) => d.leg) }), legs: auditedLegs, legsFailed, moreSwaps }),
  );
  t.rankMs = nowMs() - s;
  s = nowMs();
  const { legs: savedLegs, ...rest } = response;
  await withDbTimeout("save audit", () =>
    db()
      .insert(schema.audits)
      .values({ wallet: a.address, createdAt: a.now, windowStart: window.from, windowEnd: window.to, summary: rest, legs: savedLegs })
      .onConflictDoUpdate({ target: [schema.audits.wallet, schema.audits.createdAt], set: { summary: sql`excluded.summary`, legs: sql`excluded.legs` } }),
  );
  t.saveMs = nowMs() - s;
  t.totalMs = nowMs() - t0;
  step("save", t.saveMs, { totalMs: Math.round(t.totalMs) });
  const w0 = nowMs();
  const allWrites = eachLimited([...toWrite], 2, (pool) => writePool(pool, t)).then(() => {
    t.writesMs = nowMs() - w0;
    step("background writes", t.writesMs, { failures: t.storeFailures });
  });
  return { response, timings: t, legs: done.map((d) => d.leg), inputs, writes: allWrites };
}
