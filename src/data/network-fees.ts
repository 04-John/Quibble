// Network fee and tips for one audited swap (SPEC 4.10, definitions decided 7 Dec 2026; owner, 13 Dec 2026): read
// from the swap's own transaction once, when its evidence page opens, and kept. Outside the extra cost: shown apart
// from the cost split. Network fee = `meta.fee` (base + priority); base = 5,000 lamports × signatures; priority =
// the rest. Tip = SOL the transaction sent to Jito's eight published tip accounts (their balance rise in it).
// USD: SOL at the close of the swap's minute on the tracked Raydium SOL/USDC pool (CoinGecko, in USD); null when
// that candle cannot be read.
import Decimal from "decimal.js";
import type { CoinGeckoClient } from "./coingecko";
import { takeCallCounts } from "./coingecko";
import { recordCalls } from "./db";
import { savedOnlyMode, startLimit } from "./jobs";
import { getFeeTransaction, type FeeTransaction } from "./rpc";
import type { SwapFeesResponse } from "@/types/api";

/** Jito's tip accounts, from its block engine's `getTipAccounts` (saved 7 Dec 2026: tests/fixtures/onchain/jito-tip-accounts.json). */
export const JITO_TIP_ACCOUNTS: ReadonlySet<string> = new Set([
  "Cw8CFyM9FkoMi7K7Crf6HNQqf4uEMzpKw6QNghXLvLkY",
  "ADaUMid9yfUytqMBgopwjb2DTLSokTSzL1zt6iGPaS49",
  "DfXygSm4jCyNCybVYYK6DwvWqjKee8pbDmJGcLWNDXjh",
  "ADuUkR4vqLUMWXxW9gh6D6L8pMSawimctcNZ5pGwDcEt",
  "96gYZGLnJYVFmbjzopPSU6QiEV5fGqZNyN9nmNhvrZU5",
  "3AVi9Tg9Uo68tJfuvoKvqKNWKkC5wPdSSdeBnizKZ6jT",
  "HFqU5x63VTqvQss8hp11i4wVV8bD44PvwucfZ2bU7gRe",
  "DttWaMuVvTiduZRnguLF7jNxTgiMBZ1hyAumKUiL2KRL",
]);
export const LAMPORTS_PER_SIGNATURE = 5000;
/** The tracked Raydium SOL/USDC pool whose 1-minute candle prices SOL in USD. */
export const SOL_USD_POOL = "58oQChx4yWmvKdwLLZzBi4ChoCc2fqCUWBkwMihLYQo2";
export const FEE_LOOKUPS_PER_MINUTE = 20;
const LAMPORTS = new Decimal(1e9);

export interface NetworkFeeLamports {
  signatures: number;
  feeLamports: number;
  baseLamports: number;
  priorityLamports: number;
  tipLamports: number;
  tipAccounts: string[];
  blockTime: number | null;
}

/** SPEC 4.10: the fee split and any Jito tip, in lamports, from the transaction. */
export function networkFeeLamports(tx: FeeTransaction): NetworkFeeLamports {
  const keys = [...tx.transaction.message.accountKeys, ...(tx.meta.loadedAddresses?.writable ?? []), ...(tx.meta.loadedAddresses?.readonly ?? [])];
  let tipLamports = 0;
  const tipAccounts: string[] = [];
  keys.forEach((k, i) => {
    if (!JITO_TIP_ACCOUNTS.has(k)) return;
    const rise = (tx.meta.postBalances[i] ?? 0) - (tx.meta.preBalances[i] ?? 0);
    if (rise > 0) {
      tipLamports += rise;
      tipAccounts.push(k);
    }
  });
  const signatures = tx.transaction.signatures.length;
  const baseLamports = Math.min(LAMPORTS_PER_SIGNATURE * signatures, tx.meta.fee);
  return { signatures, feeLamports: tx.meta.fee, baseLamports, priorityLamports: tx.meta.fee - baseLamports, tipLamports, tipAccounts, blockTime: tx.blockTime };
}

