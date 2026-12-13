// Pre-trade for a token quibble does not track (owner, 12 Dec 2026, late night; SPEC 4.9 "Any token"), behind
// the `anyTokenPretrade` flag. On request: the token's top pools from CoinGecko, each pool's fee from the same
// sources as an audit (the pool record, its name, the on-chain readers, PumpSwap's own fee tiers, and the
// transfer-fee check), and the pool's last 24 hours of trades from trades/range; then the same estimate as a
// tracked pool (`pretradePool`). A pool whose fee cannot be read is "Fee unknown: not estimated", never a guess.
// Results are kept 15 minutes per token; new fetches share the audit's per-connection limit and the daily
// call threshold; every call is counted (source "pretrade").
//
// `loadFetchedInputs` makes the calls and returns plain data (strings for amounts), which `fetchedPretradeBody`
// turns into the response; a saved fixture is the inputs and the body, so a test can recompute one from the other.
import { largestOut } from "./largest-size";
import { WIDE_WINDOW_SECONDS } from "@/engine/impact";
import { poolFee, unverifiedFee, type PoolFee } from "@/engine/fee";
import { D } from "@/engine/decimal";
import { AT_SIZE_SHARE, pretradePool } from "@/engine/pretrade";
import { EXTENDED_MAX_AGE_SECONDS, MAX_AGE_SECONDS, WINDOW_SECONDS, type EngineTrade, type Side } from "@/engine/reference";
import { tradeCostCache } from "@/engine/tradecost";
import type { PretradeResponse } from "@/types/api";
import { toEngine } from "./audit";
import { CoinGeckoError, takeCallCounts, type CoinGeckoClient, type Pool } from "./coingecko";
import { toTradeRow } from "./collector";
import { recordCalls } from "./db";
import { savedOnlyMode, startLimit } from "./jobs";
import { decodePoolFee, feeConfigAddress } from "./onchain-fee";
import { pumpSwapFeeModel, pumpSwapTradeFees } from "./pumpswap-audit";
import { getAccounts } from "./rpc";
import { readTransferFees } from "./transfer-fees";

/** How long a token's fetched pools and trades are reused (owner: 15 minutes). */
export const FETCH_CACHE_SECONDS = 900;
/** The token's pools fetched: its most liquid ones where it is the base token. */
export const FETCH_POOLS = 3;
/** trades/range pages followed per pool; past this the pool's oldest trades are left out and `tradesComplete` is false. */
export const FETCH_MAX_PAGES = 10;
/**
 * Owner, 13 Dec 2026: for a pool whose fetch was capped, one more page of trades over half the asked size from the
 * rest of the 24 hours (CoinGecko's documented `trade_volume_in_usd_greater_than`), and for the most recent this many
 * of them the trades in the reference look-back before each, so each is costed against its real reference.
 */
export const LARGE_TRADES_WITH_CONTEXT = 8;
/** New fetches a connection may start in a minute: the audit's limit (SPEC 11). */
export const FETCHES_PER_MINUTE = 3;
/** Rule 2b's widest reference age (5 minutes, SPEC 4.2), as `readPretrade` reads it. */
const LOOKBACK_SECONDS = 300;

/** A fetched pool as plain data. */
export interface FetchedPool {
  address: string;
  name: string | null;
  dex: string;
  baseMint: string;
  quoteMint: string;
  reserveUsd: string | null;
  /** The fee a trade made now pays (null: unknown or unverified), where it came from, and why it is missing. */
  feePct: string | null;
  feeSource: PoolFee["feeSource"];
  feeIsLowerBound: boolean;
  feeUnknownReason: "fee_unknown" | "fee_unverified" | null;
  /** PumpSwap tiers: each trade's own fee by trade id, as the audit's fit uses it. */
  tradeFees: Record<string, string> | null;
  trades: { id: string; txHash: string; block: number; timestamp: number; side: Side; baseAmount: string; quoteAmount: string; sizeUsd: string }[];
  /** False when `FETCH_MAX_PAGES` stopped the fetch before 24 hours were covered. */
  tradesComplete: boolean;
}

type FetchedTrade = FetchedPool["trades"][number];

