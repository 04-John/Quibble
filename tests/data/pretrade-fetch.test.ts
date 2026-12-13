// Pre-trade for a token quibble does not track (SPEC 4.9 "Any token"; owner, 12 Dec 2026, late night), against a
// fake CoinGecko client with the chain reads mocked: which pools are fetched, each fee's source and the
// "Fee unknown" and "unverified" cases, the 24-hour window and its page cap, the same estimate as a tracked pool,
// the 15-minute cache, the per-connection limit, the daily threshold, and the calls counted.
import { readFileSync } from "node:fs";
import Decimal from "decimal.js";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { D } from "@/engine/decimal";
import { pretradePool } from "@/engine/pretrade";
import type { EngineTrade } from "@/engine/reference";

const transferFees = new Map<string, number | null>();
let transferFail = false;
vi.mock("@/data/transfer-fees", () => ({
  readTransferFees: async (mints: string[]) => {
    if (transferFail) throw new Error("rpc down");
    return new Map(mints.map((m) => [m, transferFees.get(m) ?? 0]));
  },
}));
vi.mock("@/data/rpc", () => ({ getAccounts: async (a: string[]) => a.map(() => null) }));
let savedOnly = false;
let failLarge = false;
vi.mock("@/data/jobs", async (orig) => ({ ...(await orig<typeof import("@/data/jobs")>()), savedOnlyMode: async () => savedOnly }));
const recordCalls = vi.fn(async () => undefined);
vi.mock("@/data/db", async (orig) => ({ ...(await orig<typeof import("@/data/db")>()), recordCalls: (...a: unknown[]) => recordCalls(...(a as [])) }));

const { fetchedPretrade, loadFetchedInputs, loadLargeTrades, fetchedPretradeBody, withTopPools, TOP_POOLS, TOP_POOLS_MAX_CALLS, FETCH_MAX_PAGES, LARGE_TRADES_WITH_CONTEXT } = await import("@/data/pretrade-fetch");

const NOW = 1_797_100_000;
const SOL = "So11111111111111111111111111111111111111112";
const pool = (address: string, baseMint: string, reserve: number | null, a: { dex?: string; name?: string; feePct?: string | null; txCount24h?: number | null } = {}) => ({
  txCount24h: a.txCount24h ?? null,
  address,
  name: a.name ?? `${address} / SOL`,
  dex: a.dex ?? "raydium",
  baseMint,
  quoteMint: SOL,
  feePct: a.feePct ? new Decimal(a.feePct) : null,
  reserveUsd: reserve === null ? null : new Decimal(reserve),
});

// `n` trades in a pool's last 24 hours, `every` seconds apart, newest first as CoinGecko pages them: sells fill at
// 99.75 quote per token and buys at 100.25, sizes $50 to $2,450.
function trades(mint: string, n: number, every = 600) {
  return Array.from({ length: n }, (_, i) => {
    const ts = NOW - 60 - i * every;
    const sell = i % 2 === 0;
    const size = 50 + (i % 7) * 400;
    const base = new Decimal(size).div(100);
    const quote = base.mul(sell ? "99.75" : "100.25");
    return {
      id: `solana_${ts}_tx${i}_0_${ts}`,
      legIndex: 0,
      blockNumber: ts,
      timestamp: ts,
      txHash: `tx${mint.slice(0, 4)}${i}`,
      sender: "w",
      kind: sell ? ("sell" as const) : ("buy" as const),
      fromToken: sell ? mint : SOL,
      toToken: sell ? SOL : mint,
      fromAmount: sell ? base : quote,
      toAmount: sell ? quote : base,
      priceFromUsd: null,
      priceToUsd: null,
      volumeUsd: new Decimal(size),
      isAnomalous: false,
    };
  });
}

