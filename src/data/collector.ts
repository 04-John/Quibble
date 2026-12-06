// Collector (SPEC 7.3): pulls every trade in the tracked pools into Postgres.
//
// Each pool run walks forward from the pool's stored position in windows of at
// most WINDOW_SECONDS. Every window after the first starts OVERLAP_SECONDS
// before the stored position, so consecutive ranges always overlap and a trade
// indexed late is still caught; duplicates are ignored on insert. Inside a
// window the trades-by-range cursor is followed until empty, then the window's
// trades and the new position are written in one transaction, so a run cut
// short loses nothing. A pool with no position starts 14 days back (backfill).
//
// Database use is kept low so the hosted database can scale to zero between
// scheduled runs (owner, 5 Dec 2026): one connection pool per run, one
// transaction per window, call counts flushed once at the end.

import Decimal from "decimal.js";
import { and, asc, eq, isNotNull, isNull, lt, or, sql } from "drizzle-orm";
import { CoinGeckoError, takeCallCounts, type CoinGeckoClient, type PoolTrade } from "./coingecko";
import { db, DB_TIMEOUT_MS, insertTrades, recordCalls, schema, withDbTimeout, type TradeRow } from "./db";

export const BACKFILL_SECONDS = 14 * 86_400;
/** Largest range asked for in one window. Well under the API's 30-day limit; bounds work repeated if a run stops. */
export const WINDOW_SECONDS = 6 * 3600;
/** Each window starts this far before the stored position, to catch trades indexed late. */
export const OVERLAP_SECONDS = 120;
/** Never ask for the last few seconds, which may not be indexed yet. */
export const LAG_SECONDS = 30;
/** A pool counts as due this long before its interval is up, so schedule jitter never skips a run. */
export const DUE_SLACK_SECONDS = 120;
/** Safety stop for one window. */
const MAX_PAGES_PER_WINDOW = 400;

export interface TrackedPool {
  id: number;
  address: string;
  baseMint: string;
  quoteMint: string;
  pollMinutes: number;
  lastTimestamp: number | null;
  lastRunAt: number | null;
}

export interface WindowLog {
  address: string;
  /** Stored position before this window. */
  position: number | null;
  from: number;
  to: number;
  pages: number;
  fetched: number;
  inserted: number;
}

export interface PoolRunResult {
  address: string;
  windows: number;
  pages: number;
  fetched: number;
  inserted: number;
  skipped: number;
  caughtUp: boolean;
  error?: string;
}

/**
 * The next range to fetch for a pool, or null when it is caught up.
 * `from` is inclusive and starts OVERLAP_SECONDS before the stored position
 * (except for the very first window of a backfill, which has nothing before it).
 */
export function nextWindow(a: { position: number | null; now: number }): { from: number; to: number } | null {
  const end = a.now - LAG_SECONDS;
  const start = a.position ?? a.now - BACKFILL_SECONDS;
  if (start >= end) return null;
  const from = a.position === null ? start : start - OVERLAP_SECONDS;
  return { from, to: Math.min(start + WINDOW_SECONDS, end) };
}

/**
 * Map an API trade to a stored row in the pool's own base/quote terms (SPEC 4.1).
 * A buy is quote in, base out; a sell is base in, quote out. Returns null for a
 * trade whose tokens do not match the pool, a zero amount, or an anomalous flag.
 */
export function toTradeRow(t: PoolTrade, pool: { id: number; baseMint: string; quoteMint: string }): TradeRow | null {
  if (t.isAnomalous) return null;
  let base: Decimal, quote: Decimal;
  if (t.kind === "buy" && t.fromToken === pool.quoteMint && t.toToken === pool.baseMint) {
    quote = t.fromAmount;
    base = t.toAmount;
  } else if (t.kind === "sell" && t.fromToken === pool.baseMint && t.toToken === pool.quoteMint) {
    base = t.fromAmount;
    quote = t.toAmount;
  } else {
    return null;
  }
  if (base.lte(0) || quote.lte(0)) return null;
  return {
    poolId: pool.id,
    timestamp: t.timestamp,
    txHash: t.txHash,
    side: t.kind,
    baseAmount: base,
    quoteAmount: quote,
    blockNumber: t.blockNumber,
    sender: t.sender,
    priceQuote: quote.div(base),
    volumeUsd: t.volumeUsd,
  };
}

/** Extra time a window's transaction gets per 1,000 trades: a busy pool's 6-hour window can hold over 10,000, and a slow uplink needs minutes to send them. */
export const WINDOW_TIMEOUT_PER_1000_MS = 15_000;