/** A capped pool's large trades for one size (owner, 13 Dec 2026): the trades fetched, and which may be fit points. */
export interface LargeTrades {
  minUsd: number;
  trades: FetchedTrade[];
  pointIds: string[];
}

export interface FetchedInputs {
  mint: string;
  symbol: string | null;
  fetchedAt: number;
  pools: FetchedPool[];
}

/** The response for a fetched token. Pure apart from the engine. */
export function fetchedPretradeBody(a: { inputs: FetchedInputs; sizeUsd: number; side: Side; now: number; large?: Record<string, LargeTrades> }): PretradeResponse {
  const { inputs } = a;
  const pools = inputs.pools.map((p) => {
    const extra = a.large?.[p.address];
    const fee: PoolFee =
      p.feePct === null
        ? { feePct: null, feeSource: p.feeSource, feeIsLowerBound: false, confidenceCap: "low", label: p.feeUnknownReason === "fee_unverified" ? "Not judged: pool fee unverified" : "Not judged: pool fee unknown" }
        : { feePct: new D(p.feePct), feeSource: p.feeSource, feeIsLowerBound: p.feeIsLowerBound, confidenceCap: null, label: p.feeIsLowerBound ? "at least" : null };
    let trades: EngineTrade[] = p.trades;
    let pointIds: Set<string> | undefined;
    if (extra && extra.pointIds.length) {
      // The fetched window's trades and the large ones may be fit points; the trades before each large one only price it.
      const byId = new Map<string, EngineTrade>([...extra.trades, ...p.trades].map((t) => [t.id, t]));
      trades = [...byId.values()].sort((x, y) => x.block - y.block || x.timestamp - y.timestamp);
      pointIds = new Set([...p.trades.map((t) => t.id), ...extra.pointIds]);
    }
    const fees = p.tradeFees;
    const e = pretradePool({ trades, now: a.now, fee, sizeUsd: String(a.sizeUsd), cache: tradeCostCache(), feeOf: fees ? (t) => fees[t.id] ?? p.feePct ?? "0" : undefined, pointIds });
    return {
      poolAddress: p.address,
      poolName: p.name,
      dex: p.dex,
      feePct: e.feePct === null ? null : e.feePct.toNumber(),
      feeIsLowerBound: p.feeIsLowerBound,
      expectedImpactPct: e.expectedImpactPct === null ? null : e.expectedImpactPct.toNumber(),
      impactSource: e.impactSource,
      notEstimated: e.notEstimated,
      feeUnknownReason: p.feePct === null ? (p.feeUnknownReason ?? "fee_unknown") : null,
      tradesComplete: p.tradesComplete,
      largeTradesAdded: extra?.pointIds.length ?? 0,
      fetched: false,
      fitTrades: e.fitTrades,
      largestUnder1Pct: largestOut(e.largestUnder1Pct),
        likelyTotalPct: e.likelyTotalPct === null ? null : e.likelyTotalPct.toNumber(),
        typicalUnexplained: e.typicalUnexplained === null ? null : { p25: e.typicalUnexplained.p25.toNumber(), p75: e.typicalUnexplained.p75.toNumber(), trades: e.typicalUnexplained.trades },
      tradeCount: e.tradeCount,
      reserveUsd: p.reserveUsd === null ? null : Number(p.reserveUsd),
      reserveAt: inputs.fetchedAt,
      reserveAgeSeconds: a.now - inputs.fetchedAt,
    };
  });
  const withReserve = inputs.pools.filter((p) => p.reserveUsd !== null);
  return {
    tokenFacts: null,
    mint: inputs.mint,
    symbol: inputs.symbol,
    sizeUsd: a.sizeUsd,
    side: a.side,
    asOf: a.now,
    source: "fetched",
    fetchedAt: inputs.fetchedAt,
    liquidity: withReserve.length ? { reserveUsd: withReserve.reduce((s, p) => s + Number(p.reserveUsd), 0), snapshotAt: inputs.fetchedAt, pools: withReserve.length } : null,
    pools,
    // No index history for a token quibble does not track.
    bands: [],
  };
}

