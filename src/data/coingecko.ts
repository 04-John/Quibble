// Typed CoinGecko client (SPEC 5, 7.6).
//
// - One function per SPEC 5 endpoint; every response is validated with Zod.
// - Amounts, prices and volumes arrive as strings and are parsed with decimal.js,
//   never parseFloat. OHLCV values arrive as JSON numbers (the API sends them
//   that way); they are turned into Decimals from their JSON text form.
// - A shared limiter keeps the app at 420 requests a minute, the collector at 80 (the key allows 500).
// - 429, 5xx and network errors are retried with backoff, three attempts in all.
// - Every call is counted by endpoint and status (see `takeCallCounts`).
//
// Server-only: the API key is read from the environment here and nowhere else.
// Nothing under client components may import this module (CLAUDE.md rule 5).

import Decimal from "decimal.js";
import { z } from "zod";
import { createRateLimiter, type RateLimiter } from "./ratelimit";

export const COINGECKO_BASE = "https://pro-api.coingecko.com/api/v3";
const N = "/onchain/networks/solana";

/**
 * Requests per minute for the app (audits, pre-trade, scripts). The key allows 500 (owner, 9 Dec
 * 2026: 420 for the app; the other 80 for the collector and retries).
 */
export const RATE_LIMIT_PER_MINUTE = 420;
/** Requests per minute for the collector, which runs in its own process: the rest of the key's 500. */
export const COLLECTOR_RATE_LIMIT_PER_MINUTE = 80;
export const MAX_ATTEMPTS = 3;

// ---------------------------------------------------------------- parsing

const DECIMAL_RE = /^-?\d+(\.\d+)?([eE][-+]?\d+)?$/;

/** A decimal string from the API, parsed with decimal.js. */
export const zDecimal = z
  .string()
  .regex(DECIMAL_RE, "not a decimal string")
  .transform((s) => new Decimal(s));
const zDecimalOrNull = z.union([zDecimal, z.null()]);
/** A JSON number (OHLCV only), converted via its shortest text form. */
const zNumDecimal = z.number().refine(Number.isFinite).transform((n) => new Decimal(String(n)));

const zIsoSeconds = z
  .string()
  .refine((s) => !Number.isNaN(Date.parse(s)), "not an ISO time")
  .transform((s) => Math.floor(Date.parse(s) / 1000));

/** "solana_<address>" relationship id → address. */
const zRelId = z.object({ data: z.object({ id: z.string(), type: z.string() }) }).transform((r) => {
  const i = r.data.id.indexOf("_");
  return i >= 0 && r.data.id.startsWith("solana_") ? r.data.id.slice(i + 1) : r.data.id;
});

const zTradeAttrs = z.object({
  block_number: z.number().int().nonnegative(),
  block_timestamp: zIsoSeconds,
  tx_hash: z.string().min(32),
  tx_from_address: z.string().min(32),
  kind: z.enum(["buy", "sell"]),
  from_token_address: z.string().min(32),
  to_token_address: z.string().min(32),
  from_token_amount: zDecimal,
  to_token_amount: zDecimal,
  price_from_in_usd: zDecimalOrNull,
  price_to_in_usd: zDecimalOrNull,
  volume_in_usd: zDecimal,
  is_anomalous: z.boolean().optional(),
});

/** Trade id "solana_{block}_{tx}_{n}_{unix}": n is the leg index inside the transaction (SPEC 13). */
function legIndexFromId(id: string): number | null {
  const parts = id.split("_");
  const n = Number(parts[parts.length - 2]);
  return parts.length >= 5 && Number.isInteger(n) ? n : null;
}

function toTrade(id: string, a: z.output<typeof zTradeAttrs>) {
  return {
    id,
    legIndex: legIndexFromId(id),
    blockNumber: a.block_number,
    timestamp: a.block_timestamp,
    txHash: a.tx_hash,
    sender: a.tx_from_address,
    kind: a.kind,
    fromToken: a.from_token_address,
    toToken: a.to_token_address,
    fromAmount: a.from_token_amount,
    toAmount: a.to_token_amount,
    priceFromUsd: a.price_from_in_usd,
    priceToUsd: a.price_to_in_usd,
    volumeUsd: a.volume_in_usd,
    isAnomalous: a.is_anomalous ?? false,
  };
}

