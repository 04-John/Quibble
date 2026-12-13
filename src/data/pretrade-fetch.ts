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
import { WIDE_WINDOW_SECONDS } from "@/engine/impact";
import { poolFee, unverifiedFee, type PoolFee } from "@/engine/fee";
import { D } from "@/engine/decimal";
import { pretradePool } from "@/engine/pretrade";
import { MAX_AGE_SECONDS, WINDOW_SECONDS, type EngineTrade, type Side } from "@/engine/reference";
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

export interface FetchedInputs {
  mint: string;
  symbol: string | null;
  fetchedAt: number;
  pools: FetchedPool[];
}

/** The response for a fetched token. Pure apart from the engine. */
export function fetchedPretradeBody(a: { inputs: FetchedInputs; sizeUsd: number; side: Side; now: number }): PretradeResponse {
  const { inputs } = a;
  const pools = inputs.pools.map((p) => {
    const fee: PoolFee =
      p.feePct === null
        ? { feePct: null, feeSource: p.feeSource, feeIsLowerBound: false, confidenceCap: "low", label: p.feeUnknownReason === "fee_unverified" ? "Not judged: pool fee unverified" : "Not judged: pool fee unknown" }
        : { feePct: new D(p.feePct), feeSource: p.feeSource, feeIsLowerBound: p.feeIsLowerBound, confidenceCap: null, label: p.feeIsLowerBound ? "at least" : null };
    const trades: EngineTrade[] = p.trades;
    const fees = p.tradeFees;
    const e = pretradePool({ trades, now: a.now, fee, sizeUsd: String(a.sizeUsd), cache: tradeCostCache(), feeOf: fees ? (t) => fees[t.id] ?? p.feePct ?? "0" : undefined });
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
      fitTrades: e.fitTrades,
      typicalUnexplained: e.typicalUnexplained === null ? null : { p25: e.typicalUnexplained.p25.toNumber(), p75: e.typicalUnexplained.p75.toNumber(), trades: e.typicalUnexplained.trades },
      tradeCount: e.tradeCount,
      reserveUsd: p.reserveUsd === null ? null : Number(p.reserveUsd),
      reserveAt: inputs.fetchedAt,
      reserveAgeSeconds: a.now - inputs.fetchedAt,
    };
  });
  const withReserve = inputs.pools.filter((p) => p.reserveUsd !== null);
  return {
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
export async function loadFetchedInputs(a: { client: CoinGeckoClient; mint: string; now: number }): Promise<FetchedInputs | null> {
  let list: Awaited<ReturnType<CoinGeckoClient["tokenPools"]>>;
  try {
    list = await a.client.tokenPools({ mint: a.mint });
  } catch (e) {
    // A mint CoinGecko does not know has no pool to show.
    if (e instanceof CoinGeckoError && e.status === 404) return null;
    throw e;
  }
  const pools = list.pools
    .filter((p) => p.baseMint === a.mint)
    .sort((x, y) => (y.reserveUsd?.toNumber() ?? -1) - (x.reserveUsd?.toNumber() ?? -1))
    .slice(0, FETCH_POOLS);
  if (pools.length === 0) return null;
  const symbol = list.tokens.find((t) => t.mint === a.mint)?.symbol ?? null;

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

// Per server instance: the fetched inputs by mint, and each connection's recent fetch starts.
const cache = new Map<string, FetchedInputs>();
const starts = new Map<string, number[]>();

export type FetchedResult = { body: PretradeResponse } | { notFound: true } | { retryAfter: number } | { savedOnly: true };

/** A cached token is answered at once; otherwise the limit and the daily threshold are checked, then the calls made. */
export async function fetchedPretrade(a: { client: CoinGeckoClient; mint: string; sizeUsd: number; side: Side; now: number; clientKey: string }): Promise<FetchedResult> {
  const hit = cache.get(a.mint);
  if (hit && a.now - hit.fetchedAt < FETCH_CACHE_SECONDS) return { body: fetchedPretradeBody({ inputs: hit, sizeUsd: a.sizeUsd, side: a.side, now: a.now }) };
  const recent = (starts.get(a.clientKey) ?? []).filter((t) => t > a.now - 60);
  const limit = startLimit({ recentStarts: recent, now: a.now, perMinute: FETCHES_PER_MINUTE });
  if (!limit.ok) return { retryAfter: limit.retryAfter };
  if (await savedOnlyMode(a.now)) return { savedOnly: true };
  starts.set(a.clientKey, [...recent, a.now]);
  try {
    const inputs = await loadFetchedInputs({ client: a.client, mint: a.mint, now: a.now });
    if (!inputs) return { notFound: true };
    cache.set(a.mint, inputs);
    for (const [k, v] of cache) if (a.now - v.fetchedAt >= FETCH_CACHE_SECONDS) cache.delete(k);
    return { body: fetchedPretradeBody({ inputs, sizeUsd: a.sizeUsd, side: a.side, now: a.now }) };
  } finally {
    await recordCalls("pretrade", takeCallCounts()).catch(() => undefined);
  }
}
