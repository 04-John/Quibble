// Database client and queries (SPEC 7.2). Server-only.

import { setDefaultAutoSelectFamilyAttemptTimeout } from "node:net";
import Decimal from "decimal.js";
import { and, asc, eq, sql } from "drizzle-orm";
import { drizzle } from "drizzle-orm/postgres-js";
import postgres from "postgres";
import { base58Decode, base58Encode } from "@/lib/base58";
import type { CallCount } from "./coingecko";
import * as schema from "./schema";

export { schema };

let client: ReturnType<typeof postgres> | null = null;
let database: ReturnType<typeof drizzle<typeof schema>> | null = null;

/** The process-wide database handle. Neon's pooled endpoint needs `prepare: false`. */
export function db() {
  if (!database) {
    // Node gives each resolved address 250 ms by default; on slow links every
    // Neon address times out and the connection fails. Allow 3 s per address.
    setDefaultAutoSelectFamilyAttemptTimeout(3000);
    const url = process.env.DATABASE_URL;
    if (!url) throw new Error("DATABASE_URL is not set");
    client = postgres(url, {
      prepare: false,
      max: 5,
      connect_timeout: 15,
      idle_timeout: 20,
      // TCP keepalive every 30 s, so a connection dropped by the network or a
      // sleeping machine is noticed instead of waiting on the kernel default.
      keep_alive: 30,
      onnotice: () => undefined,
    });
    database = drizzle(client, { schema });
  }
  return database;
}

export async function closeDb() {
  const c = client;
  client = null;
  database = null;
  // end() waits up to 5 s for open queries, then destroys the sockets.
  await Promise.race([c?.end({ timeout: 5 }), new Promise((r) => setTimeout(r, 10_000).unref())]);
}

/** Hard limit for one database call (a query or a whole short transaction). */
export const DB_TIMEOUT_MS = 60_000;

export class DbTimeoutError extends Error {
  constructor(label: string, ms: number) {
    super(`database call "${label}" took over ${ms / 1000} s; connection pool reset`);
    this.name = "DbTimeoutError";
  }
}

/** Drop the pool without waiting: its sockets may be dead. The next db() opens a fresh one. */
function resetDb() {
  const c = client;
  client = null;
  database = null;
  c?.end({ timeout: 0 }).catch(() => undefined);
}

/**
 * Run one database operation with a hard time limit. On timeout the call
 * rejects and the pool is destroyed, so a socket left hanging by a network
 * drop can never block a run (owner, 5 Dec 2026).
 */
export async function withDbTimeout<T>(label: string, op: () => Promise<T>, ms = DB_TIMEOUT_MS): Promise<T> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  const timeout = new Promise<never>((_, reject) => {
    timer = setTimeout(() => reject(new DbTimeoutError(label, ms)), ms);
  });
  try {
    return await Promise.race([op(), timeout]);
  } catch (err) {
    if (err instanceof DbTimeoutError) resetDb();
    throw err;
  } finally {
    clearTimeout(timer);
  }
}

// ---------------------------------------------------------------- trades

/** A trade ready to store: amounts as decimals, keys as base58 strings. */
export interface TradeRow {
  poolId: number;
  timestamp: number;
  txHash: string;
  side: "buy" | "sell";
  baseAmount: Decimal;
  quoteAmount: Decimal;
  blockNumber: number;
  sender: string;
  priceQuote: Decimal;
  volumeUsd: Decimal;
}

/** Significant digits kept for derived values (price, USD volume). Raw token amounts are stored exactly. */
const SIG = 20;

type Db = ReturnType<typeof db>;
/** The database or an open transaction. */
export type Executor = Db | Parameters<Parameters<Db["transaction"]>[0]>[0];

/** Insert trades, ignoring ones already stored (SPEC 7.3). Returns how many were new. */
export async function insertTrades(rows: TradeRow[], exec: Executor = db()): Promise<number> {
  if (rows.length === 0) return 0;
  let inserted = 0;
  for (let i = 0; i < rows.length; i += 1000) {
    const chunk = rows.slice(i, i + 1000).map((r) => ({
      poolId: r.poolId,
      timestamp: r.timestamp,
      txHash: Buffer.from(base58Decode(r.txHash, 64)),
      side: r.side,
      baseAmount: r.baseAmount.toFixed(),
      quoteAmount: r.quoteAmount.toFixed(),
      blockNumber: r.blockNumber,
      sender: Buffer.from(base58Decode(r.sender, 32)),
      priceQuote: r.priceQuote.toSignificantDigits(SIG).toFixed(),
      volumeUsd: r.volumeUsd.toSignificantDigits(SIG).toFixed(),
    }));
    const res = await exec
      .insert(schema.trades)
      .values(chunk)
      .onConflictDoNothing()
      .returning({ t: schema.trades.timestamp });
    inserted += res.length;
  }
  return inserted;
}

/** A stored trade read back, with keys as base58 and numbers as Decimals. */
export type StoredTrade = TradeRow;

/** Trades in one pool with `from <= timestamp <= to`, oldest first. */
export async function tradesInPool(a: { poolId: number; from: number; to: number }): Promise<StoredTrade[]> {
  const t = schema.trades;
  const rows = await withDbTimeout("tradesInPool", () =>
    db()
      .select()
      .from(t)
      .where(and(eq(t.poolId, a.poolId), sql`${t.timestamp} between ${a.from} and ${a.to}`))
      .orderBy(asc(t.timestamp), asc(t.blockNumber)),
  );
  return rows.map((r) => ({
    poolId: r.poolId,
    timestamp: r.timestamp,
    txHash: base58Encode(r.txHash),
    side: r.side,
    baseAmount: new Decimal(r.baseAmount),
    quoteAmount: new Decimal(r.quoteAmount),
    blockNumber: r.blockNumber,
    sender: base58Encode(r.sender),
    priceQuote: new Decimal(r.priceQuote),
    volumeUsd: new Decimal(r.volumeUsd),
  }));
}

// ---------------------------------------------------------------- call counter

/** Add call counts to today's totals (UTC). `source` separates the collector from audits and scripts. */
export async function recordCalls(source: string, counts: CallCount[], day = new Date().toISOString().slice(0, 10)) {
  if (counts.length === 0) return;
  // Tried twice: a failure here would leave calls uncounted.
  const write = () =>
    withDbTimeout("recordCalls", () =>
    db()
      .insert(schema.apiCalls)
      .values(counts.map((c) => ({ day, source, endpoint: c.endpoint, status: c.status, count: c.count })))
      .onConflictDoUpdate({
        target: [schema.apiCalls.day, schema.apiCalls.source, schema.apiCalls.endpoint, schema.apiCalls.status],
        set: { count: sql`${schema.apiCalls.count} + excluded.count` },
      }),
    );
  await write().catch(write);
}

/** Total calls on a UTC day, optionally for one source. */
export async function callsOnDay(day: string, source?: string): Promise<number> {
  const c = schema.apiCalls;
  const [r] = await withDbTimeout("callsOnDay", () =>
    db()
      .select({ n: sql<string>`coalesce(sum(${c.count}), 0)` })
      .from(c)
      .where(source ? and(eq(c.day, day), eq(c.source, source)) : eq(c.day, day)),
  );
  return Number(r.n);
}

/** All calls ever counted: usage against the 500,000 allowance (SPEC 7.6). */
export async function callsTotal(): Promise<number> {
  const [r] = await withDbTimeout("callsTotal", () => db().select({ n: sql<string>`coalesce(sum(${schema.apiCalls.count}), 0)` }).from(schema.apiCalls));
  return Number(r.n);
}