function client(pools: ReturnType<typeof pool>[], tradesByPool: Record<string, ReturnType<typeof trades>>, pageSize = 50) {
  const calls = { tokenPools: 0, pages: 0, largePages: 0 };
  return {
    calls,
    tokenPools: async ({ mint }: { mint: string }) => {
      calls.tokenPools++;
      return { pools, tokens: [{ mint, symbol: "TEST", name: "Test", decimals: 6, image: null }] };
    },
    poolTradesRange: async ({ pool: p, from, to, cursor, minUsd }: { pool: string; from: number; to: number; cursor?: string | null; minUsd?: number }) => {
      calls.pages++;
      if (minUsd !== undefined) calls.largePages++;
      if (minUsd !== undefined && failLarge) throw new Error("large page failed");
      const all = (tradesByPool[p] ?? []).filter((t) => t.timestamp >= from && t.timestamp <= to && (minUsd === undefined || t.volumeUsd.gt(minUsd)));
      const start = cursor ? Number(cursor) : 0;
      return { trades: all.slice(start, start + pageSize), nextCursor: start + pageSize < all.length ? String(start + pageSize) : null };
    },
  } as never as import("@/data/coingecko").CoinGeckoClient & { calls: typeof calls };
}

beforeEach(() => {
  transferFees.clear();
  transferFail = false;
  savedOnly = false;
  failLarge = false;
  recordCalls.mockClear();
});

describe("loadFetchedInputs", () => {
  const MINT = "Mint111111111111111111111111111111111111111";
  const pools = [
    pool("P-small", MINT, 1_000, { feePct: "0.3" }),
    pool("P-record", MINT, 90_000, { feePct: "0.25" }),
    pool("P-other", "OtherMint1111111111111111111111111111111111", 5_000_000, { feePct: "0.25" }),
    pool("P-name", MINT, 50_000, { name: "TEST / SOL 0.3%", dex: "orca" }),
    pool("P-unknown", MINT, 20_000, { dex: "meteora" }),
  ];
  const byPool = { "P-record": trades(MINT, 140), "P-name": trades(MINT, 140), "P-unknown": trades(MINT, 140), "P-small": trades(MINT, 140) };

  it("takes the 3 most liquid pools where the token is the base, with each fee's source", async () => {
    const r = (await loadFetchedInputs({ client: client(pools, byPool), mint: MINT, now: NOW }))!;
    expect(r.pools.map((p) => p.address)).toEqual(["P-record", "P-name", "P-unknown"]);
    expect(r.pools.map((p) => [p.feePct, p.feeSource, p.feeUnknownReason])).toEqual([
      ["0.25", "pool", null],
      ["0.3", "name", null],
      [null, "unknown", "fee_unknown"],
    ]);
    expect(r.symbol).toBe("TEST");
    expect(r.fetchedAt).toBe(NOW);
  });

  it("a transfer fee on either token, or mints that cannot be read, leaves the fee unverified", async () => {
    transferFees.set(MINT, 300);
    const r = (await loadFetchedInputs({ client: client(pools, byPool), mint: MINT, now: NOW }))!;
    expect(r.pools.map((p) => [p.feePct, p.feeUnknownReason])).toEqual([
      [null, "fee_unverified"],
      [null, "fee_unverified"],
      [null, "fee_unknown"],
    ]);
    transferFees.clear();
    transferFail = true;
    const r2 = (await loadFetchedInputs({ client: client(pools, byPool), mint: MINT, now: NOW }))!;
    expect(r2.pools[0].feeUnknownReason).toBe("fee_unverified");
  });

  it("keeps the 24-hour window's trades, oldest first, and says when the page cap cut it short", async () => {
    const r = (await loadFetchedInputs({ client: client(pools, byPool), mint: MINT, now: NOW }))!;
    // 140 trades every 10 minutes reach back 23 h 20 min: all in the window, in 3 pages of 50.
    expect(r.pools[0].trades).toHaveLength(140);
    expect(r.pools[0].tradesComplete).toBe(true);
    expect(r.pools[0].trades[0].timestamp).toBeLessThan(r.pools[0].trades[139].timestamp);
    // 600 trades a minute apart (10 hours): 12 pages of 50, past the cap.
    const many = { "P-record": trades(MINT, 600, 60) };
    const capped = (await loadFetchedInputs({ client: client([pools[1]], many, 50), mint: MINT, now: NOW }))!;
    expect(capped.pools[0].trades).toHaveLength(50 * FETCH_MAX_PAGES);
    expect(capped.pools[0].tradesComplete).toBe(false);
  });

  it("is null when no pool has the token as its base, or CoinGecko does not know the token (404)", async () => {
    expect(await loadFetchedInputs({ client: client([pools[2]], {}), mint: MINT, now: NOW })).toBeNull();
    const { CoinGeckoError } = await import("@/data/coingecko");
    const unknown = { tokenPools: async () => { throw new CoinGeckoError("not found", "token_pools", 404); } } as never;
    expect(await loadFetchedInputs({ client: unknown, mint: MINT, now: NOW })).toBeNull();
    const down = { tokenPools: async () => { throw new CoinGeckoError("server error", "token_pools", 503); } } as never;
    await expect(loadFetchedInputs({ client: down, mint: MINT, now: NOW })).rejects.toThrow("server error");
  });
});

