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
import { poolFee, unverifiedFee, type PoolFee } from "../engine/fee";
import { D } from "../engine/decimal";
import type { Candle, EngineTrade } from "../engine/reference";
import { tradeCostCache, type TradeCostCache } from "../engine/tradecost";
import { concurrency, eachLimited, serial } from "../lib/concurrency";
import { withDeadline } from "../lib/deadline";
import { errorText } from "../lib/error-text";
import { AuditResponse, type AuditedLeg, type AuditPeersResponse, type AuditStep } from "../types/api";
import {
  AUDIT_WINDOW_SECONDS,
  capLegs,
  coveredAfterPartial,
  intersectRanges,
  joinTrades,
  LEG_TRADES_AFTER_SECONDS,
  LEG_TRADES_BEFORE_SECONDS,
  mergeRanges,
  rangeFor,
  SAVED_AUDIT_SECONDS,
  slicesAfterFirstPage,
  subtractRanges,
  toAuditedLeg,
  toAuditResponse,
  withWalletGrade,
  tradeKey,
  tradeSources,
  walletLeg,
  legWindowTrades,
  peerTable,
  type Range,
  type TradeSource,
  tradesToAfterLoad,
} from "./audit-plan";
import { coingecko, POOLS_PER_MULTI, type CoinGeckoClient, type Pool, type TokenMeta, type WalletTrade } from "./coingecko";
import { toTradeRow } from "./collector";
import { db, DbTimeoutError, insertTrades, schema, withDbTimeout, type TradeRow } from "./db";
import { engineTradesInPool } from "./fits";
import { decodePoolFee, feeConfigAddress } from "./onchain-fee";
import { feeFromName } from "./refresh";
import { pumpSwapEventFee, pumpSwapFeeModel, pumpSwapTradeFees, type PumpSwapFeeModel } from "./pumpswap-audit";
import { getAccounts, getBlockSignatures } from "./rpc";
import { readTransferFees, transferFeeMints } from "./transfer-fees";

/** CoinGecko requests in flight at once; the shared limiter (420 a minute, SPEC 7.6) still sets the rate. */
export const API_CONCURRENCY = 12;
/** Database reads in flight at once (the pool holds 5 connections; one is left for writes). */
const DB_CONCURRENCY = 4;
/** Legs measured at once: their candle and block lookups overlap. */
const LEG_CONCURRENCY = 8;
/** Pools loaded, measured and released at a time (owner, 11 Dec 2026): bounds memory to a few pools' trades. */
const POOL_PIPELINE = 4;
/**
 * At most this many fetch rounds per leg: block orders (the swap's reference, and the peer verdict's for
 * a fee-unknown pool), candles of each kind, the 24-hour trades, and the trades before and after for the
 * 2-hour peer windows, with room to spare. A need repeated exactly is a bug and fails the leg at once.
 */
const MAX_ROUNDS = 16;
/**
 * CoinGecko ranges end this long before now: a range ending at the current second is refused
 * ("to/from cannot be in the future") whenever its clock is a moment behind ours. Swaps of the last
 * minute appear in the next audit; the API indexes them with a delay anyway.
 */
export const API_CLOCK_MARGIN_SECONDS = 60;
/**
 * One run of an audit stops starting trade fetches this long after the run starts (but loading always
 * gets MIN_LOAD_MS). What it fetched is stored with its range, and legs still waiting are measured by
 * the next run of the same job (continuation jobs, owner, 10 Dec 2026): a time limit never fails a leg.
 * Measuring ends by about 185 s, leaving the run over 100 s to save its legs and store its trades.
 */