/** The pool's fee from the record, its name or the chain (SPEC 4.4's order, as an audit reads an untracked pool). */
async function readFees(pools: Pool[]): Promise<Map<string, PoolFee>> {
  const onchain = new Map<string, { feePct: string; isLowerBound: boolean } | null>();
  try {
    const addresses = pools.map((p) => p.address);
    const accounts = await getAccounts(addresses);
    const cfgOf = new Map<string, string>();
    accounts.forEach((acc, i) => {
      const c = acc ? feeConfigAddress(acc.owner, acc.data) : null;
      if (c) cfgOf.set(addresses[i], c);
    });
    const cfgAddrs = [...new Set(cfgOf.values())];
    const cfgs = new Map((cfgAddrs.length ? await getAccounts(cfgAddrs) : []).map((x, i) => [cfgAddrs[i], x]));
    accounts.forEach((acc, i) => {
      if (!acc) return;
      const cfg = cfgOf.has(addresses[i]) ? (cfgs.get(cfgOf.get(addresses[i])!) ?? null) : null;
      const r = decodePoolFee({ owner: acc.owner, data: acc.data, config: cfg?.data ?? null });
      onchain.set(addresses[i], r.ok ? { feePct: r.feePct.toFixed(), isLowerBound: r.feeIsLowerBound } : null);
    });
  } catch {
    // No on-chain read: each fee is what the record or the name gives, or unknown.
  }
  return new Map(
    pools.map((p) => {
      const chain = onchain.get(p.address) ?? null;
      return [p.address, poolFee({ dex: p.dex, recordFeePct: p.feePct, name: p.name, onchain: chain ? { ...chain, source: "onchain" } : null })];
    }),
  );
}