const zPoolTrade = z
  .object({ id: z.string(), type: z.literal("trade"), attributes: zTradeAttrs })
  .transform((t) => toTrade(t.id, t.attributes));
export type PoolTrade = z.output<typeof zPoolTrade>;

const zWalletTrade = z
  .object({
    id: z.string(),
    type: z.literal("trade"),
    attributes: zTradeAttrs.extend({ pool_address: z.string().min(32), pool_dex: z.string() }),
  })
  .transform((t) => ({ ...toTrade(t.id, t.attributes), poolAddress: t.attributes.pool_address, dex: t.attributes.pool_dex }));
export type WalletTrade = z.output<typeof zWalletTrade>;

const zCursorMeta = z.object({ next_cursor: z.string().nullable().optional() }).optional();

const zTradesPage = <T extends z.ZodTypeAny>(row: T) =>
  z.object({ data: z.array(row), meta: zCursorMeta }).transform((r) => ({
    trades: r.data as z.output<T>[],
    nextCursor: r.meta?.next_cursor ?? null,
  }));

const zTxBucket = z.object({
  buys: z.number(),
  sells: z.number(),
  // Null in some pools' short buckets (seen in tokens/{mint}/pools, 13 Dec 2026).
  buyers: z.number().nullable().optional(),
  sellers: z.number().nullable().optional(),
  unique_traders: z.number().nullable().optional(),
});
const zPeriods = <T extends z.ZodTypeAny>(v: T) =>
  z.object({ m5: v.optional(), m15: v.optional(), m30: v.optional(), h1: v.optional(), h6: v.optional(), h24: v.optional() });

const zPoolAttrs = z.object({
  address: z.string().min(32),
  name: z.string().nullable(),
  pool_fee_percentage: zDecimalOrNull.optional(),
  reserve_in_usd: zDecimalOrNull.optional(),
  base_token_price_quote_token: zDecimalOrNull.optional(),
  base_token_balance: zDecimalOrNull.optional(),
  quote_token_balance: zDecimalOrNull.optional(),
  pool_created_at: z.string().nullable().optional(),
  transactions: zPeriods(zTxBucket).optional(),
  volume_usd: zPeriods(zDecimalOrNull).optional(),
});

const zPoolResource = z
  .object({
    id: z.string(),
    type: z.literal("pool"),
    attributes: zPoolAttrs,
    relationships: z.object({ base_token: zRelId, quote_token: zRelId, dex: zRelId }),
  })
  .transform((p) => {
    const a = p.attributes;
    const h24 = a.transactions?.h24;
    return {
      address: a.address,
      name: a.name,
      dex: p.relationships.dex,
      baseMint: p.relationships.base_token,
      quoteMint: p.relationships.quote_token,
      feePct: a.pool_fee_percentage ?? null,
      reserveUsd: a.reserve_in_usd ?? null,
      basePriceInQuote: a.base_token_price_quote_token ?? null,
      baseBalance: a.base_token_balance ?? null,
      quoteBalance: a.quote_token_balance ?? null,
      createdAt: a.pool_created_at ? Math.floor(Date.parse(a.pool_created_at) / 1000) : null,
      txCount24h: h24 ? h24.buys + h24.sells : null,
      uniqueTraders24h: h24?.unique_traders ?? null,
      volumeUsd24h: a.volume_usd?.h24 ?? null,
      txCount1h: a.transactions?.h1 ? a.transactions.h1.buys + a.transactions.h1.sells : null,
    };
  });
export type Pool = z.output<typeof zPoolResource>;

const zTokenAttrs = z.object({
  address: z.string().min(32),
  name: z.string().nullable(),
  symbol: z.string().nullable(),
  decimals: z.number().int().nullable().optional(),
  image_url: z.string().nullable().optional(),
  /** Token info only: "yes", "no" or "unknown" in the saved responses; kept raw and mapped in `token-facts.ts`. */
  is_honeypot: z.unknown().optional(),
});
const zIncludedToken = z
  .object({ id: z.string(), type: z.literal("token"), attributes: zTokenAttrs })
  .transform((t) => ({
    mint: t.attributes.address,
    name: t.attributes.name,
    symbol: t.attributes.symbol,
    decimals: t.attributes.decimals ?? null,
    image: t.attributes.image_url ?? null,
  }));
