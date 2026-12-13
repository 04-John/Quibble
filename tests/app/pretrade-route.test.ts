// GET /api/pretrade (SPEC 7.4, 4.9; owner, 12 Dec 2026): validated input, 404 for an untracked token, the contract's shape, 5-minute caching.
import { beforeEach, describe, expect, it, vi } from "vitest";
import { PretradeResponse } from "@/types/api";

vi.mock("next/server", async (orig) => ({ ...(await orig<typeof import("next/server")>()), connection: async () => undefined }));
const readPretrade = vi.fn();
vi.mock("@/data/pretrade-read", () => ({ readPretrade: (...a: unknown[]) => readPretrade(...a) }));
// SPEC 4.9 "Any token" (owner, 12 Dec 2026, late night): behind `anyTokenPretrade`.
let flagOn = false;
// Token facts (owner, 13 Dec 2026): behind `tokenFacts`.
let factsOn = false;
vi.mock("@/config/features", () => ({ isOn: (f: string) => (f === "anyTokenPretrade" && flagOn) || (f === "tokenFacts" && factsOn) }));
const tokenFacts = vi.fn();
vi.mock("@/data/token-facts", () => ({ tokenFacts: (...a: unknown[]) => tokenFacts(...a) }));
const fetchedPretrade = vi.fn();
const withTopPools = vi.fn(async (a: { body: unknown }) => a.body);
vi.mock("@/data/pretrade-fetch", () => ({ fetchedPretrade: (...a: unknown[]) => fetchedPretrade(...a), withTopPools: (a: { body: unknown }) => withTopPools(a) }));
vi.mock("@/data/coingecko", () => ({ coingecko: () => ({ client: true }) }));
const { GET } = await import("@/app/api/pretrade/route");
const MINT = "So11111111111111111111111111111111111111112";
const get = (qs: string) => GET(new Request(`http://localhost/api/pretrade${qs}`));

const body: PretradeResponse = {
  mint: MINT,
  symbol: "SOL",
  sizeUsd: 500,
  side: "buy",
  asOf: 1_797_000_000,
  source: "tracked",
  fetchedAt: null,
  liquidity: { reserveUsd: 1_000_000, snapshotAt: 1_796_999_000, pools: 1 },
  pools: [{ poolAddress: "P", poolName: "SOL / USDC", dex: "orca", feePct: 0.04, feeIsLowerBound: false, expectedImpactPct: 0.01, impactSource: "fit_24h", fitTrades: 900, notEstimated: null, feeUnknownReason: null, tradesComplete: true, largeTradesAdded: 0, fetched: false, largestUnder1Pct: null, likelyTotalPct: null, typicalUnexplained: { p25: -0.01, p75: 0.02, trades: 300 }, tradeCount: 1000, reserveUsd: 1_000_000, reserveAt: 1_796_999_000, reserveAgeSeconds: 1000 }],
  bands: [{ date: "2026-12-11", band: "100to1k", tradeCount: 40, medianTotalPct: 0.06 }],
  tokenFacts: null,
};