/** Makes the calls. Throws on a CoinGecko failure; an RPC failure leaves the fees it covers unknown. */
export async function loadFetchedInputs(a: {
  client: CoinGeckoClient;
  mint: string;
  now: number;
  /** The pools to fetch from the token's base pools, most liquid first; default the first `FETCH_POOLS`. */
  choose?: (base: Pool[]) => Pool[];
  /** CoinGecko calls this fetch may make in all, the pools list included; a pool the cap stops is `tradesComplete: false`. */
  maxCalls?: number;
}): Promise<FetchedInputs | null> {
  let calls = 1;
  let list: Awaited<ReturnType<CoinGeckoClient["tokenPools"]>>;
  try {
    list = await a.client.tokenPools({ mint: a.mint });
  } catch (e) {
    // A mint CoinGecko does not know has no pool to show.
    if (e instanceof CoinGeckoError && e.status === 404) return null;
    throw e;
  }
  const base = list.pools.filter((p) => p.baseMint === a.mint).sort((x, y) => (y.reserveUsd?.toNumber() ?? -1) - (x.reserveUsd?.toNumber() ?? -1));
  if (base.length === 0) return null;
  const pools = a.choose ? a.choose(base) : base.slice(0, FETCH_POOLS);
  const symbol = list.tokens.find((t) => t.mint === a.mint)?.symbol ?? null;
  if (pools.length === 0) return { mint: a.mint, symbol, fetchedAt: a.now, pools: [] };

  const fees = await readFees(pools);
  // Token-2022 transfer fees (SPEC 4.4, owner 12 Dec 2026): either token with one leaves the pool's fee unverified.
  // If the mints cannot be read, no fee can be confirmed whole, so every pool is unverified.
  let transferFee: Map<string, number | null> | null = null;
  try {
    transferFee = await readTransferFees([a.mint, ...pools.map((p) => p.quoteMint)], a.now);
  } catch {
    transferFee = null;
  }

  const from = a.now - Math.max(WIDE_WINDOW_SECONDS, WINDOW_SECONDS) - Math.max(LOOKBACK_SECONDS, MAX_AGE_SECONDS);
  const out = await Promise.all(
    pools.map(async (p): Promise<FetchedPool> => {
      const rows: EngineTrade[] = [];
      let cursor: string | null = null;
      let pages = 0;
      let complete = false;
      do {
        const c: string | null = cursor;
        if (a.maxCalls !== undefined && calls >= a.maxCalls) break;
        calls++;
        const page = await a.client.poolTradesRange({ pool: p.address, from, to: a.now, cursor: c });
        pages++;
        for (const tr of page.trades) {
          const r = toTradeRow(tr, { id: 0, baseMint: p.baseMint, quoteMint: p.quoteMint });
          if (r && r.timestamp >= from && r.timestamp <= a.now) rows.push(toEngine(r));
        }
        cursor = page.trades.length > 0 && page.nextCursor && page.nextCursor !== c ? page.nextCursor : null;
        if (!cursor) complete = true;
      } while (cursor && pages < FETCH_MAX_PAGES);
      rows.sort((x, y) => x.block - y.block || x.timestamp - y.timestamp);
      const trades = rows.map((t) => ({ id: t.id, txHash: t.txHash, block: t.block, timestamp: t.timestamp, side: t.side, baseAmount: String(t.baseAmount), quoteAmount: String(t.quoteAmount), sizeUsd: String(t.sizeUsd) }));

      let fee = fees.get(p.address)!;
      let tradeFees: Record<string, string> | null = null;
      if (p.dex === "pumpswap" && fee.feePct === null) {
        // PumpSwap (SPEC 4.4, owner 11 Dec 2026): the pool's fee tiers from chain; each trade pays its own tier,
        // and a trade made now pays the tier of the latest trade's market cap.
        const model = await pumpSwapFeeModel(p.address).catch(() => null);
        if (model) {
          const { feeOf } = pumpSwapTradeFees(model);
          const latest = rows[rows.length - 1];
          const now = model.kind === "flat" ? model.feePct : latest ? feeOf(latest) : null;
          if (now !== null) {
            fee = { feePct: now, feeSource: "onchain", feeIsLowerBound: false, confidenceCap: model.estimated ? "medium" : null, label: model.estimated ? "fee estimated" : null };
            if (model.kind === "tiers") tradeFees = Object.fromEntries(rows.map((t) => [t.id, feeOf(t).toFixed()]));
          }
        }
      }
      const unverified = transferFee === null || (transferFee.get(p.baseMint) ?? 0) > 0 || (transferFee.get(p.quoteMint) ?? 0) > 0;
      if (unverified && fee.feePct !== null) fee = unverifiedFee(fee);
      return {
        address: p.address,
        name: p.name,
        dex: p.dex,
        baseMint: p.baseMint,
        quoteMint: p.quoteMint,
        reserveUsd: p.reserveUsd?.toFixed() ?? null,
        feePct: fee.feePct?.toFixed() ?? null,
        feeSource: fee.feeSource,
        feeIsLowerBound: fee.feeIsLowerBound,
        feeUnknownReason: fee.feePct !== null ? null : fee.unverified ? "fee_unverified" : "fee_unknown",
        tradeFees,
        trades,
        tradesComplete: complete,
      };
    }),
  );
  return { mint: a.mint, symbol, fetchedAt: a.now, pools: out };
}

const toFetched = (t: EngineTrade): FetchedTrade => ({ id: t.id, txHash: t.txHash, block: t.block, timestamp: t.timestamp, side: t.side, baseAmount: String(t.baseAmount), quoteAmount: String(t.quoteAmount), sizeUsd: String(t.sizeUsd) });

/**
 * A capped pool's large trades (owner, 13 Dec 2026): one page of trades over `minUsd` between the 24-hour window's
 * start and the oldest trade fetched, newest first; the most recent `LARGE_TRADES_WITH_CONTEXT` of them, each with the
 * trades in the reference look-back before it (one page each). Null for a complete pool, or one whose trades pay
 * per-trade fees (PumpSwap tiers, whose model is not kept).
 */
