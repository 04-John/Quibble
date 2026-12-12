// Database tables (SPEC 7.2).
//
// Storage is the binding limit (SPEC 11: the hosted Postgres free tier holds
// 1 GB), so the `trades` table is laid out to keep each row small:
//  - it refers to its pool by `pools.id` (a small integer), not the 44-character address;
//  - tx hash and sender are raw bytes (64 and 32), not base58 text;
//  - one primary key serves both uniqueness and "trades in this pool around this
//    time" lookups. It is SPEC 7.2's key (pool + tx hash + side + base amount)
//    with the timestamp added; a tx hash fixes its timestamp, so uniqueness is
//    unchanged.
// Times are UNIX seconds throughout (CLAUDE.md conventions). Amounts and
// prices are `numeric`, written from decimal.js strings, never floats.

import {
  boolean,
  customType,
  date,
  index,
  integer,
  jsonb,
  numeric,
  pgEnum,
  pgTable,
  primaryKey,
  smallint,
  text,
  bigint,
} from "drizzle-orm/pg-core";

/** Raw bytes. postgres.js returns a Buffer; we hand it Buffers too. */
export const bytea = customType<{ data: Buffer; driverData: Buffer }>({
  dataType: () => "bytea",
});

export const sideEnum = pgEnum("side", ["buy", "sell"]);

export const feeSourceEnum = pgEnum("fee_source", [
  "pool",
  "name",
  "onchain",
  "program-fixed",
  "default",
  "unknown",
]);

export const pools = pgTable("pools", {
  address: text("address").primaryKey(),
  /** Compact id used by `trades`. */
  id: integer("id").generatedAlwaysAsIdentity().unique().notNull(),
  dex: text("dex").notNull(),
  name: text("name"),
  baseMint: text("base_mint").notNull(),
  quoteMint: text("quote_mint").notNull(),
  feePct: numeric("fee_pct"),
  feeSource: feeSourceEnum("fee_source").notNull().default("unknown"),
  feeIsLowerBound: boolean("fee_is_lower_bound").notNull().default(false),
  reserveUsd: numeric("reserve_usd"),
  /** The pool account's program, read on chain: orca-whirlpool, raydium-clmm, raydium-amm-v4, raydium-cpmm, meteora-dlmm, meteora-damm-v2. Null until read. */
  program: text("program"),
  tracked: boolean("tracked").notNull().default(false),
  /** Activity tier from the tracked list (1 = busiest); null when not tracked. */
  tier: smallint("tier"),
  /** Collector polling interval in minutes (5 busy, 30 quiet); null when not tracked. */
  pollMinutes: smallint("poll_minutes"),
  updatedAt: integer("updated_at").notNull(),
});

export const tokens = pgTable("tokens", {
  mint: text("mint").primaryKey(),
  symbol: text("symbol"),
  name: text("name"),
  image: text("image"),
  decimals: smallint("decimals"),
  /** Token-2022 transfer fee in basis points read on chain (owner, 12 Dec 2026); 0 none; null not read. */
  transferFeeBps: smallint("transfer_fee_bps"),
  /** When the mint account was last read (UNIX seconds). */
  mintReadAt: integer("mint_read_at"),
});

export const trades = pgTable(
  "trades",
  {
    poolId: integer("pool_id").notNull(),
    timestamp: integer("timestamp").notNull(),
    txHash: bytea("tx_hash").notNull(),
    side: sideEnum("side").notNull(),
    baseAmount: numeric("base_amount").notNull(),
    quoteAmount: numeric("quote_amount").notNull(),
    blockNumber: bigint("block_number", { mode: "number" }).notNull(),
    sender: bytea("sender").notNull(),
    /** Fill price: quote tokens per base token (SPEC 4.1). */
    priceQuote: numeric("price_quote").notNull(),
    volumeUsd: numeric("volume_usd").notNull(),
  },
  (t) => [primaryKey({ columns: [t.poolId, t.timestamp, t.txHash, t.side, t.baseAmount] })],
);