export type TokenMeta = z.output<typeof zIncludedToken>;
const zIncludedDex = z.object({ id: z.string(), type: z.literal("dex"), attributes: z.object({ name: z.string() }) });
const zIncludedOther = z.object({ id: z.string(), type: z.string() });
const zIncluded = z
  .array(z.union([zIncludedToken, zIncludedDex.transform((d) => ({ dexId: d.id, dexName: d.attributes.name })), zIncludedOther]))
  .optional()
  .transform((items) => {
    const tokens: TokenMeta[] = [];
    const dexNames: Record<string, string> = {};
    for (const it of items ?? []) {
      if ("mint" in it) tokens.push(it);
      else if ("dexId" in it) dexNames[it.dexId] = it.dexName;
    }
    return { tokens, dexNames };
  });

const zPoolResponse = z
  .object({ data: zPoolResource, included: zIncluded })
  .transform((r) => ({ pool: r.data, ...r.included }));
const zPoolListResponse = z
  .object({ data: z.array(zPoolResource), included: zIncluded })
  .transform((r) => ({ pools: r.data, ...r.included }));

/**
 * `/onchain/search/pools` (owner, 13 Dec 2026: name lookup): up to 20 pools matching a pool address, token name,
 * symbol or address. The response names no network (tests/fixtures/coingecko/search-pools-*.json), so Solana's are
 * kept by their "solana_" id.
 */
const zSearchResponse = z
  .object({ data: z.array(z.object({ id: z.string() }).passthrough()), included: z.unknown().optional() })
  .transform((r) => zPoolListResponse.parse({ data: r.data.filter((d) => d.id.startsWith("solana_")), included: r.included }));

const zTokenInfoResponse = z
  .object({ data: z.object({ id: z.string(), type: z.literal("token"), attributes: zTokenAttrs }) })
  .transform((r) => ({
    mint: r.data.attributes.address,
    name: r.data.attributes.name,
    symbol: r.data.attributes.symbol,
    decimals: r.data.attributes.decimals ?? null,
    image: r.data.attributes.image_url ?? null,
    isHoneypot: r.data.attributes.is_honeypot,
  }));

const zCandle = z.tuple([z.number().int(), zNumDecimal, zNumDecimal, zNumDecimal, zNumDecimal, zNumDecimal]).transform(
  ([t, open, high, low, close, volume]) => ({ t, open, high, low, close, volume }),
);
export type Candle = z.output<typeof zCandle>;
const zOhlcvResponse = z
  .object({ data: z.object({ attributes: z.object({ ohlcv_list: z.array(zCandle) }) }) })
  .transform((r) => r.data.attributes.ohlcv_list);

/** Exported for the fixture tests, which parse every saved response. */
export const schemas = {
  poolTradesPage: zTradesPage(zPoolTrade),
  walletTradesPage: zTradesPage(zWalletTrade),
  pool: zPoolResponse,
  poolList: zPoolListResponse,
  search: zSearchResponse,
  tokenInfo: zTokenInfoResponse,
  ohlcv: zOhlcvResponse,
};

// ---------------------------------------------------------------- calls

export class CoinGeckoError extends Error {
  constructor(
    message: string,
    readonly endpoint: string,
    readonly status: number | null,
  ) {
    super(message);
    this.name = "CoinGeckoError";
  }
}

/** Calls made since the last `takeCallCounts`, by endpoint and status (0 = network error). */
const counts = new Map<string, number>();
function count(endpoint: string, status: number) {
  const k = `${endpoint}\t${status}`;
  counts.set(k, (counts.get(k) ?? 0) + 1);
}

export interface CallCount {
  endpoint: string;
  status: number;
  count: number;
}

/** Return and reset the per-endpoint call counts, for flushing to the `api_calls` table. */
export function takeCallCounts(): CallCount[] {
  const out = [...counts].map(([k, n]) => {
    const [endpoint, status] = k.split("\t");
    return { endpoint, status: Number(status), count: n };
  });
  counts.clear();
  return out;
}

export interface ClientOptions {
  apiKey: string;
  fetch?: typeof fetch;
  limiter?: RateLimiter;
  sleep?: (ms: number) => Promise<void>;
  timeoutMs?: number;
}

type Query = Record<string, string | number | boolean | undefined | null>;

const sleepReal = (ms: number) => new Promise<void>((r) => setTimeout(r, ms));

/** Shared by every client in this process, so all callers draw on one budget. */
export const sharedLimiter = createRateLimiter({ maxPerWindow: RATE_LIMIT_PER_MINUTE, windowMs: 60_000 });