export async function loadLargeTrades(a: { client: CoinGeckoClient; pool: FetchedPool; minUsd: number; now: number }): Promise<LargeTrades | null> {
  const p = a.pool;
  if (p.tradesComplete || p.tradeFees || p.feePct === null || p.trades.length === 0) return null;
  const windowStart = a.now - WIDE_WINDOW_SECONDS;
  const oldest = Math.min(...p.trades.map((t) => t.timestamp));
  if (oldest - 1 <= windowStart) return null;
  const ids = { id: 0, baseMint: p.baseMint, quoteMint: p.quoteMint };
  const rows = (trades: Awaited<ReturnType<CoinGeckoClient["poolTradesRange"]>>["trades"]) =>
    trades.map((tr) => toTradeRow(tr, ids)).filter((r): r is NonNullable<typeof r> => r !== null).map(toEngine);
  const page = await a.client.poolTradesRange({ pool: p.address, from: windowStart, to: oldest - 1, minUsd: a.minUsd });
  const large = rows(page.trades)
    .filter((t) => t.timestamp >= windowStart && t.timestamp < oldest)
    .sort((x, y) => y.timestamp - x.timestamp)
    .slice(0, LARGE_TRADES_WITH_CONTEXT);
  const lookback = EXTENDED_MAX_AGE_SECONDS;
  const context = await Promise.all(large.map((t) => a.client.poolTradesRange({ pool: p.address, from: t.timestamp - lookback, to: t.timestamp }).then((r) => rows(r.trades))));
  const byId = new Map<string, EngineTrade>([...context.flat(), ...large].map((t) => [t.id, t]));
  return { minUsd: a.minUsd, trades: [...byId.values()].map(toFetched), pointIds: large.map((t) => t.id) };
}

// Per server instance: the fetched inputs by mint, each capped pool's large trades by size, and each connection's recent fetch starts.
const cache = new Map<string, FetchedInputs>();
const largeCache = new Map<string, { fetchedAt: number; large: LargeTrades | null }>();
const starts = new Map<string, number[]>();

export type FetchedResult = { body: PretradeResponse } | { notFound: true } | { retryAfter: number } | { savedOnly: true };

/** A cached token is answered at once; otherwise the limit and the daily threshold are checked, then the calls made. */
export async function fetchedPretrade(a: {
  client: CoinGeckoClient;
  mint: string;
  sizeUsd: number;
  side: Side;
  now: number;
  clientKey: string;
  /** For a tracked token's top pools (`withTopPools`): their own cache entry and choice of pools. */
  cacheKey?: string;
  choose?: (base: Pool[]) => Pool[];
  /** For `withTopPools` (owner, 13 Dec 2026): the call cap of a fresh fetch, and no larger-trades pages. */
  maxCalls?: number;
  largeTrades?: boolean;
}): Promise<FetchedResult> {
  const cacheKey = a.cacheKey ?? a.mint;
  const minUsd = Number(AT_SIZE_SHARE.mul(a.sizeUsd));
  const fresh = (fetchedAt: number) => a.now - fetchedAt < FETCH_CACHE_SECONDS;
  const largeKey = (p: FetchedPool) => `${p.address}:${minUsd}`;
  const capped = (inputs: FetchedInputs) => inputs.pools.filter((p) => !p.tradesComplete);
  const missing = (inputs: FetchedInputs) => (a.largeTrades === false ? [] : capped(inputs)).filter((p) => !largeCache.has(largeKey(p)) || !fresh(largeCache.get(largeKey(p))!.fetchedAt));
  const respond = (inputs: FetchedInputs) => {
    const large: Record<string, LargeTrades> = {};
    for (const p of capped(inputs)) {
      const hit = largeCache.get(largeKey(p))?.large;
      if (hit) large[p.address] = hit;
    }
    return { body: fetchedPretradeBody({ inputs, sizeUsd: a.sizeUsd, side: a.side, now: a.now, large }) };
  };
  const hit = cache.get(cacheKey);
  let inputs = hit && fresh(hit.fetchedAt) ? hit : null;
  if (inputs && missing(inputs).length === 0) return respond(inputs);
  const recent = (starts.get(a.clientKey) ?? []).filter((t) => t > a.now - 60);
  const limit = startLimit({ recentStarts: recent, now: a.now, perMinute: FETCHES_PER_MINUTE });
  if (!limit.ok) return { retryAfter: limit.retryAfter };
  if (await savedOnlyMode(a.now)) return { savedOnly: true };
  starts.set(a.clientKey, [...recent, a.now]);
  try {
    if (!inputs) {
      inputs = await loadFetchedInputs({ client: a.client, mint: a.mint, now: a.now, choose: a.choose, maxCalls: a.maxCalls });
      if (!inputs) return { notFound: true };
      cache.set(cacheKey, inputs);
      for (const [k, v] of cache) if (!fresh(v.fetchedAt)) cache.delete(k);
    }
    const loaded = inputs;
    // The capped pools' large trades for this size; one that fails is left out and the pool keeps its window alone.
    await Promise.all(
      missing(loaded).map((p) =>
        loadLargeTrades({ client: a.client, pool: p, minUsd, now: loaded.fetchedAt }).then(
          (large) => void largeCache.set(largeKey(p), { fetchedAt: loaded.fetchedAt, large }),
          () => undefined,
        ),
      ),
    );
    for (const [k, v] of largeCache) if (!fresh(v.fetchedAt)) largeCache.delete(k);
    return respond(loaded);
  } finally {
    await recordCalls("pretrade", takeCallCounts()).catch(() => undefined);
  }
}