export const poolFits = pgTable(
  "pool_fits",
  {
    poolAddress: text("pool_address").notNull(),
    /** Start of the hour, UNIX seconds. */
    hour: integer("hour").notNull(),
    slopeK: numeric("slope_k"),
    tradeCount: integer("trade_count").notNull(),
    medianTradeSizeUsd: numeric("median_trade_size_usd"),
  },
  (t) => [primaryKey({ columns: [t.poolAddress, t.hour] })],
);

export const audits = pgTable(
  "audits",
  {
    wallet: text("wallet").notNull(),
    createdAt: integer("created_at").notNull(),
    windowStart: integer("window_start").notNull(),
    windowEnd: integer("window_end").notNull(),
    summary: jsonb("summary").notNull(),
    legs: jsonb("legs").notNull(),
  },
  (t) => [primaryKey({ columns: [t.wallet, t.createdAt] })],
);

/**
 * Audits running as background jobs (owner, 9 Dec 2026): GET /api/audit starts one and returns
 * its id; the page polls its progress (screen 04). A finished job points at its saved audit.
 */
export const auditJobs = pgTable(
  "audit_jobs",
  {
    id: text("id").primaryKey(),
    wallet: text("wallet").notNull(),
    /** running, done or failed. */
    status: text("status").notNull(),
    /** Screen 04's figures (AuditProgress in src/data/audit.ts). */
    progress: jsonb("progress").notNull(),
    startedAt: integer("started_at").notNull(),
    updatedAt: integer("updated_at").notNull(),
    /** The saved audit's created_at, when done. */
    auditCreatedAt: integer("audit_created_at"),
    /** When failed: { error, message } as in the contract. */
    error: jsonb("error"),
    /** Step timings (AuditTimings), kept to measure speed on the deployed host. */
    timings: jsonb("timings"),
    /** The starting connection's `clientKey` (an HMAC, never the IP address), for the per-IP limit. */
    client: text("client"),
    /** Runs started (continuation jobs, owner, 10 Dec 2026): a run that reaches its time budget hands over to the next. */
    runs: integer("runs").notNull().default(0),
    /** UNIX seconds until which a run holds the job; a running job past it with work left is resumed. */
    leaseUntil: integer("lease_until"),
    /** What the next run carries over: legs already measured (Decimals encoded exactly) and retry counts. */
    state: jsonb("state"),
  },
  (t) => [index("audit_jobs_wallet_idx").on(t.wallet, t.startedAt), index("audit_jobs_client_idx").on(t.client, t.startedAt)],
);

/**
 * Screen 06's peer table (owner, 11 Dec 2026): for each leg of a saved audit, the peers its peer verdict
 * used (SPEC 4.5), read on demand by GET /api/audit/peers, never carried in a job's progress or state.
 */
export const auditPeers = pgTable(
  "audit_peers",
  {
    wallet: text("wallet").notNull(),
    /** The audit's `created_at`. */
    createdAt: integer("created_at").notNull(),
    txHash: text("tx_hash").notNull(),
    legOrder: integer("leg_order").notNull(),
    /** AuditPeersResponse in the contract (src/types/api.ts), as JSON. */
    data: jsonb("data").notNull(),
  },
  (t) => [primaryKey({ columns: [t.wallet, t.createdAt, t.txHash, t.legOrder] })],
);

/**
 * Time ranges of a pool's trades held completely in `trades` because an audit fetched them (owner,
 * 10 Dec 2026), so later audits read them instead of fetching again. One row per fetch, never
 * merged in place, so each keeps the time it was fetched (the evidence names "fetched now" or
 * "stored from an earlier audit"). The collector's own coverage is `collector_state`.
 */
export const poolRanges = pgTable(
  "pool_ranges",
  {
    poolId: integer("pool_id").notNull(),
    fromTs: integer("from_ts").notNull(),
    toTs: integer("to_ts").notNull(),
    fetchedAt: integer("fetched_at").notNull(),
  },
  (t) => [primaryKey({ columns: [t.poolId, t.fromTs, t.toTs, t.fetchedAt] })],
);