/** Time limit for one window's transaction. */
export function windowTimeoutMs(rows: number): number {
  return DB_TIMEOUT_MS + WINDOW_TIMEOUT_PER_1000_MS * Math.ceil(rows / 1000);
}

/** Collect one pool up to `now`, or until `deadline` (ms since epoch). The caller holds the pool's claim; each committed window renews it. */
export async function collectPool(a: {
  client: CoinGeckoClient;
  pool: TrackedPool;
  now: number;
  deadline: number;
  clock?: () => number;
  onWindow?: (w: WindowLog) => void;
}): Promise<PoolRunResult> {
  const clock = a.clock ?? Date.now;
  const { pool } = a;
  const res: PoolRunResult = { address: pool.address, windows: 0, pages: 0, fetched: 0, inserted: 0, skipped: 0, caughtUp: false };
  const state = schema.collectorState;
  let position = pool.lastTimestamp;

  try {
    for (let w = nextWindow({ position, now: a.now }); w; w = nextWindow({ position, now: a.now })) {
      if (clock() >= a.deadline) break;
      let cursor: string | null = null;
      const rows: TradeRow[] = [];
      let pages = 0;
      let fetched = 0;
      do {
        const page = await a.client.poolTradesRange({ pool: pool.address, from: w.from, to: w.to, cursor });
        pages++;
        fetched += page.trades.length;
        for (const t of page.trades) {
          const row = toTradeRow(t, pool);
          if (row) rows.push(row);
          else res.skipped++;
        }
        cursor = page.nextCursor;
        if (pages >= MAX_PAGES_PER_WINDOW) throw new Error(`more than ${MAX_PAGES_PER_WINDOW} pages in one window`);
      } while (cursor);
      // Insert in key order: the API returns newest first, and descending
      // inserts leave the primary-key index pages half empty.
      rows.sort((x, y) => x.timestamp - y.timestamp || x.blockNumber - y.blockNumber);
      const inserted = await withDbTimeout(
        `window ${pool.address.slice(0, 6)}`,
        () =>
          db().transaction(async (tx) => {
            const n = await insertTrades(rows, tx);
            await tx.update(state).set({ lastTimestamp: w.to, lastRunAt: a.now, lastError: null, leaseUntil: leaseUntil(Math.floor(clock() / 1000)) }).where(eq(state.poolAddress, pool.address));
            return n;
          }),
        windowTimeoutMs(rows.length),
      );
      a.onWindow?.({ address: pool.address, position, from: w.from, to: w.to, pages, fetched, inserted });
      position = w.to;
      res.windows++;
      res.pages += pages;
      res.fetched += fetched;
      res.inserted += inserted;
    }
    res.caughtUp = nextWindow({ position, now: a.now }) === null;
  } catch (err) {
    res.error = err instanceof CoinGeckoError ? err.message : ((err as Error).message ?? String(err));
  }
  if (res.error || res.windows === 0) {
    const set = { lastRunAt: a.now, ...(res.error ? { lastError: res.error.slice(0, 500) } : {}) };
    await withDbTimeout("pool state", () => db().update(state).set(set).where(eq(state.poolAddress, pool.address))).catch(() => undefined);
  }
  return res;
}

/** Tracked pools with their collector position, oldest-fetched first. */
export async function trackedPools(): Promise<TrackedPool[]> {
  const p = schema.pools;
  const s = schema.collectorState;
  const rows = await withDbTimeout("trackedPools", () =>
    db()
    .select({
      id: p.id,
      address: p.address,
      baseMint: p.baseMint,
      quoteMint: p.quoteMint,
      pollMinutes: p.pollMinutes,
      lastTimestamp: s.lastTimestamp,
      lastRunAt: s.lastRunAt,
    })
    .from(p)
    .innerJoin(s, eq(s.poolAddress, p.address))
    .where(and(eq(p.tracked, true), isNotNull(p.pollMinutes)))
    .orderBy(sql`${s.lastRunAt} asc nulls first`, asc(p.id)),
  );
  return rows.map((r) => ({ ...r, pollMinutes: r.pollMinutes ?? 15 }));
}

/**
 * A claim lasts this long and is renewed with every committed window, so a
 * pass that dies (or loses the database before it can release) blocks the
 * pool for at most this long. A window that takes longer only risks another
 * pass repeating it; duplicates are ignored on insert.
 */
export const LEASE_SECONDS = 15 * 60;

/** Lease end for a claim made or renewed at `now` (UNIX seconds). */
export function leaseUntil(now: number): number {
  return now + LEASE_SECONDS;
}

/**
 * Claim a pool for this pass, so two passes never walk the same windows (a
 * local and a GitHub pass, or a pass during a long backfill). False when
 * another pass holds an unexpired claim.
 */
