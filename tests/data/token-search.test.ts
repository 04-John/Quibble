// Name lookup (owner, 13 Dec 2026; SPEC 4.9 "Name lookup") on CoinGecko's real search responses
// (tests/fixtures/coingecko/search-pools-*.json, 13 Dec 2026): grouping by base token, the clear-match rule, the
// pick list, the 15-minute cache, the per-connection limit, the daily threshold and the calls counted.
import { readFileSync } from "node:fs";
import { beforeEach, describe, expect, it, vi } from "vitest";

let savedOnly = false;
vi.mock("@/data/jobs", async (orig) => ({ ...(await orig<typeof import("@/data/jobs")>()), savedOnlyMode: async () => savedOnly }));
const recordCalls = vi.fn(async () => undefined);
vi.mock("@/data/db", async (orig) => ({ ...(await orig<typeof import("@/data/db")>()), recordCalls: (...a: unknown[]) => recordCalls(...(a as [])) }));

const { createClient } = await import("@/data/coingecko");
const { searchMatches, searchTokens, SEARCHES_PER_MINUTE } = await import("@/data/token-search");
const { TokenSearchResponse } = await import("@/types/api");

const raw = (name: string) => JSON.parse(readFileSync(`tests/fixtures/coingecko/search-pools-${name}.json`, "utf8"));
/** A client answering every search with one saved response, counting the searches. */
function client(name: string) {
  const calls = { n: 0 };
  const c = createClient({ apiKey: "test", fetch: (async () => (calls.n++, new Response(JSON.stringify(raw(name).response)))) as never, sleep: async () => undefined });
  return Object.assign(c, { calls });
}
const matchesOf = async (name: string, query: string) => {
  const r = await client(name).searchPools({ query });
  return searchMatches({ query, pools: r.pools, tokens: r.tokens });
};
const WIF = "EKpQGSJtjMFqKZ9KQanSqYXRcF8fBopzLHYxdM65zcjm";
const NOW = 1_797_150_000;

beforeEach(() => {
  savedOnly = false;
  recordCalls.mockClear();
});

describe("searchMatches", () => {
  it("'WIF' and 'dogwifhat' open dogwifhat at once: its symbol or name is the query and it leads by over 10 times", async () => {
    for (const [name, q] of [["wif", "WIF"], ["dogwifhat", "dogwifhat"]]) {
      const m = await matchesOf(name, q);
      expect(m.match).toBe(WIF);
      expect(m.matches[0]).toMatchObject({ mint: WIF, symbol: "$WIF", name: "dogwifhat", shortMint: "EKpQ…zcjm" });
      expect(m.matches[0].liquidityUsd).toBeGreaterThanOrEqual(10 * m.matches[1].liquidityUsd);
      expect(m.matches.length).toBe(5);
    }
  });

  it("'bonk' is a pick list: a different token named Bonk holds more liquidity in the results than BONK", async () => {
    const m = await matchesOf("bonk", "bonk");
    expect(m.match).toBeNull();
    expect(m.matches.slice(0, 2).map((x) => [x.symbol, x.shortMint])).toEqual([
      ["Bonk", "Bonk…hwWY"],
      ["Bonk", "DezX…B263"],
    ]);
    // Liquidity is the sum over the token's pools among the results, largest first.
    expect(m.matches.map((x) => x.liquidityUsd)).toEqual([...m.matches.map((x) => x.liquidityUsd)].sort((a, b) => b - a));
    expect(m.matches[1].pools).toBe(15);
  });

  it("'jupiter' is a pick list: the leading token's name is 'Jupiter USD', not the query", async () => {
    const m = await matchesOf("jupiter", "jupiter");
    expect(m.match).toBeNull();
    expect(m.matches.map((x) => x.symbol)).toEqual(["JupUSD", "JUP", "JLP", "JupSOL"]);
  });

  it("nothing found: no match and an empty list", async () => {
    expect(await matchesOf("none", "zzqqxxvv")).toEqual({ match: null, matches: [] });
  });
});

describe("searchTokens", () => {
  it("a pasted mint answers itself with no call", async () => {
    const c = client("wif");
    const r = await searchTokens({ client: c, query: ` ${WIF} `, now: NOW, clientKey: "s1" });
    expect(r).toEqual({ body: { query: WIF, match: WIF, matches: [], searchedAt: null } });
    expect(c.calls.n).toBe(0);
  });

  it("one call per query for 15 minutes, case and '$' ignored, counted as 'search'", async () => {
    const c = client("wif");
    const first = await searchTokens({ client: c, query: "WIF", now: NOW, clientKey: "s2" });
    expect("body" in first && TokenSearchResponse.parse(first.body).match).toBe(WIF);
    expect(recordCalls).toHaveBeenCalledWith("search", expect.anything());
    await searchTokens({ client: c, query: "$wif", now: NOW + 899, clientKey: "s2" });
    expect(c.calls.n).toBe(1);
    await searchTokens({ client: c, query: "wif", now: NOW + 900, clientKey: "s2" });
    expect(c.calls.n).toBe(2);
  });

  it("10 new searches a minute per connection; past the daily threshold none runs", async () => {
    const c = client("none");
    const out = [];
    for (let i = 0; i <= SEARCHES_PER_MINUTE; i++) out.push(await searchTokens({ client: c, query: `q${i}x`, now: NOW, clientKey: "s3" }));
    expect(out.slice(0, SEARCHES_PER_MINUTE).every((r) => "body" in r)).toBe(true);
    expect(out[SEARCHES_PER_MINUTE]).toEqual({ retryAfter: expect.any(Number) });
    savedOnly = true;
    expect(await searchTokens({ client: c, query: "fresh", now: NOW, clientKey: "s4" })).toEqual({ savedOnly: true });
  });
});