const sol = (lamports: number) => new Decimal(lamports).div(LAMPORTS);
const usd = (lamports: number, solUsd: Decimal | null) => (solUsd === null ? null : sol(lamports).mul(solUsd).toDecimalPlaces(6).toNumber());

/** The response for a transaction, from its lamports and SOL's USD price (null: USD not shown). */
export function swapFeesBody(a: { txHash: string; fees: NetworkFeeLamports; solUsd: { price: Decimal; at: number } | null; readAt: number }): SwapFeesResponse {
  const p = a.solUsd?.price ?? null;
  return {
    txHash: a.txHash,
    blockTime: a.fees.blockTime,
    signatures: a.fees.signatures,
    networkFeeSol: sol(a.fees.feeLamports).toNumber(),
    baseFeeSol: sol(a.fees.baseLamports).toNumber(),
    priorityFeeSol: sol(a.fees.priorityLamports).toNumber(),
    tipSol: sol(a.fees.tipLamports).toNumber(),
    tipAccounts: a.fees.tipAccounts,
    networkFeeUsd: usd(a.fees.feeLamports, p),
    priorityFeeUsd: usd(a.fees.priorityLamports, p),
    tipUsd: usd(a.fees.tipLamports, p),
    solUsd: p === null ? null : p.toNumber(),
    solUsdAt: a.solUsd?.at ?? null,
    outsideExtraCost: true,
    readAt: a.readAt,
  };
}

export type SwapFeesResult = { body: SwapFeesResponse } | { notFound: true } | { retryAfter: number };

// Per server instance: answers by signature (a transaction's fees never change), and each connection's lookups.
const cache = new Map<string, SwapFeesResponse>();
const CACHE_MAX = 2000;
const starts = new Map<string, number[]>();

/** A transaction's network fee and tip: from the cache, or one RPC call and at most one CoinGecko call. Throws when the RPC fails. */
export async function swapFees(a: { client: CoinGeckoClient; signature: string; now: number; clientKey: string; readTx?: typeof getFeeTransaction }): Promise<SwapFeesResult> {
  const hit = cache.get(a.signature);
  if (hit) return { body: hit };
  const recent = (starts.get(a.clientKey) ?? []).filter((t) => t > a.now - 60);
  const limit = startLimit({ recentStarts: recent, now: a.now, perMinute: FEE_LOOKUPS_PER_MINUTE });
  if (!limit.ok) return { retryAfter: limit.retryAfter };
  starts.set(a.clientKey, [...recent, a.now]);
  const tx = await (a.readTx ?? getFeeTransaction)(a.signature);
  if (!tx) return { notFound: true };
  const fees = networkFeeLamports(tx);
  let solUsd: { price: Decimal; at: number } | null = null;
  if (fees.blockTime !== null && !(await savedOnlyMode(a.now).catch(() => true))) {
    try {
      const candles = await a.client.poolOhlcv({ pool: SOL_USD_POOL, timeframe: "minute", beforeTimestamp: fees.blockTime, limit: 1, currency: "usd" });
      const c = candles[0];
      // Only the candle of the swap's own minute.
      if (c && c.t <= fees.blockTime && fees.blockTime - c.t < 60) solUsd = { price: c.close, at: c.t };
    } catch {
      solUsd = null;
    } finally {
      await recordCalls("swap_fees", takeCallCounts()).catch(() => undefined);
    }
  }
  const body = swapFeesBody({ txHash: a.signature, fees, solUsd, readAt: a.now });
  // Kept only with its USD, or when the swap has no time to price it at; a missing price is tried again next time.
  if (solUsd !== null || fees.blockTime === null) {
    cache.set(a.signature, body);
    if (cache.size > CACHE_MAX) cache.delete(cache.keys().next().value!);
  }
  return { body };
}

/** Tests only. */
export function clearSwapFeesCache() {
  cache.clear();
  starts.clear();
}
