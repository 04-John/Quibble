// Name lookup for the pre-trade check (owner, 13 Dec 2026; SPEC 4.9 "Name lookup"): a name or symbol to Solana
// mints through CoinGecko's on-chain search. Results are kept 15 minutes per query; a connection may run 10 new
// searches a minute; past the daily call threshold none runs; every call is counted (source "search").
import Decimal from "decimal.js";
import { shortAddress } from "@/components/format";
import type { TokenMatch, TokenSearchResponse } from "@/types/api";
import { takeCallCounts, type CoinGeckoClient, type Pool, type TokenMeta } from "./coingecko";
import { recordCalls } from "./db";
import { savedOnlyMode, startLimit } from "./jobs";

export const SEARCH_CACHE_SECONDS = 900;
export const SEARCHES_PER_MINUTE = 10;
/** Tokens returned for a pick list. */
export const MAX_MATCHES = 5;
/** One token is a clear match when its liquidity is at least this many times the next token's. */
export const CLEAR_LEAD = 10;

const MINT = /^[1-9A-HJ-NP-Za-km-z]{32,44}$/;
/** Case, spaces and a leading "$" ignored ("$WIF" is "wif"). */
const norm = (s: string | null) => (s ?? "").trim().toLowerCase().replace(/^\$/, "");

/**
 * The search's pools grouped by base token, by liquidity (sum of `reserve_in_usd` over its pools in the results),
 * and the clear match: the leading token, when its symbol or name is the query and its liquidity is at least
 * `CLEAR_LEAD` times the next token's (or no other token was found).
 */
export function searchMatches(a: { query: string; pools: Pool[]; tokens: TokenMeta[] }): { match: string | null; matches: TokenMatch[] } {
  const meta = new Map(a.tokens.map((t) => [t.mint, t]));
  const byMint = new Map<string, { liquidity: Decimal; pools: number }>();
  for (const p of a.pools) {
    const g = byMint.get(p.baseMint) ?? { liquidity: new Decimal(0), pools: 0 };
    g.liquidity = g.liquidity.plus(p.reserveUsd ?? 0);
    g.pools += 1;
    byMint.set(p.baseMint, g);
  }
  const ranked = [...byMint.entries()].sort(([ma, x], [mb, y]) => y.liquidity.cmp(x.liquidity) || ma.localeCompare(mb));
  const matches: TokenMatch[] = ranked.map(([mint, g]) => ({ mint, shortMint: shortAddress(mint), symbol: meta.get(mint)?.symbol ?? null, name: meta.get(mint)?.name ?? null, liquidityUsd: g.liquidity.toNumber(), pools: g.pools }));
  const q = norm(a.query);
  const top = matches[0];
  const named = top !== undefined && (norm(top.symbol) === q || norm(top.name) === q);
  const clear = named && (ranked.length === 1 || ranked[0][1].liquidity.gte(ranked[1][1].liquidity.mul(CLEAR_LEAD)));
  return { match: clear ? top.mint : null, matches: matches.slice(0, MAX_MATCHES) };
}

export type SearchResult = { body: TokenSearchResponse } | { retryAfter: number } | { savedOnly: true };

// Per server instance: results by query, and each connection's recent searches.
const cache = new Map<string, TokenSearchResponse>();
const starts = new Map<string, number[]>();

/** A query's matches: a mint answers itself with no call; anything else from the cache or one CoinGecko search. */
export async function searchTokens(a: { client: CoinGeckoClient; query: string; now: number; clientKey: string }): Promise<SearchResult> {
  const query = a.query.trim();
  if (MINT.test(query)) return { body: { query, match: query, matches: [], searchedAt: null } };
  const key = norm(query);
  const hit = cache.get(key);
  if (hit && hit.searchedAt !== null && a.now - hit.searchedAt < SEARCH_CACHE_SECONDS) return { body: { ...hit, query } };
  const recent = (starts.get(a.clientKey) ?? []).filter((t) => t > a.now - 60);
  const limit = startLimit({ recentStarts: recent, now: a.now, perMinute: SEARCHES_PER_MINUTE });
  if (!limit.ok) return { retryAfter: limit.retryAfter };
  if (await savedOnlyMode(a.now)) return { savedOnly: true };
  starts.set(a.clientKey, [...recent, a.now]);
  try {
    const r = await a.client.searchPools({ query });
    const body: TokenSearchResponse = { query, ...searchMatches({ query, pools: r.pools, tokens: r.tokens }), searchedAt: a.now };
    cache.set(key, body);
    for (const [k, v] of cache) if (v.searchedAt !== null && a.now - v.searchedAt >= SEARCH_CACHE_SECONDS) cache.delete(k);
    return { body };
  } finally {
    await recordCalls("search", takeCallCounts()).catch(() => undefined);
  }
}