export function createClient(opts: ClientOptions) {
  const doFetch = opts.fetch ?? fetch;
  const limiter = opts.limiter ?? sharedLimiter;
  const sleep = opts.sleep ?? sleepReal;
  const timeoutMs = opts.timeoutMs ?? 30_000;

  async function get<T extends z.ZodTypeAny>(endpoint: string, path: string, query: Query, schema: T): Promise<z.output<T>> {
    const qs = new URLSearchParams(
      Object.entries(query)
        .filter(([, v]) => v !== undefined && v !== null)
        .map(([k, v]) => [k, String(v)]),
    ).toString();
    const url = `${COINGECKO_BASE}${path}${qs ? `?${qs}` : ""}`;
    let lastError = "";
    for (let attempt = 1; attempt <= MAX_ATTEMPTS; attempt++) {
      await limiter.acquire();
      let res: Response;
      try {
        res = await doFetch(url, {
          headers: { accept: "application/json", "x-cg-pro-api-key": opts.apiKey },
          signal: AbortSignal.timeout(timeoutMs),
        });
      } catch (err) {
        count(endpoint, 0);
        lastError = `network error: ${(err as { cause?: { code?: string } }).cause?.code ?? (err as Error).name}`;
        if (attempt < MAX_ATTEMPTS) await sleep(backoffMs(attempt, null));
        continue;
      }
      count(endpoint, res.status);
      if (res.status === 429 || res.status >= 500) {
        lastError = `HTTP ${res.status}`;
        await res.body?.cancel().catch(() => undefined);
        if (attempt < MAX_ATTEMPTS) await sleep(backoffMs(attempt, res.headers.get("retry-after")));
        continue;
      }
      if (!res.ok) {
        const body = (await res.text().catch(() => "")).slice(0, 300);
        throw new CoinGeckoError(`HTTP ${res.status} from ${endpoint}: ${body}`, endpoint, res.status);
      }
      let json: unknown;
      try {
        json = await res.json();
      } catch (err) {
        // The body can time out or break off after the headers arrive: retry like a network error.
        lastError = `body read failed: ${(err as Error).name}`;
        if (attempt < MAX_ATTEMPTS) await sleep(backoffMs(attempt, null));
        continue;
      }
      const parsed = schema.safeParse(json);
      if (!parsed.success) {
        throw new CoinGeckoError(`unexpected response shape from ${endpoint}: ${parsed.error.message.slice(0, 500)}`, endpoint, res.status);
      }
      return parsed.data;
    }
    throw new CoinGeckoError(`${endpoint} failed after ${MAX_ATTEMPTS} attempts: ${lastError}`, endpoint, null);
  }

  return {
    /** `/networks/solana/wallets/{address}/trades`: a wallet's swaps, one row per pool leg. 30-day max window. */
    walletTrades(a: { address: string; from: number; to: number; cursor?: string | null }) {
      return get("wallet_trades", `${N}/wallets/${a.address}/trades`, { from: a.from, to: a.to, per_page: 300, cursor: a.cursor }, schemas.walletTradesPage);
    },
    /** `/networks/solana/pools/{pool}/trades/range`: newest first, inclusive bounds, 30-day max window. */
    /** `minUsd`: CoinGecko's documented `trade_volume_in_usd_greater_than` (docs.coingecko.com, pool-trades-contract-address-range; checked 13 Dec 2026). */
    poolTradesRange(a: { pool: string; from: number; to: number; cursor?: string | null; minUsd?: number }) {
      return get("pool_trades_range", `${N}/pools/${a.pool}/trades/range`, { from: a.from, to: a.to, per_page: 300, cursor: a.cursor, trade_volume_in_usd_greater_than: a.minUsd }, schemas.poolTradesPage);
    },
    /** `/networks/solana/pools/{pool}/trades`: rolling feed, last 300 trades. */
    poolTrades(a: { pool: string; tradingPeriod?: "1d" | "7d" | "30d"; cursor?: string | null }) {
      return get("pool_trades", `${N}/pools/${a.pool}/trades`, { trading_period: a.tradingPeriod, cursor: a.cursor }, schemas.poolTradesPage);
    },
    /** `/networks/solana/pools/{pool}/ohlcv/{timeframe}`: candles in the quote token, newest first. `beforeTimestamp` includes the candle containing it (SPEC 5). */
    poolOhlcv(a: { pool: string; timeframe: "second" | "minute" | "hour" | "day"; aggregate?: number; beforeTimestamp: number; limit: number; currency?: "token" | "usd" }) {
      return get(
        `pool_ohlcv_${a.timeframe}`,
        `${N}/pools/${a.pool}/ohlcv/${a.timeframe}`,
        { aggregate: a.aggregate ?? 1, before_timestamp: a.beforeTimestamp, limit: a.limit, currency: a.currency ?? "token" },
        schemas.ohlcv,
      );
    },
    /** `/networks/solana/pools/{address}`: fee (often empty), reserve, balances, tokens and dex. */
    pool(a: { address: string }) {
      return get("pool", `${N}/pools/${a.address}`, { include: "base_token,quote_token,dex", include_composition: true }, schemas.pool);
    },
    /** `/networks/solana/pools/multi/{addresses}`: up to `POOLS_PER_MULTI` pools in one call, same fields as `pool`. Order is not guaranteed; match by address. */
    poolsMulti(a: { addresses: string[] }) {
      if (a.addresses.length === 0 || a.addresses.length > POOLS_PER_MULTI) throw new Error(`poolsMulti takes 1 to ${POOLS_PER_MULTI} addresses`);
      return get("pools_multi", `${N}/pools/multi/${a.addresses.join(",")}`, { include: "base_token,quote_token,dex", include_composition: true }, schemas.poolList);
    },
    /** `/networks/solana/tokens/{mint}/pools`: a token's top pools, 20 a page. */
    tokenPools(a: { mint: string; page?: number }) {
      return get("token_pools", `${N}/tokens/${a.mint}/pools`, { include: "base_token,quote_token,dex", page: a.page }, schemas.poolList);
    },
    /** `/onchain/search/pools`: pools whose token name, symbol or address matches, Solana's only, 20 at most. */
    searchPools(a: { query: string }) {
      return get("search_pools", `/onchain/search/pools`, { query: a.query, network: "solana", include: "base_token,quote_token,dex" }, schemas.search);
    },
    /** `/networks/solana/tokens/{mint}/info`: symbol, name, image, decimals. */
    tokenInfo(a: { mint: string }) {
      return get("token_info", `${N}/tokens/${a.mint}/info`, {}, schemas.tokenInfo);
    },
    /** `/pools/megafilter` on Solana: used once to choose the tracked pools (SPEC 7.3). */
    megafilter(a: { params: Query }) {
      return get("megafilter", `/onchain/pools/megafilter`, { networks: "solana", include: "base_token,quote_token,dex", ...a.params }, schemas.poolList);
    },
  };
}