export const AUDIT_DEADLINE_MS = 120_000;
/** No leg starts, or makes a new request (candles, block order, more trades), after this long in a run: it waits for the next run. */
export const AUDIT_HARD_DEADLINE_MS = 170_000;
/** A leg still unfinished this long after the hard deadline waits for the next run; the run's writes then fit inside 300 s. */
export const LEG_GRACE_MS = 15_000;
/** However long the steps before loading took, loading gets at least this long in a run, so every run makes progress. */
const MIN_LOAD_MS = 30_000;
/** A pool's load or a leg that fails this many runs in a row for a reason other than time counts as failed (SPEC 8 "Some legs failed"). */
export const MAX_ATTEMPTS = 3;
/** A partial run waits at most this long for loads still in flight before storing what they fetched. */
const INFLIGHT_WAIT_MS = 15_000;
/** CoinGecko requests one pool may have in flight, so a busy pool's slices never starve the quiet pools behind it. */
const POOL_API_CONCURRENCY = 3;
/** Thrown when a run passes its time budget: the work left goes to the next run, never counted as failed. */
export class AuditDeadlineError extends Error {
  constructor() {
    super("audit run budget passed");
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
  /** Why each leg or pool failed in this run (kept in the job's timings, so a failure's cause is readable without the server log). */
  failures?: { pool: string | null; tradeId?: string; attempt: number; error: string }[];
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
  /** Ranges an audit fetched and stored completely (`pool_ranges`), with when. */
  held: { range: Range; fetchedAt: number }[];
  trades: EngineTrade[][];
  /** Ranges held in memory completely, merged. */
  loaded: Range[];
  /** Where each loaded range came from, for the evidence (owner, 10 Dec 2026). */
  segments: { range: Range; source: TradeSource }[];
  /** Fetched rows not yet written, and the ranges they hold completely. */
  unsaved: TradeRow[];
  unsavedRanges: Range[];
  /** This pool's share of the CoinGecko requests in flight. */
  api: ReturnType<typeof concurrency>;
  /** PumpSwap (SPEC 4.4, owner, 11 Dec 2026): the pool's on-chain fee model and each trade's fee from it. */
  pump: { model: PumpSwapFeeModel; feeOf: (t: EngineTrade) => D; nearBoundary: (t: EngineTrade) => boolean } | null;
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
export function storedFee(row: Pick<PoolRow, "dex" | "name" | "feePct" | "feeSource" | "feeIsLowerBound">, transferFee = false): PoolFee {
  const fee = readFee(row);
  // Owner, 12 Dec 2026: a transfer-fee token on either side leaves the pool fee unverified (SPEC 4.4).
  return transferFee ? unverifiedFee(fee) : fee;
}

/** The fee as read for the pool, before any transfer-fee check. */
export function readFee(row: Pick<PoolRow, "dex" | "name" | "feePct" | "feeSource" | "feeIsLowerBound">): PoolFee {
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
  return parsed.success ? withWalletGrade(parsed.data) : null;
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

export const toEngine = (r: TradeRow): EngineTrade => ({
  id: `${r.txHash}:${r.side}:${r.baseAmount.toFixed()}:${r.timestamp}`,
  txHash: r.txHash,
  block: r.blockNumber,
  timestamp: r.timestamp,
  side: r.side,
  baseAmount: r.baseAmount,
  quoteAmount: r.quoteAmount,
  sizeUsd: r.volumeUsd,
  sender: r.sender,
});

/**
 * A pool's trades in a range from trades/range. The first page comes newest first; if more follow,
 * the cursor is followed, unless the rest is expected to need more than 12 pages: then it is split
 * into slices of about 12 pages fetched in parallel, each following its own cursor.
 */
async function fetchRange(client: CoinGeckoClient, api: ReturnType<typeof concurrency>, row: PoolRow, range: Range, t: AuditTimings, deadline: number): Promise<{ rows: TradeRow[]; covered: Range[] }> {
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
  // Past the run's budget: keep what the pages so far hold completely; the next run fetches the rest.
  const stopped = (e: unknown, covered: (Range | null)[]) => {
    if (!(e instanceof AuditDeadlineError)) throw e;
    return { rows, covered: covered.filter((r): r is Range => r !== null) };
  };
  // CoinGecko refuses a range whose ends are the same second: ask for one second more, keep only the range.
  const apiFrom = range.from < range.to ? range.from : range.to - 1;
  let first: Awaited<ReturnType<CoinGeckoClient["poolTradesRange"]>>;
  try {
    first = await call(() => client.poolTradesRange({ pool: row.address, from: apiFrom, to: range.to }));
  } catch (e) {
    return stopped(e, []);
  }
  t.apiTradePages++;
  keep(first.trades);
  if (!first.nextCursor || first.trades.length === 0) return { rows, covered: [range] };
  const oldest = Math.min(...first.trades.map((x) => x.timestamp));
  const slices = range.from < range.to && oldest < range.to ? slicesAfterFirstPage(range, oldest) : [];
  if (slices.length <= 1) {
    // Follow the cursor: every page full, no call wasted.
    let cursor: string | null = first.nextCursor;
    let reached = oldest;
    while (cursor) {
      const c: string = cursor;
      let page: Awaited<ReturnType<CoinGeckoClient["poolTradesRange"]>>;
      try {
        page = await call(() => client.poolTradesRange({ pool: row.address, from: apiFrom, to: range.to, cursor: c }));
      } catch (e) {
        return stopped(e, [coveredAfterPartial(range, reached)]);
      }
      t.apiTradePages++;
      keep(page.trades);
      if (page.trades.length) reached = Math.min(reached, ...page.trades.map((x) => x.timestamp));
      // An empty page, or one that repeats the cursor, ends the range: never ask again forever.
      cursor = page.trades.length > 0 && page.nextCursor && page.nextCursor !== c ? page.nextCursor : null;
    }
    return { rows, covered: [range] };
  }
  const parts = await Promise.all(slices.map((x) => fetchRange(client, api, row, x, t, deadline)));
  for (const p of parts) rows.push(...p.rows);
  return { rows, covered: mergeRanges([coveredAfterPartial(range, oldest), ...parts.flatMap((p) => p.covered)].filter((r): r is Range => r !== null)) };
}

/**
 * Make sure the pool's trades in `need` are held (owner, 10 Dec 2026): what the collector stores and
 * what earlier audits stored completely (`pool_ranges`) are read from the database; only the rest
 * is fetched, and written later with its range. True when all of `need` is held; false when the
 * run's budget stopped a fetch (what it got is kept, and the next run fetches the rest).
 */
async function load(client: CoinGeckoClient, api: ReturnType<typeof concurrency>, dbRead: ReturnType<typeof concurrency>, pool: PoolState, need: Range, t: AuditTimings, deadline: number, jobStart: number): Promise<boolean> {
  const gaps = subtractRanges(need, pool.loaded);
  const got: Range[] = [];
  let complete = true;
  const read = (r: Range, source: TradeSource) =>
    dbRead(async () => {
      const s = nowMs();
      // A large stored range may take a while over a slow link: it may run to the deadline, which
      // also ends a hung socket (a fixed 60 s limit failed whole busy pools from a home connection).
      // Its time limit is the run's: running out of it means "next run", never a failed leg.
      const trades = await engineTradesInPool({ poolId: pool.row.id, from: r.from, to: r.to + 1, timeoutMs: Math.max(5_000, deadline + LEG_GRACE_MS - Date.now()) }).catch((e) => {
        throw e instanceof DbTimeoutError ? new AuditDeadlineError() : e;
      });
      t.tradesDbSumMs += nowMs() - s;
      pool.trades.push(trades);
      pool.segments.push({ range: r, source });
      got.push(r);
    });
  await Promise.all(
    gaps.flatMap((gap) => {
      const jobs: Promise<void>[] = [];
      const fromCollector = pool.stored ? intersectRanges(gap, [pool.stored]) : [];
      for (const r of fromCollector) jobs.push(read(r, "collector"));
      // Ranges stored by audits: this job's own earlier runs count as fetched for this audit.
      const rest = subtractRanges(gap, fromCollector);
      const fromAudits = rest.flatMap((r) => intersectRanges(r, pool.held.map((h) => h.range)));
      for (const r of fromAudits) {
        const fresh = pool.held.some((h) => h.fetchedAt >= jobStart && h.range.from <= r.to && h.range.to >= r.from);
        jobs.push(read(r, fresh ? "fetched" : "earlier_audit"));
      }
      for (const part of rest.flatMap((r) => subtractRanges(r, fromAudits))) {
        jobs.push(
          (async () => {
            const s = nowMs();
            const { rows, covered } = await fetchRange(client, pool.api, pool.row, part, t, deadline);
            t.tradesApiSumMs += nowMs() - s;
            pool.unsaved.push(...rows);
            pool.unsavedRanges.push(...covered);
            pool.trades.push(rows.map(toEngine));
            for (const r of covered) pool.segments.push({ range: r, source: "fetched" });
            got.push(...covered);
            if (subtractRanges(part, covered).length) complete = false;
          })(),
        );
      }
      return jobs;
    }),
  );
  pool.loaded = mergeRanges([...pool.loaded, ...got]);
  pool.joined = null;
  return complete;
}

/**
 * Write a pool's fetched trades and the ranges they hold completely, in one transaction (SPEC 6
 * step 4; owner, 10 Dec 2026): a range is recorded only with its trades, so a later audit that
 * reads it from `pool_ranges` finds every trade in it. A failure only costs the reuse.
 */
async function writePool(pool: PoolState, t: AuditTimings): Promise<void> {
  if (!pool.unsaved.length && !pool.unsavedRanges.length) return;
  const byKey = new Map<string, TradeRow>();
  for (const r of pool.unsaved) byKey.set(tradeKey({ txHash: r.txHash, side: r.side, baseAmount: r.baseAmount, timestamp: r.timestamp }), r);
  const ranges = mergeRanges(pool.unsavedRanges);
  pool.unsaved = [];
  pool.unsavedRanges = [];
  const fetchedAt = Math.floor(Date.now() / 1000);
  try {
    await withDbTimeout(
      "store fetched trades",
      () =>
        db().transaction(async (tx) => {
          if (byKey.size) await insertTrades([...byKey.values()], tx);
          if (ranges.length) await tx.insert(schema.poolRanges).values(ranges.map((r) => ({ poolId: pool.row.id, fromTs: r.from, toTs: r.to, fetchedAt }))).onConflictDoNothing();
        }),
      120_000,
    );
  } catch {
    t.storeFailures++;
  }
}

/** Screen 06's peer tables for one audit (owner, 11 Dec 2026), in a few inserts. A failure only costs the table. */
async function writePeerTables(wallet: string, createdAt: number, tables: { txHash: string; order: number; data: AuditPeersResponse }[], t: AuditTimings): Promise<void> {
  const ap = schema.auditPeers;
  for (let i = 0; i < tables.length; i += 25) {
    const chunk = tables.slice(i, i + 25);
    await withDbTimeout("peer tables", () =>
      db()
        .insert(ap)
        .values(chunk.map((x) => ({ wallet, createdAt, txHash: x.txHash, legOrder: x.order, data: x.data })))
        .onConflictDoUpdate({ target: [ap.wallet, ap.createdAt, ap.txHash, ap.legOrder], set: { data: sql`excluded.data` } }),
    ).catch(() => {
      t.storeFailures++;
    });
  }
}

const toCandles = (list: { t: number; close: unknown }[]): Candle[] => list.map((c) => ({ start: c.t, close: c.close as Candle["close"] }));

/** What one run of an audit hands the next (continuation jobs, owner, 10 Dec 2026). */
export interface AuditResume {
  /** Legs measured in earlier runs, with where their pool trades came from. */
  measured: { leg: LegAudit; sources: TradeSource[] }[];
  /** Runs in a row that a pool's load (`pool:<address>`) or a leg (`leg:<trade id>`) failed for a reason other than time. */
  attempts: Record<string, number>;
}

export interface AuditRunOptions {
  address: string;
  /** The audit's own time (the job's start): every run of a job audits the same 30-day window. */
  now: number;
  client?: CoinGeckoClient;
  /** Return each finished leg's engine input too (scripts/audit.ts times the fit with them). */
  keepInputs?: boolean;
  /** Called as each step ends, with its duration, so a slow or stuck run shows where it is. */
  onStep?: (step: string, ms: number, detail?: Record<string, unknown>) => void;
  /** Called whenever screen 04's figures change. */
  onProgress?: (p: AuditProgress) => void;
  /** This run stops starting trade fetches after this long (ms). Default `AUDIT_DEADLINE_MS`. */
  deadlineMs?: number;
  /** No leg starts or makes a new request after this long (ms); at least `deadlineMs`. Default `AUDIT_HARD_DEADLINE_MS`. */
  hardDeadlineMs?: number;
  /** What earlier runs of this audit measured. */
  resume?: AuditResume;
}

export type AuditRun =
  | { kind: "done"; response: AuditResponse; timings: AuditTimings; legs: LegAudit[]; inputs: AuditLegInput[]; writes: Promise<void> }
  | { kind: "partial"; resume: AuditResume; progress: AuditProgress; pending: number; timings: AuditTimings; inputs: AuditLegInput[]; writes: Promise<void> };

/**
 * SPEC 6, one run (continuation jobs, owner, 10 Dec 2026): measure what fits in this run's time
 * budget. Trades fetched are stored with their ranges as they come, so nothing is fetched twice;
 * legs still waiting when the budget ends are left to the next run (`kind: "partial"`), never
 * counted as failed. When no leg is left, the audit is assembled, saved and returned (`kind: "done"`).
 * Throws only when the wallet's own trades cannot be fetched. Await `writes` before the process ends.
 */
export async function runAuditRun(a: AuditRunOptions): Promise<AuditRun> {
  const client = a.client ?? coingecko();
  const api = concurrency(API_CONCURRENCY);
  const dbRead = concurrency(DB_CONCURRENCY);
  const t0 = nowMs();
  const runStart = Date.now();
  // The budgets count from the run's start and are set when loading starts (below): loading always
  // gets at least MIN_LOAD_MS, so the steps before it can never leave a run no progress to make.
  let deadline = Infinity;
  let hardDeadline = Infinity;
  const t: AuditTimings = {
    walletMs: 0, poolsMs: 0, tradesMs: 0, tradesDbSumMs: 0, tradesApiSumMs: 0, legsMs: 0, engineSumMs: 0, rpcSumMs: 0, candlesSumMs: 0, rankMs: 0, saveMs: 0, totalMs: 0, writesMs: 0,
    walletPages: 0, pools: 0, untrackedPools: 0, poolRecordCalls: 0, poolTrades: 0, apiTradePages: 0, blockLookups: 0, candleCalls: 0, trades24h: 0, tradesAfter: 0, storeFailures: 0,
  };
  const step = a.onStep ?? (() => {});
  const before = a.resume ?? { measured: [], attempts: {} };
  const attempts: Record<string, number> = { ...before.attempts };
  const measuredBefore = new Map(before.measured.map((m) => [m.leg.tradeId, m]));
  const progress: AuditProgress = { step: "find_swaps", legsFound: null, moreSwaps: false, pools: null, legsDone: 0, legs: [] };
  const report = () => a.onProgress?.({ ...progress, legs: [...progress.legs] });
  report();
  // The latest time any CoinGecko range may reach.
  const apiNow = a.now - API_CLOCK_MARGIN_SECONDS;
  const window = { from: apiNow - AUDIT_WINDOW_SECONDS, to: apiNow };

  // 1. The wallet's swaps, one row per pool leg (SPEC 13). The window is the audit's own, so every run picks the same legs.
  let s = nowMs();
  const { legs: picked, moreSwaps } = await walletTrades(client, a.address, window, t);
  t.walletMs = nowMs() - s;
  step("wallet", t.walletMs, { pages: t.walletPages, legs: picked.length, moreSwaps, measuredBefore: measuredBefore.size });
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
  // Ranges earlier audits fetched and stored completely (owner, 10 Dec 2026).
  const heldByPool = new Map<number, { range: Range; fetchedAt: number }[]>();
  if (rows.length) {
    const pr = schema.poolRanges;
    const heldRows = await withDbTimeout("held ranges", () => db().select().from(pr).where(inArray(pr.poolId, rows.map((r) => r.id))));
    for (const h of heldRows) heldByPool.set(h.poolId, [...(heldByPool.get(h.poolId) ?? []), { range: { from: h.fromTs, to: h.toTs }, fetchedAt: h.fetchedAt }]);
  }
  const pools = new Map<string, PoolState>();
  for (const row of rows) {
    const own = concurrency(POOL_API_CONCURRENCY);
    pools.set(row.address, {
      row,
      fee: storedFee(row),
      stored: storedRanges.get(row.address) ?? null,
      held: heldByPool.get(row.id) ?? [],
      trades: [],
      loaded: [],
      segments: [],
      unsaved: [],
      unsavedRanges: [],
      api: <T>(fn: () => Promise<T>) => own(() => api(fn)),
      walletLegs: [],
      joined: null,
      lock: serial(),
      costCache: tradeCostCache(),
      pump: null,
    });
  }
  // PumpSwap (SPEC 4.4, owner, 11 Dec 2026): each pool's fee tiers from PumpSwap's on-chain FeeConfig and its
  // coin's supply from the mint. The pool is then fee-known (its 6-hour window is fetched and its fit used);
  // window trades pay their own tiers, and each leg its exact fee from its own event (set per leg below).
  await Promise.all(
    [...pools.values()]
      .filter((pool) => pool.row.dex === "pumpswap")
      .map(async (pool) => {
        const model = await pumpSwapFeeModel(pool.row.address).catch(() => null);
        if (!model) return;
        pool.pump = { model, ...pumpSwapTradeFees(model) };
        const capped = model.estimated;
        pool.fee = { feePct: model.kind === "flat" ? model.feePct : new D(0), feeSource: "onchain", feeIsLowerBound: false, confidenceCap: capped ? "medium" : null, label: capped ? "fee estimated" : null };
      }),
  );
  const mints = [...new Set(rows.flatMap((r) => [r.baseMint, r.quoteMint]))];
  // Token-2022 transfer fees (owner, 12 Dec 2026): a pool with a transfer-fee token on either side has its fee
  // unverified, "Not judged: pool fee unverified" (SPEC 4.4), and takes the fee-unknown path (peer verdict
  // only). Read on chain once a run; if that fails, the transfer fees recorded earlier.
  {
    const f = nowMs();
    let withFee: Set<string>;
    try {
      const read = await readTransferFees(mints, a.now);
      withFee = new Set([...read].filter(([, bps]) => (bps ?? 0) > 0).map(([m]) => m));
    } catch {
      withFee = new Set((await transferFeeMints().catch(() => new Map<string, number>())).keys());
    }
    t.rpcSumMs += nowMs() - f;
    for (const pool of pools.values()) {
      if (!withFee.has(pool.row.baseMint) && !withFee.has(pool.row.quoteMint)) continue;
      pool.fee = unverifiedFee(pool.fee);
      pool.pump = null;
    }
  }
  const symbols = new Map(
    (mints.length ? await withDbTimeout("token symbols", () => db().select({ mint: schema.tokens.mint, symbol: schema.tokens.symbol }).from(schema.tokens).where(inArray(schema.tokens.mint, mints))) : []).map((r) => [r.mint, r.symbol]),
  );
  t.pools = pools.size;
  t.poolsMs = nowMs() - s;
  step("pools", t.poolsMs, { pools: t.pools, newOrStale: stale.length, recordCalls: t.poolRecordCalls, untracked: t.untrackedPools, failed: failedPools.size, heldRanges: [...heldByPool.values()].reduce((n, x) => n + x.length, 0) });

  // 3. Each leg in its pool's terms; legs earlier runs measured are kept as they are.
  let legsFailed = 0;
  // Legs waiting for a pool record that this run could not fetch (one attempt per pool per run).
  let recordPending = 0;
  const recordTried = new Set<string>();
  const todo: { leg: NonNullable<ReturnType<typeof walletLeg>>; pool: PoolState }[] = [];
  const kept: { leg: LegAudit; sources: TradeSource[]; pool: PoolState }[] = [];
  for (const w of picked) {
    const pool = pools.get(w.poolAddress);
    const leg = pool && !failedPools.has(w.poolAddress) ? walletLeg(w, pool.row) : null;
    if (!pool || failedPools.has(w.poolAddress)) {
      // The pool's record could not be fetched this run: tried again next run, failed after MAX_ATTEMPTS runs.
      const key = `record:${w.poolAddress}`;
      if (!recordTried.has(key)) attempts[key] = (attempts[key] ?? 0) + 1;
      recordTried.add(key);
      if (attempts[key] < MAX_ATTEMPTS) {
        recordPending++;
        continue;
      }
      legsFailed++;
      step("leg failed", 0, { pool: w.poolAddress, attempt: attempts[key], error: "pool record not loaded" });
      (t.failures ??= []).push({ pool: w.poolAddress, tradeId: w.id, attempt: attempts[key], error: "pool record not loaded" });
      continue;
    }
    if (!leg) {
      legsFailed++;
      step("leg failed", 0, { pool: pool.row.name, error: "swap not in the pool's tokens" });
      (t.failures ??= []).push({ pool: pool.row.address, tradeId: w.id, attempt: 1, error: "swap not in the pool's tokens" });
      continue;
    }
    // Every wallet leg replaces its stored copy in its pool's trades, measured already or not (SPEC 4.2: never its own reference or peer).
    pool.walletLegs.push(leg.trade);
    const m = measuredBefore.get(leg.trade.id);
    if (m) kept.push({ ...m, pool });
    else todo.push({ leg, pool });
  }
  progress.legs = kept.map((k) => toAuditedLeg(k.leg, k.pool.row, symbols, k.sources));
  progress.legs.sort((x, y) => y.timestamp - x.timestamp || x.order - y.order);
  progress.legsDone = legsFailed + kept.length;
  report();

  // Budgets from the run's start, so a run ends well inside the function's 300 s whatever the steps before
  // loading took; loading still gets at least MIN_LOAD_MS, so every run makes progress.
  const loadFloor = Date.now() + MIN_LOAD_MS;
  deadline = Math.max(runStart + (a.deadlineMs ?? AUDIT_DEADLINE_MS), loadFloor);
  hardDeadline = Math.max(runStart + Math.max(a.deadlineMs ?? AUDIT_DEADLINE_MS, a.hardDeadlineMs ?? AUDIT_HARD_DEADLINE_MS), deadline);

  // 4. Each pool's trades around the legs still to measure. Fee-known pools: the 6-hour fit window as
  // today; fee-unknown pools: the hour before to 30 minutes after (SPEC 4.4 fetching rule).
  s = nowMs();
  let pending = recordPending;
  const waiting = new Set<PoolState>();
  const failedLoads = new Set<PoolState>();
  const todoPools = new Set(todo.map((x) => x.pool));
  // Loads still running when a run stops waiting for them: they start no request past the budget and
  // settle soon after; a partial run waits for them before storing, so nothing fetched is ever lost.
  const inflight: Promise<unknown>[] = [];
  const poolInflight = new Map<PoolState, Promise<unknown>[]>();
  const track = (pool: PoolState, work: Promise<unknown>) => {
    const settled = work.catch(() => undefined);
    inflight.push(settled);
    poolInflight.set(pool, [...(poolInflight.get(pool) ?? []), settled]);
  };
  const loadPool = async (pool: PoolState): Promise<void> => {
      const ps = nowMs();
      const key = `pool:${pool.row.address}`;
      const feeKnown = pool.fee.feePct !== null;
      const ranges = mergeRanges(todo.filter((x) => x.pool === pool).map((x) => rangeFor(x.leg.trade.timestamp, apiNow, feeKnown)));
      try {
        // The run stops waiting at the budget (stored trades too, and a request that never settles);
        // the load itself carries on and what it fetches is stored before the run ends.
        const work = Promise.all(ranges.map((r) => load(client, api, dbRead, pool, r, t, deadline, a.now)));
        track(pool, work);
        const complete = await withDeadline(work, deadline + LEG_GRACE_MS, () => new AuditDeadlineError());
        delete attempts[key];
        if (complete.every(Boolean)) step("pool trades", nowMs() - ps, { pool: pool.row.name, tracked: pool.row.tracked, feeKnown, sources: tradeSources({ from: -Infinity, to: Infinity }, pool.segments), trades: pool.trades.reduce((n, x) => n + x.length, 0), apiPagesSoFar: t.apiTradePages });
        else {
          waiting.add(pool);
          step("pool trades continue next run", nowMs() - ps, { pool: pool.row.name, held: pool.loaded.length });
        }
      } catch (e) {
        if (e instanceof AuditDeadlineError) {
          waiting.add(pool);
          step("pool trades continue next run", nowMs() - ps, { pool: pool.row.name });
          return;
        }
        attempts[key] = (attempts[key] ?? 0) + 1;
        if (attempts[key] >= MAX_ATTEMPTS) failedLoads.add(pool);
        else waiting.add(pool);
        step("pool trades failed", nowMs() - ps, { pool: pool.row.name, attempt: attempts[key], error: errorText(e) });
        (t.failures ??= []).push({ pool: pool.row.address, attempt: attempts[key], error: errorText(e) });
      }
  };

  // 5. The engine, several legs at a time, fetching what each asks for (SPEC 4.2 block order and candles, 4.4 the 24-hour window).
  s = nowMs();
  const blocks = new Map<number, Promise<string[] | null>>();
  const done: { leg: LegAudit; sources: TradeSource[]; pool: PoolState }[] = [...kept];
  const inputs: AuditLegInput[] = [];
  const joined = (pool: PoolState) => (pool.joined ??= joinTrades(pool.trades, pool.walletLegs));
  // Each leg gets only the trades its engine pass can look at (T − 24 h − 60 s to T + 2 h).
  const legTrades = (pool: PoolState, T: number) => legWindowTrades(joined(pool), T);
  const loadedAround = (pool: PoolState, T: number) => pool.loaded.find((r) => r.from <= T && T <= r.to)!;
  const fromFor = (pool: PoolState, T: number) => loadedAround(pool, T).from;
  // Held up to now means complete: nothing later exists yet (the engine then asks for nothing after).
  const toFor = (pool: PoolState, T: number) => (loadedAround(pool, T).to >= apiNow ? undefined : loadedAround(pool, T).to);
  const peerTables: { txHash: string; order: number; data: AuditPeersResponse }[] = [];
  const more = async (pool: PoolState, need: Range) => {
    const work = load(client, api, dbRead, pool, need, t, hardDeadline, a.now);
    track(pool, work);
    if (!(await work)) throw new AuditDeadlineError();
  };
  const measureLeg = async ({ leg, pool }: (typeof todo)[number]): Promise<void> => {
    if (failedLoads.has(pool)) {
      legsFailed++;
      progress.legsDone++;
      report();
      return;
    }
    if (waiting.has(pool) || Date.now() > hardDeadline) {
      pending++;
      return;
    }
    const T = leg.trade.timestamp;
    const key = `leg:${leg.trade.id}`;
    // PumpSwap: the swap's exact fee from its own event; if that cannot be read, its own tier's fee, medium at most.
    let legFee = pool.fee;
    if (pool.pump) {
      const f = nowMs();
      const ev = await pumpSwapEventFee(leg.trade.txHash, pool.row.address, leg.trade.side).catch(() => null);
      t.rpcSumMs += nowMs() - f;
      // A flat-fee pool's fee is exact from its config even without the event.
      const capped = (ev === null && pool.pump.model.kind === "tiers") || (ev?.extra ?? false) || pool.pump.model.estimated;
      legFee = { feePct: ev ? ev.feePct : pool.pump.feeOf(leg.trade), feeSource: "onchain", feeIsLowerBound: false, confidenceCap: capped ? "medium" : null, label: capped ? "fee estimated" : null };
    }
    const input: AuditLegInput = {
      ...leg,
      pool: { address: pool.row.address, dex: pool.row.dex, program: pool.row.program, reserveUsd: pool.row.reserveUsd, reserveAt: pool.row.reserveUsd === null ? null : pool.row.updatedAt },
      fee: legFee,
      feeOf: pool.pump?.feeOf,
      feeNearBoundary: pool.pump?.nearBoundary,
      costCache: pool.costCache,
      poolTrades: legTrades(pool, T),
      tradesFrom: fromFor(pool, T),
      tradesTo: toFor(pool, T),
      blockOrders: {},
    };
    try {
      const measure = async (): Promise<LegAudit> => {
        let result: ReturnType<typeof auditLeg> | null = null;
        const asked = new Set<string>();
        for (let round = 0; round < MAX_ROUNDS; round++) {
          const e = nowMs();
          result = auditLeg(input);
          t.engineSumMs += nowMs() - e;
          if (result.kind === "done") break;
          if (Date.now() > hardDeadline) throw new AuditDeadlineError();
          const need = result.need;
          const needKey = JSON.stringify(need);
          if (asked.has(needKey)) throw new Error(`the engine asked again for ${needKey}`);
          asked.add(needKey);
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
                await more(pool, { from: loadedAround(pool, T).to + 1, to });
                t.tradesAfter++;
              }
            });
            input.poolTrades = legTrades(pool, T);
            input.tradesTo = tradesToAfterLoad({ loadedTo: toFor(pool, T) ?? loadedAround(pool, T).to, wantedTo: need.to, dataEnd: apiNow });
          } else {
            // The 24-hour fit window (SPEC 4.4), or the start of the ±2-hour peer window (SPEC 4.5 peer verdict).
            await pool.lock(async () => {
              if (fromFor(pool, T) > need.from) {
                await more(pool, { from: need.from, to: fromFor(pool, T) - 1 });
                t.trades24h++;
              }
            });
            input.poolTrades = legTrades(pool, T);
            input.tradesFrom = fromFor(pool, T);
          }
        }
        if (!result || result.kind !== "done") throw new Error(`leg still needs data after ${MAX_ROUNDS} rounds: ${[...asked].join(", ").slice(0, 300)}`);
        return result.leg;
      };
      const measured = await withDeadline(measure(), hardDeadline + LEG_GRACE_MS, () => new AuditDeadlineError());
      delete attempts[key];
      const sources = tradeSources({ from: T - LEG_TRADES_BEFORE_SECONDS, to: T + LEG_TRADES_AFTER_SECONDS }, pool.segments);
      // Screen 06's peer table goes to its own table; the leg carried on keeps its verdict without the members.
      const pv = measured.peerVerdict;
      if (pv && pv.members.length) {
        const window = new Map(legTrades(pool, T).map((x) => [x.id, x]));
        peerTables.push({ txHash: measured.txHash, order: measured.order, data: peerTable({ verdict: pv, side: measured.side, trades: window }) });
      }
      const legDone: LegAudit = pv ? { ...measured, peerVerdict: { ...pv, members: [] } } : measured;
      done.push({ leg: legDone, sources, pool });
      progress.legs.push(toAuditedLeg(legDone, pool.row, symbols, sources));
      progress.legs.sort((x, y) => y.timestamp - x.timestamp || x.order - y.order);
      if (a.keepInputs) inputs.push(input);
    } catch (e) {
      if (e instanceof AuditDeadlineError) {
        pending++;
        return;
      }
      attempts[key] = (attempts[key] ?? 0) + 1;
      step("leg failed", 0, { pool: pool.row.name, attempt: attempts[key], error: errorText(e) });
      (t.failures ??= []).push({ pool: pool.row.address, tradeId: leg.trade.id, attempt: attempts[key], error: errorText(e) });
      if (attempts[key] < MAX_ATTEMPTS) {
        pending++;
        return;
      }
      legsFailed++;
    }
    progress.legsDone++;
    report();
  };

  // 4 and 5 as one pipeline, a few pools at a time (owner, 11 Dec 2026): each pool's trades are loaded,
  // its legs measured, what it fetched stored, and its trades released before another pool starts, so
  // memory holds a few pools, not all of them (a busy wallet's 40 pools ran a function out of memory).
  const poolLegs = new Map<PoolState, (typeof todo)[number][]>();
  for (const x of todo) poolLegs.set(x.pool, [...(poolLegs.get(x.pool) ?? []), x]);
  const legSlots = concurrency(LEG_CONCURRENCY);
  await eachLimited([...todoPools], POOL_PIPELINE, async (pool) => {
    await loadPool(pool);
    if (progress.step !== "measure") {
      progress.step = "measure";
      report();
    }
    await Promise.all(poolLegs.get(pool)!.map((x) => legSlots(() => measureLeg(x))));
    // This pool's loads still in flight settle first (they start nothing past the budget), so its write holds them.
    await withDeadline(Promise.all(poolInflight.get(pool) ?? []), Date.now() + INFLIGHT_WAIT_MS, () => new AuditDeadlineError()).catch(() => undefined);
    await writePool(pool, t);
    t.poolTrades += pool.trades.reduce((n, x) => n + x.length, 0);
    pool.trades = [];
    pool.joined = null;
    pool.costCache = tradeCostCache();
  });
  t.tradesMs = nowMs() - s;
  step("trades", t.tradesMs, { dbSumMs: Math.round(t.tradesDbSumMs), apiSumMs: Math.round(t.tradesApiSumMs), apiPages: t.apiTradePages, waiting: waiting.size, failed: failedLoads.size });
  t.legsMs = nowMs() - s;
  step("legs", t.legsMs, { done: done.length, pending, failed: legsFailed, engineSumMs: Math.round(t.engineSumMs), rpcSumMs: Math.round(t.rpcSumMs), candlesSumMs: Math.round(t.candlesSumMs), costCacheHits: [...pools.values()].reduce((n, p) => n + p.costCache.hits, 0), costCacheMisses: [...pools.values()].reduce((n, p) => n + p.costCache.misses, 0) });

  // What was fetched is stored with its ranges: before the next run starts, or in the background once the report is saved.
  const w0 = nowMs();
  const writes = () =>
    eachLimited([...pools.values()], 2, (pool) => writePool(pool, t)).then(() => {
      t.writesMs = nowMs() - w0;
      step("writes", t.writesMs, { failures: t.storeFailures });
    });

  // The peer tables of the legs measured in this run, before the page can ask for them (small: one row per leg).
  await writePeerTables(a.address, a.now, peerTables, t);

  if (pending > 0) {
    // Let loads still in flight settle (they start nothing new past the budget), so the writes hold them.
    await withDeadline(Promise.all(inflight), Date.now() + INFLIGHT_WAIT_MS, () => new AuditDeadlineError()).catch(() => undefined);
    t.totalMs = nowMs() - t0;
    step("run ends, legs left for the next run", 0, { pending, measured: done.length, failed: legsFailed, totalMs: Math.round(t.totalMs) });
    return { kind: "partial", resume: { measured: done.map((d) => ({ leg: d.leg, sources: d.sources })), attempts }, progress: { ...progress, legs: [...progress.legs] }, pending, timings: t, inputs, writes: writes() };
  }

  // 6. Newest first, legs of a transaction in their order; the swaps and summary, checked against the contract, and saved.
  progress.step = "rank";
  report();
  s = nowMs();
  done.sort((x, y) => y.leg.timestamp - x.leg.timestamp || (x.leg.txHash < y.leg.txHash ? -1 : x.leg.txHash > y.leg.txHash ? 1 : 0) || x.leg.order - y.leg.order);
  const auditedLegs = done.map((d) => toAuditedLeg(d.leg, d.pool.row, symbols, d.sources));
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
  return { kind: "done", response, timings: t, legs: done.map((d) => d.leg), inputs, writes: writes() };
}

/**
 * SPEC 6: audit a wallet's last 30 days in this process, run after run until it is done, and save
 * it (scripts; a job runs one run per function call, `src/data/jobs.ts`). `writes` settles when the
 * last run's fetched trades are stored: await it before the process ends.
 */
export async function runAudit(a: AuditRunOptions): Promise<Extract<AuditRun, { kind: "done" }>> {
  let resume = a.resume;
  const inputs: AuditLegInput[] = [];
  for (let run = 1; ; run++) {
    const r = await runAuditRun({ ...a, resume });
    inputs.push(...r.inputs);
    if (r.kind === "done") return { ...r, inputs };
    await r.writes;
    if (run >= 50) throw new Error("the audit did not finish in 50 runs");
    resume = r.resume;
  }
}