export const indexDaily = pgTable(
  "index_daily",
  {
    date: date("date").notNull(),
    groupType: text("group_type").notNull(),
    groupValue: text("group_value").notNull(),
    medianUnexplainedPct: numeric("median_unexplained_pct"),
    tradeCount: integer("trade_count").notNull(),
    /** Owner, 11 Dec 2026: the lead figure, median total cost (SPEC 4.3) of the index trades. */
    medianTotalPct: numeric("median_total_pct"),
    /** Nearest-rank 90th percentile of the unexplained cost. */
    p90UnexplainedPct: numeric("p90_unexplained_pct"),
    /** Share (0 to 1) of index trades graded C or worse. */
    shareCOrWorse: numeric("share_c_or_worse"),
    /** Share (0 to 1) of every collected trade that is high confidence. */
    highShare: numeric("high_share"),
    /** Tracked pools with a collected trade in the group. */
    pools: integer("pools"),
  },
  (t) => [primaryKey({ columns: [t.date, t.groupType, t.groupValue] })],
);

/** The tracked-tokens table of the index (owner, 11 Dec 2026): per UTC day and base token, as `index_daily`'s figures. */
export const indexTokens = pgTable(
  "index_tokens",
  {
    date: date("date").notNull(),
    mint: text("mint").notNull(),
    symbol: text("symbol"),
    /** The DEX with the most index trades for the token that day. */
    mainDex: text("main_dex"),
    pools: integer("pools").notNull(),
    tradeCount: integer("trade_count").notNull(),
    medianTotalPct: numeric("median_total_pct"),
    medianUnexplainedPct: numeric("median_unexplained_pct"),
    p90UnexplainedPct: numeric("p90_unexplained_pct"),
    shareCOrWorse: numeric("share_c_or_worse"),
    highShare: numeric("high_share"),
  },
  (t) => [primaryKey({ columns: [t.date, t.mint] })],
);

/** Per UTC day, base token and size band (owner, 12 Dec 2026, for the pre-trade check): bands with 20 or more index trades. */
export const indexTokenBands = pgTable(
  "index_token_bands",
  {
    date: date("date").notNull(),
    mint: text("mint").notNull(),
    /** lt100, 100to1k, 1kto10k or gte10k (SPEC 4.9). */
    band: text("band").notNull(),
    tradeCount: integer("trade_count").notNull(),
    medianTotalPct: numeric("median_total_pct").notNull(),
  },
  (t) => [primaryKey({ columns: [t.date, t.mint, t.band] })],
);

export const collectorState = pgTable(
  "collector_state",
  {
    poolAddress: text("pool_address").primaryKey(),
    /** Every trade up to this time is stored. Null until the first window completes. */
    lastTimestamp: integer("last_timestamp"),
    lastRunAt: integer("last_run_at"),
    lastError: text("last_error"),
    /** A pass working this pool holds it until this time; other passes skip it (local and GitHub passes, long backfills). */
    leaseUntil: integer("lease_until"),
  },
  (t) => [index("collector_state_last_run_idx").on(t.lastRunAt)],
);

/**
 * CoinGecko call counter (SPEC 7.6, 7.8, 11): calls per UTC day, endpoint and
 * HTTP status, so usage against the 500,000 allowance and the daily collector
 * budget is measured rather than assumed.
 */
export const apiCalls = pgTable(
  "api_calls",
  {
    day: date("day").notNull(),
    source: text("source").notNull(),
    endpoint: text("endpoint").notNull(),
    status: smallint("status").notNull(),
    count: integer("count").notNull(),
  },
  (t) => [primaryKey({ columns: [t.day, t.source, t.endpoint, t.status] })],
);

/** One row per collector run, so scheduled runs can be proven and measured. */
export const collectorRuns = pgTable("collector_runs", {
  id: integer("id").generatedAlwaysAsIdentity().primaryKey(),
  startedAt: integer("started_at").notNull(),
  finishedAt: integer("finished_at"),
  trigger: text("trigger").notNull(),
  poolsRun: integer("pools_run").notNull().default(0),
  tradesInserted: integer("trades_inserted").notNull().default(0),
  calls: integer("calls").notNull().default(0),
  errors: integer("errors").notNull().default(0),
});