export type CoinGeckoClient = ReturnType<typeof createClient>;

/** Pools per /pools/multi call (the endpoint's documented limit is 30 addresses). */
export const POOLS_PER_MULTI = 30;

/** Exponential backoff with jitter; honours Retry-After (seconds) when given. */
export function backoffMs(attempt: number, retryAfter: string | null): number {
  const ra = retryAfter !== null ? Number(retryAfter) : NaN;
  if (Number.isFinite(ra) && ra >= 0) return Math.min(ra * 1000, 60_000);
  return 1000 * 2 ** (attempt - 1) + Math.floor(Math.random() * 250);
}

let defaultClient: CoinGeckoClient | null = null;
/** The process-wide client, keyed from COINGECKO_API_KEY. */
let collectorClient: CoinGeckoClient | null = null;

/** The collector's client: its own limiter at `COLLECTOR_RATE_LIMIT_PER_MINUTE`, so it and an audit together stay within the key's 500. */
export function coingeckoForCollector(): CoinGeckoClient {
  if (!collectorClient) {
    const apiKey = process.env.COINGECKO_API_KEY;
    if (!apiKey) throw new Error("COINGECKO_API_KEY is not set");
    collectorClient = createClient({ apiKey, limiter: createRateLimiter({ maxPerWindow: COLLECTOR_RATE_LIMIT_PER_MINUTE, windowMs: 60_000 }) });
  }
  return collectorClient;
}

export function coingecko(): CoinGeckoClient {
  if (!defaultClient) {
    const apiKey = process.env.COINGECKO_API_KEY;
    if (!apiKey) throw new Error("COINGECKO_API_KEY is not set");
    defaultClient = createClient({ apiKey });
  }
  return defaultClient;
}