/** Owner, 13 Dec 2026: a tracked token's top pools on CoinGecko compared with its tracked liquidity. */
export const TOP_POOLS = 5;
/** Owner, 13 Dec 2026: no pools are added when the tracked pools hold at least this much liquidity (USD)... */
export const TOP_POOLS_SKIP_USD = 1_000_000;
/** ...or at least this share of the liquidity of the token's top pools. */
export const TOP_POOLS_SKIP_SHARE = 0.5;
/** Owner, 13 Dec 2026: CoinGecko calls a fresh top-pools fetch may make in all, the pools list included. */
export const TOP_POOLS_MAX_CALLS = 20;

/**
 * A tracked token with thin coverage (owner, 13 Dec 2026; SPEC 4.9 "Thin coverage"): its top pools on CoinGecko, up to
 * `TOP_POOLS` by liquidity among those with a trade in the last 24 hours (CoinGecko's own count; a pool it reports
 * none for is left out of both the comparison and the choice), the tracked ones left out, fetched on request and
 * added after the tracked pools with `fetched: true`. Nothing is added, and nothing called, when the tracked pools hold
 * at least `TOP_POOLS_SKIP_USD`; nothing is added when they hold at least `TOP_POOLS_SKIP_SHARE` of the top pools'
 * liquidity. A fresh fetch makes at most `TOP_POOLS_MAX_CALLS` CoinGecko calls (no larger-trades pages); a pool the
 * cap stops early is `tradesComplete: false` ("From its most recent trades only"). `liquidity` and `bands` stay the
 * tracked pools'. Never fails the tracked answer: when the fetch is limited, paused, refused or fails, the tracked
 * response is returned as it was. Kept 15 minutes with the token.
 */
export async function withTopPools(a: { client: CoinGeckoClient; body: PretradeResponse; now: number; clientKey: string }): Promise<PretradeResponse> {
  const tracked = new Set(a.body.pools.map((p) => p.poolAddress));
  const trackedUsd = new D(a.body.liquidity?.reserveUsd ?? 0);
  if (trackedUsd.gte(TOP_POOLS_SKIP_USD)) return a.body;
  const choose = (base: Pool[]) => {
    const top = base.filter((p) => p.txCount24h !== 0).slice(0, TOP_POOLS);
    const topUsd = top.reduce((s, p) => s.plus(p.reserveUsd ?? 0), new D(0));
    if (trackedUsd.gte(topUsd.mul(TOP_POOLS_SKIP_SHARE))) return [];
    return top.filter((p) => !tracked.has(p.address));
  };
  try {
    const r = await fetchedPretrade({
      client: a.client,
      mint: a.body.mint,
      sizeUsd: a.body.sizeUsd,
      side: a.body.side,
      now: a.now,
      clientKey: a.clientKey,
      cacheKey: `top:${a.body.mint}`,
      choose,
      maxCalls: TOP_POOLS_MAX_CALLS,
      largeTrades: false,
    });
    if (!("body" in r) || r.body.pools.length === 0) return a.body;
    return { ...a.body, fetchedAt: r.body.fetchedAt, pools: [...a.body.pools, ...r.body.pools.map((p) => ({ ...p, fetched: true }))] };
  } catch (e) {
    console.error("top pools fetch failed:", e instanceof Error ? e.message.slice(0, 200) : e);
    return a.body;
  }
}