describe("fetchedPretradeBody", () => {
  const MINT = "Mint222222222222222222222222222222222222222";
  it("is the tracked estimate over the fetched trades; a pool with no fee shows no figure and says why", async () => {
    const inputs = (await loadFetchedInputs({ client: client([pool("A", MINT, 90_000, { feePct: "0.25" }), pool("B", MINT, 20_000, { dex: "meteora" })], { A: trades(MINT, 4000, 20), B: trades(MINT, 4000, 20) }, 5000), mint: MINT, now: NOW }))!;
    const body = fetchedPretradeBody({ inputs, sizeUsd: 300, side: "buy", now: NOW + 120 });
    const direct = pretradePool({
      trades: inputs.pools[0].trades as EngineTrade[],
      now: NOW + 120,
      fee: { feePct: new D("0.25"), feeSource: "pool", feeIsLowerBound: false, confidenceCap: null, label: null },
      sizeUsd: "300",
    });
    expect(direct.impactSource).toBe("fit_24h");
    expect(body.pools[0].expectedImpactPct).toBe(direct.expectedImpactPct!.toNumber());
    expect(body.pools[0].fitTrades).toBe(direct.fitTrades);
    expect(body.pools[0].tradeCount).toBe(direct.tradeCount);
    expect(body.pools[1]).toMatchObject({ feePct: null, expectedImpactPct: null, typicalUnexplained: null, feeUnknownReason: "fee_unknown" });
    expect(body).toMatchObject({ source: "fetched", fetchedAt: NOW, bands: [], symbol: "TEST", liquidity: { reserveUsd: 110_000, snapshotAt: NOW, pools: 2 } });
    expect(body.pools[0].reserveAgeSeconds).toBe(120);
  });
});

describe("fetchedPretrade", () => {
  it("reuses a token's fetch for 15 minutes, at any size or side, and counts the calls as pre-trade", async () => {
    const MINT = "Mint333333333333333333333333333333333333333";
    const c = client([pool("C", MINT, 90_000, { feePct: "0.25" })], { C: trades(MINT, 140) });
    const first = await fetchedPretrade({ client: c, mint: MINT, sizeUsd: 300, side: "buy", now: NOW, clientKey: "k1" });
    expect("body" in first).toBe(true);
    expect(recordCalls).toHaveBeenCalledWith("pretrade", expect.anything());
    await fetchedPretrade({ client: c, mint: MINT, sizeUsd: 900, side: "sell", now: NOW + 899, clientKey: "k1" });
    expect(c.calls.tokenPools).toBe(1);
    await fetchedPretrade({ client: c, mint: MINT, sizeUsd: 900, side: "sell", now: NOW + 900, clientKey: "k1" });
    expect(c.calls.tokenPools).toBe(2);
  });

  it("a connection may start 3 fetches a minute; a cached token does not count", async () => {
    const mints = ["Mint4a", "Mint4b", "Mint4c", "Mint4d"].map((m) => m.padEnd(43, "4"));
    const c = client(mints.map((m, i) => pool(`D${i}`, m, 1_000, { feePct: "0.25" })), {});
    const out = [];
    for (const m of mints) out.push(await fetchedPretrade({ client: c, mint: m, sizeUsd: 300, side: "buy", now: NOW, clientKey: "k2" }));
    expect(out.slice(0, 3).every((r) => "body" in r)).toBe(true);
    expect(out[3]).toEqual({ retryAfter: expect.any(Number) });
    // Another connection is not held back, and a token fetched already is answered from the cache.
    expect("body" in (await fetchedPretrade({ client: c, mint: mints[3], sizeUsd: 300, side: "buy", now: NOW, clientKey: "k3" }))).toBe(true);
    expect("body" in (await fetchedPretrade({ client: c, mint: mints[0], sizeUsd: 300, side: "buy", now: NOW + 1, clientKey: "k2" }))).toBe(true);
  });

  it("past the daily threshold nothing is fetched; no pool is 'not found'", async () => {
    const MINT = "Mint555555555555555555555555555555555555555";
    const c = client([pool("E", MINT, 1_000, { feePct: "0.25" })], {});
    savedOnly = true;
    expect(await fetchedPretrade({ client: c, mint: MINT, sizeUsd: 300, side: "buy", now: NOW, clientKey: "k5" })).toEqual({ savedOnly: true });
    expect(c.calls.tokenPools).toBe(0);
    savedOnly = false;
    const none = client([], {});
    expect(await fetchedPretrade({ client: none, mint: MINT.replace("5", "6"), sizeUsd: 300, side: "buy", now: NOW, clientKey: "k6" })).toEqual({ notFound: true });
  });
});

