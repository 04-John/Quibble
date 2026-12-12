// GET /api/pretrade (SPEC 7.4, 4.9; owner, 12 Dec 2026): validated input, 404 for an untracked token, the contract's shape, 5-minute caching.
import { beforeEach, describe, expect, it, vi } from "vitest";
import { PretradeResponse } from "@/types/api";

vi.mock("next/server", async (orig) => ({ ...(await orig<typeof import("next/server")>()), connection: async () => undefined }));
const readPretrade = vi.fn();
vi.mock("@/data/pretrade-read", () => ({ readPretrade: (...a: unknown[]) => readPretrade(...a) }));
const { GET } = await import("@/app/api/pretrade/route");
const MINT = "So11111111111111111111111111111111111111112";
const get = (qs: string) => GET(new Request(`http://localhost/api/pretrade${qs}`));

const body: PretradeResponse = {
  mint: MINT,
  symbol: "SOL",
  sizeUsd: 500,
  side: "buy",
  asOf: 1_797_000_000,
  liquidity: { reserveUsd: 1_000_000, snapshotAt: 1_796_999_000, pools: 1 },
  pools: [{ poolAddress: "P", poolName: "SOL / USDC", dex: "orca", feePct: 0.04, feeIsLowerBound: false, expectedImpactPct: 0.01, impactSource: "fit_24h", fitTrades: 900, notEstimated: null, typicalUnexplained: { p25: -0.01, p75: 0.02, trades: 300 }, tradeCount: 1000, reserveUsd: 1_000_000, reserveAt: 1_796_999_000, reserveAgeSeconds: 1000 }],
  bands: [{ date: "2026-12-11", band: "100to1k", tradeCount: 40, medianTotalPct: 0.06 }],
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
});