describe("GET /api/pretrade", () => {
  beforeEach(() => readPretrade.mockReset().mockResolvedValue(body));

  it("passes the token, size and side on, answers the contract's shape and caches for 5 minutes", async () => {
    const res = await get(`?mint=${MINT}&sizeUsd=500&side=buy`);
    expect(res.status).toBe(200);
    expect(readPretrade).toHaveBeenCalledWith({ mint: MINT, sizeUsd: 500, side: "buy", now: expect.any(Number) });
    expect(res.headers.get("cache-control")).toContain("s-maxage=300");
    expect(PretradeResponse.parse(await res.json())).toEqual(body);
  });

  it("adds the token facts when the tokenFacts flag is on, for the checked mint; null when off", async () => {
    const facts = { mintAuthority: "renounced", freezeAuthority: "active", transferFeeBps: 0, honeypot: "unknown", readAt: 1_797_000_000 } as const;
    tokenFacts.mockReset().mockResolvedValue(facts);
    factsOn = true;
    try {
      const res = await get(`?mint=${MINT}&sizeUsd=500&side=buy`);
      expect(PretradeResponse.parse(await res.json()).tokenFacts).toEqual(facts);
      expect(tokenFacts).toHaveBeenCalledWith(expect.objectContaining({ mint: MINT }));
    } finally {
      factsOn = false;
    }
    expect(PretradeResponse.parse(await (await get(`?mint=${MINT}&sizeUsd=500&side=buy`)).json()).tokenFacts).toBeNull();
    expect(tokenFacts).toHaveBeenCalledTimes(1);
  });

  it("answers 404 when no tracked pool trades the token", async () => {
    readPretrade.mockResolvedValue(null);
    const res = await get(`?mint=${MINT}&sizeUsd=500&side=sell`);
    expect(res.status).toBe(404);
    expect((await res.json()).error).toBe("not_found");
  });

  it("answers 400 for a bad mint, size or side, reading nothing", async () => {
    for (const qs of [`?mint=abc&sizeUsd=500&side=buy`, `?mint=${MINT}&sizeUsd=0&side=buy`, `?mint=${MINT}&sizeUsd=-5&side=buy`, `?mint=${MINT}&sizeUsd=x&side=buy`, `?mint=${MINT}&sizeUsd=500&side=hold`, `?mint=${MINT}&side=buy`]) expect((await get(qs)).status).toBe(400);
    expect(readPretrade).not.toHaveBeenCalled();
  });

  describe("a token quibble does not track (flag anyTokenPretrade)", () => {
    beforeEach(() => {
      readPretrade.mockResolvedValue(null);
      fetchedPretrade.mockReset();
    });

    it("flag off: 404 as before, and nothing is fetched", async () => {
      flagOn = false;
      expect((await get(`?mint=${MINT}&sizeUsd=500&side=buy`)).status).toBe(404);
      expect(fetchedPretrade).not.toHaveBeenCalled();
    });

    it("flag on: fetched with the token, size, side and the connection's key; same contract; cached 15 minutes", async () => {
      flagOn = true;
      const fetched = { ...body, source: "fetched" as const, fetchedAt: 1_797_000_000, bands: [] };
      fetchedPretrade.mockResolvedValue({ body: fetched });
      const res = await get(`?mint=${MINT}&sizeUsd=500&side=buy`);
      expect(res.status).toBe(200);
      expect(fetchedPretrade).toHaveBeenCalledWith({ client: { client: true }, mint: MINT, sizeUsd: 500, side: "buy", now: expect.any(Number), clientKey: expect.stringMatching(/^[0-9a-f]{32}$/) });
      expect(res.headers.get("cache-control")).toContain("s-maxage=900");
      expect(PretradeResponse.parse(await res.json())).toEqual(fetched);
    });

    it("flag on: 404 with no pool, 429 with Retry-After over the limit, 503 past the daily threshold", async () => {
      flagOn = true;
      fetchedPretrade.mockResolvedValueOnce({ notFound: true });
      expect((await get(`?mint=${MINT}&sizeUsd=500&side=buy`)).status).toBe(404);
      fetchedPretrade.mockResolvedValueOnce({ retryAfter: 42 });
      const limited = await get(`?mint=${MINT}&sizeUsd=500&side=buy`);
      expect([limited.status, limited.headers.get("retry-after"), (await limited.json()).error]).toEqual([429, "42", "rate_limited"]);
      fetchedPretrade.mockResolvedValueOnce({ savedOnly: true });
      expect((await get(`?mint=${MINT}&sizeUsd=500&side=buy`)).status).toBe(503);
    });

    // Owner, 13 Dec 2026: a tracked token is still read from the database and never fetched as an untracked one;
    // with the flag on, its top pools may be added (SPEC 4.9 "Thin coverage", tested in tests/data/pretrade-fetch.test.ts).
    it("flag on: a tracked token is read from the database, then offered to withTopPools; never fetched as untracked", async () => {
      flagOn = true;
      withTopPools.mockClear();
      readPretrade.mockResolvedValue(body);
      expect((await get(`?mint=${MINT}&sizeUsd=500&side=buy`)).status).toBe(200);
      expect(fetchedPretrade).not.toHaveBeenCalled();
      expect(withTopPools).toHaveBeenCalledWith(expect.objectContaining({ body }));
      flagOn = false;
      withTopPools.mockClear();
      expect((await get(`?mint=${MINT}&sizeUsd=500&side=buy`)).status).toBe(200);
      expect(withTopPools).not.toHaveBeenCalled();
    });
  });
});