// Owner, 13 Dec 2026: a capped pool gets one page of trades over half the asked size from the rest of the 24 hours
// (`trade_volume_in_usd_greater_than`), and the most recent of them the trades in the 5 minutes before each, which
// only price them. Same fit, same 5-trade rule.
describe("capped pools: large trades", () => {
  const MINT = "Mint777777777777777777777777777777777777777";
  // 600 trades a minute apart: the cap keeps the newest 500 (pages of 50); 100 older ones, $50 to $2,450, are left.
  const setup = () => client([pool("F", MINT, 90_000, { feePct: "0.25" }), pool("G", MINT, 50_000, { feePct: "0.25" })], { F: trades(MINT, 600, 60), G: trades(MINT, 140) }, 50);

  it("fetches one page over half the size for a capped pool only, and prices each added trade from the trades before it", async () => {
    const c = setup();
    const inputs = (await loadFetchedInputs({ client: c, mint: MINT, now: NOW }))!;
    expect(inputs.pools.map((p) => p.tradesComplete)).toEqual([false, true]);
    expect(await loadLargeTrades({ client: c, pool: inputs.pools[1], minUsd: 2000, now: NOW })).toBeNull();
    const before = c.calls.pages;
    const large = (await loadLargeTrades({ client: c, pool: inputs.pools[0], minUsd: 2000, now: NOW }))!;
    expect(c.calls.largePages).toBe(1);
    expect(c.calls.pages - before).toBe(1 + LARGE_TRADES_WITH_CONTEXT);
    const oldest = Math.min(...inputs.pools[0].trades.map((t) => t.timestamp));
    const added = large.trades.filter((t) => large.pointIds.includes(t.id));
    expect(added).toHaveLength(LARGE_TRADES_WITH_CONTEXT);
    expect(added.every((t) => Number(t.sizeUsd) > 2000 && t.timestamp < oldest)).toBe(true);
    // The body is the tracked estimate over window and large trades, the trades before them only as references.
    const body = fetchedPretradeBody({ inputs, sizeUsd: 4000, side: "buy", now: NOW, large: { F: large } });
    const plain = fetchedPretradeBody({ inputs, sizeUsd: 4000, side: "buy", now: NOW });
    expect(body.pools[0].largeTradesAdded).toBe(LARGE_TRADES_WITH_CONTEXT);
    expect(body.pools[0].fitTrades).toBe(plain.pools[0].fitTrades + LARGE_TRADES_WITH_CONTEXT);
    expect(body.pools[0].tradeCount).toBe(plain.pools[0].tradeCount + LARGE_TRADES_WITH_CONTEXT);
    expect(body.pools[1]).toEqual(plain.pools[1]);
  });

  it("is fetched once per size for 15 minutes with the token; a failed page leaves the pool as it was", async () => {
    const c = setup();
    const first = await fetchedPretrade({ client: c, mint: MINT, sizeUsd: 4000, side: "buy", now: NOW, clientKey: "k7" });
    expect("body" in first && first.body.pools[0].largeTradesAdded).toBe(LARGE_TRADES_WITH_CONTEXT);
    const pages = c.calls.pages;
    await fetchedPretrade({ client: c, mint: MINT, sizeUsd: 4000, side: "sell", now: NOW + 10, clientKey: "k7" });
    expect(c.calls.pages).toBe(pages);
    expect(c.calls.tokenPools).toBe(1);
    failLarge = true;
    const other = await fetchedPretrade({ client: c, mint: MINT, sizeUsd: 3000, side: "buy", now: NOW + 20, clientKey: "k7" });
    expect(c.calls.tokenPools).toBe(1);
    expect("body" in other && other.body.pools[0].largeTradesAdded).toBe(0);
    expect(recordCalls).toHaveBeenCalledTimes(2);
  });
});