async function claimPool(address: string, now: number): Promise<boolean> {
  const s = schema.collectorState;
  const rows = await withDbTimeout("claim pool", () =>
    db()
      .update(s)
      .set({ leaseUntil: leaseUntil(now) })
      .where(and(eq(s.poolAddress, address), or(isNull(s.leaseUntil), lt(s.leaseUntil, now))))
      .returning({ address: s.poolAddress }),
  );
  return rows.length === 1;
}

async function releasePool(address: string): Promise<void> {
  const s = schema.collectorState;
  await withDbTimeout("release pool", () =>
    db().update(s).set({ leaseUntil: null }).where(eq(s.poolAddress, address)),
  ).catch(() => undefined); // an unreleased claim expires on its own
}

/** A pool is due when its stored data is older than its polling interval, less a little slack for schedule jitter. */
export function isDue(pool: TrackedPool, now: number): boolean {
  return pool.lastTimestamp === null || now - pool.lastTimestamp >= pool.pollMinutes * 60 - DUE_SLACK_SECONDS;
}

export interface CollectorRunResult {
  runId: number;
  trigger: string;
  poolsDue: number;
  poolsRun: number;
  /** Due pools skipped because another pass held them. */
  poolsHeld: number;
  poolsCaughtUp: number;
  inserted: number;
  calls: number;
  errors: { address: string; error: string }[];
  seconds: number;
}

/**
 * One collector pass (SPEC 7.3): works through due pools, oldest-fetched first,
 * `concurrency` at a time, for at most `budgetMs`. All pools share the client's
 * rate limiter.
 */
export async function runCollector(a: {
  client: CoinGeckoClient;
  trigger: string;
  budgetMs: number;
  concurrency?: number;
  source?: string;
  only?: string[];
  /** Flush call counts after every pool (long backfills), instead of once at the end. */
  flushEachPool?: boolean;
  onPool?: (r: PoolRunResult) => void;
  onWindow?: (w: WindowLog) => void;
}): Promise<CollectorRunResult> {
  const startMs = Date.now();
  const deadline = startMs + a.budgetMs;
  const now = Math.floor(startMs / 1000);
  const source = a.source ?? "collector";
  takeCallCounts(); // calls made before this run belong to someone else
  const [run] = await withDbTimeout("start run", () =>
    db().insert(schema.collectorRuns).values({ startedAt: now, trigger: a.trigger }).returning({ id: schema.collectorRuns.id }),
  );

  let due = (await trackedPools()).filter((p) => isDue(p, now));
  if (a.only) due = due.filter((p) => a.only!.includes(p.address));
  const out: CollectorRunResult = {
    runId: run.id,
    trigger: a.trigger,
    poolsDue: due.length,
    poolsRun: 0,
    poolsHeld: 0,
    poolsCaughtUp: 0,
    inserted: 0,
    calls: 0,
    errors: [],
    seconds: 0,
  };
  const queue = [...due];
  const worker = async () => {
    for (let pool = queue.shift(); pool; pool = queue.shift()) {
      if (Date.now() >= deadline) return;
      const poolNow = Math.floor(Date.now() / 1000);
      if (!(await claimPool(pool.address, poolNow))) {
        out.poolsHeld++;
        continue;
      }
      const r = await collectPool({ client: a.client, pool, now: poolNow, deadline, onWindow: a.onWindow }).finally(() => releasePool(pool.address));
      out.poolsRun++;
      if (r.caughtUp) out.poolsCaughtUp++;
      out.inserted += r.inserted;
      if (r.error) out.errors.push({ address: pool.address, error: r.error });
      if (a.flushEachPool) {
        const counts = takeCallCounts();
        out.calls += counts.reduce((n, c) => n + c.count, 0);
        await recordCalls(source, counts);
      }
      a.onPool?.(r);
    }
  };
  try {
    await Promise.all(Array.from({ length: Math.max(1, a.concurrency ?? 1) }, worker));
  } finally {
    const counts = takeCallCounts();
    out.calls += counts.reduce((n, c) => n + c.count, 0);
    // Bookkeeping must not stop the run record from closing: each write is tried on its own.
    await recordCalls(source, counts).catch((err) => out.errors.push({ address: "-", error: `call counter not saved: ${(err as Error).message}` }));
    out.seconds = Math.round((Date.now() - startMs) / 1000);
    const done = { finishedAt: Math.floor(Date.now() / 1000), poolsRun: out.poolsRun, tradesInserted: out.inserted, calls: out.calls, errors: out.errors.length };
    await withDbTimeout("finish run", () => db().update(schema.collectorRuns).set(done).where(eq(schema.collectorRuns.id, run.id)));
  }
  return out;
}