// Owner, 13 Dec 2026 (SPEC 4.9 "Thin coverage"): a tracked token whose tracked pools hold less liquidity than its
// top 5 pools on CoinGecko also gets those pools (the tracked ones left out), fetched on request and marked.
describe("withTopPools", () => {
  const BONK = "DezXAZ8z7PnrnRJjz3wXBoRgixCa6xjnB7YaB1pPB263";
  // BONK's real pools on CoinGecko (tests/fixtures/coingecko/token-pools-bonk.json, 13 Dec 2026), each with no trades.
  const bonkClient = async () => {
    const { createClient } = await import("@/data/coingecko");
    const raw = JSON.parse(readFileSync("tests/fixtures/coingecko/token-pools-bonk.json", "utf8"));
    const real = createClient({ apiKey: "test", fetch: (async () => new Response(JSON.stringify(raw.response))) as never, sleep: async () => undefined });
    const calls = { tokenPools: 0, pages: 0 };
    return {
      calls,
      tokenPools: async (a: { mint: string }) => (calls.tokenPools++, real.tokenPools(a)),
      poolTradesRange: async () => (calls.pages++, { trades: [], nextCursor: null }),
    } as never as import("@/data/coingecko").CoinGeckoClient & { calls: typeof calls };
  };
  const tracked = (address: string, reserveUsd: number) => ({
    mint: BONK, symbol: "Bonk", sizeUsd: 1000, side: "buy" as const, asOf: NOW, source: "tracked" as const, fetchedAt: null, bands: [], tokenFacts: null,
    liquidity: { reserveUsd, snapshotAt: NOW - 300, pools: 1 },
    pools: [{ poolAddress: address, poolName: "Bonk / SOL", dex: "meteora", feePct: 0.25, feeIsLowerBound: false, expectedImpactPct: null, impactSource: "none" as const, notEstimated: null, feeUnknownReason: null, tradesComplete: true, largeTradesAdded: 0, fetched: false, largestUnder1Pct: null, likelyTotalPct: null, fitTrades: 0, typicalUnexplained: null, tradeCount: 0, reserveUsd, reserveAt: NOW - 300, reserveAgeSeconds: 300 }],
  });

  it("BONK, $17k tracked: its top 5 pools on CoinGecko are fetched and added after the tracked pool, marked", async () => {
    const c = await bonkClient();
    const body = tracked("TrackedBonkPoo1111111111111111111111111111111", 17_000);
    const out = await withTopPools({ client: c, body, now: NOW, clientKey: "t1" });
    expect(out.pools[0]).toEqual(body.pools[0]);
    const added = out.pools.slice(1);
    expect(added).toHaveLength(TOP_POOLS);
    expect(added.every((p) => p.fetched)).toBe(true);
    expect(added.map((p) => p.reserveUsd)).toEqual([...added.map((p) => p.reserveUsd)].sort((x, y) => (y ?? 0) - (x ?? 0)));
    expect(added[0]).toMatchObject({ poolName: "Bonk / SOL", dex: "orca" });
    expect(out).toMatchObject({ source: "tracked", fetchedAt: NOW, liquidity: body.liquidity, bands: [] });
    expect(recordCalls).toHaveBeenCalledWith("pretrade", expect.anything());
  });

  it("a tracked pool among the top 5 is not fetched again", async () => {
    const c = await bonkClient();
    const raw = JSON.parse(readFileSync("tests/fixtures/coingecko/token-pools-bonk.json", "utf8"));
    const topAddress = raw.response.data[0].attributes.address as string;
    const out = await withTopPools({ client: c, body: tracked(topAddress, 17_000), now: NOW + 1000, clientKey: "t2" });
    expect(out.pools.filter((p) => p.poolAddress === topAddress)).toHaveLength(1);
    expect(out.pools.slice(1)).toHaveLength(TOP_POOLS - 1);
  });

  // Owner, 13 Dec 2026 (second decision): tracked pools with at least $1M skip it without a call, and tracked pools
  // with at least half the top pools' liquidity add nothing. (This test said "one call" for $10M before.)
  it("tracked liquidity of $1M or more: nothing added and no call; half the top 5's or more: nothing added, one call", async () => {
    const c = await bonkClient();
    const rich = tracked("TrackedBonkPoo1111111111111111111111111111111", 1_000_000);
    expect(await withTopPools({ client: c, body: rich, now: NOW + 2000, clientKey: "t3" })).toEqual(rich);
    expect(c.calls).toEqual({ tokenPools: 0, pages: 0 });
    // BONK's top 5 pools with trades hold about $512k: $300k tracked is more than half.
    const half = tracked("TrackedBonkPoo1111111111111111111111111111111", 300_000);
    expect(await withTopPools({ client: c, body: half, now: NOW + 3000, clientKey: "t3" })).toEqual(half);
    await withTopPools({ client: c, body: half, now: NOW + 3100, clientKey: "t3" });
    expect(c.calls).toEqual({ tokenPools: 1, pages: 0 });
  });

  it("pools CoinGecko reports no trade for in 24 hours count for nothing and are not fetched", async () => {
    const MINT = "Mint888888888888888888888888888888888888888";
    // A $4M and a $2M pool with no trades (as MEW's on 13 Dec), and two active pools of $60k and $40k.
    const pools = [pool("Dead1", MINT, 4_000_000, { txCount24h: 0 }), pool("Dead2", MINT, 2_000_000, { txCount24h: 0 }), pool("Live1", MINT, 60_000, { feePct: "0.25", txCount24h: 300 }), pool("Live2", MINT, 40_000, { feePct: "0.3", txCount24h: 120 })];
    const c = client(pools, {});
    const body = { ...tracked("TrackedPool11111111111111111111111111111111111", 30_000), mint: MINT };
    const out = await withTopPools({ client: c, body, now: NOW + 4000, clientKey: "t6" });
    expect(out.pools.slice(1).map((p) => p.poolAddress)).toEqual(["Live1", "Live2"]);
    // $30k tracked is under half of $100k (the active pools), not of $6.1M.
    const half = { ...tracked("TrackedPool11111111111111111111111111111111111", 50_000), mint: MINT.replace("8", "9") };
    const c2 = client(pools.map((p) => ({ ...p, baseMint: half.mint })), {});
    expect(await withTopPools({ client: c2, body: half, now: NOW + 4000, clientKey: "t7" })).toEqual(half);
  });

  it("a fresh fetch makes at most 20 calls in all; a pool the cap stops reads 'from its most recent trades only'", async () => {
    const MINT = "MintAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA";
    const busy = ["B1", "B2", "B3", "B4", "B5"].map((id, i) => pool(id, MINT, 100_000 - i * 1000, { feePct: "0.25", txCount24h: 600 }));
    const c = client(busy, Object.fromEntries(busy.map((p) => [p.address, trades(MINT, 600, 60)])), 50);
    const body = { ...tracked("TrackedPool11111111111111111111111111111111111", 1_000), mint: MINT };
    const out = await withTopPools({ client: c, body, now: NOW, clientKey: "t8" });
    expect(c.calls.tokenPools + c.calls.pages).toBe(TOP_POOLS_MAX_CALLS);
    expect(c.calls.largePages).toBe(0);
    const added = out.pools.slice(1);
    expect(added).toHaveLength(5);
    expect(added.every((p) => p.fetched && !p.tradesComplete && p.largeTradesAdded === 0)).toBe(true);
    expect(added.every((p) => p.tradeCount > 0)).toBe(true);
  });

  it("limited, paused or failing: the tracked response as it was", async () => {
    const body = tracked("TrackedBonkPoo1111111111111111111111111111111", 17_000);
    savedOnly = true;
    expect(await withTopPools({ client: await bonkClient(), body, now: NOW + 5000, clientKey: "t4" })).toEqual(body);
    savedOnly = false;
    const broken = { tokenPools: async () => { throw new Error("CoinGecko 500"); } } as never;
    expect(await withTopPools({ client: broken, body, now: NOW + 5000, clientKey: "t5" })).toEqual(body);
  });
});
