// GET /api/swap-fees (SPEC 4.10; owner, 13 Dec 2026): validated input, the flag, 404, 429, 503 and a day's caching.
import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("next/server", async (orig) => ({ ...(await orig<typeof import("next/server")>()), connection: async () => undefined }));
let flagOn = true;
vi.mock("@/config/features", () => ({ isOn: (f: string) => f === "networkFees" && flagOn }));
vi.mock("@/data/coingecko", () => ({ coingecko: () => ({}) }));
const swapFees = vi.fn();
vi.mock("@/data/network-fees", () => ({ swapFees: (...a: unknown[]) => swapFees(...a) }));
const { GET } = await import("@/app/api/swap-fees/route");
const TX = "3guYniq5dtmWh1gvpFhLPVbp1ChawyLxZ4yc9BrDVCxtP8RHjryXpyv6BVTpJj7EfaHKRVuSDkfuFKxTc5rNkdx";
const get = (qs: string) => GET(new Request(`http://localhost/api/swap-fees${qs}`));
const body = { txHash: TX, blockTime: 1797094772, signatures: 1, networkFeeSol: 0.000006648, baseFeeSol: 0.000005, priorityFeeSol: 0.000001648, tipSol: 0, tipAccounts: [], networkFeeUsd: 0.000384, priorityFeeUsd: 0.000095, tipUsd: 0, solUsd: 57.79340452099387, solUsdAt: 1797094740, outsideExtraCost: true, readAt: 1 };

describe("GET /api/swap-fees", () => {
  beforeEach(() => {
    flagOn = true;
    swapFees.mockReset().mockResolvedValue({ body });
  });

  it("answers the contract and caches a day", async () => {
    const res = await get(`?tx=${TX}`);
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual(body);
    expect(res.headers.get("cache-control")).toContain("s-maxage=86400");
    expect(swapFees).toHaveBeenCalledWith(expect.objectContaining({ signature: TX }));
  });

  it("without a USD price, caches a minute only", async () => {
    swapFees.mockResolvedValue({ body: { ...body, solUsd: null, solUsdAt: null, networkFeeUsd: null, priorityFeeUsd: null, tipUsd: null } });
    expect((await get(`?tx=${TX}`)).headers.get("cache-control")).toContain("s-maxage=60");
  });

  it("400 for a bad signature; 404 unknown or flag off; 429; 503 when Solana cannot be read", async () => {
    expect((await get(`?tx=abc`)).status).toBe(400);
    swapFees.mockResolvedValueOnce({ notFound: true });
    expect((await get(`?tx=${TX}`)).status).toBe(404);
    swapFees.mockResolvedValueOnce({ retryAfter: 30 });
    const limited = await get(`?tx=${TX}`);
    expect(limited.status).toBe(429);
    expect(limited.headers.get("retry-after")).toBe("30");
    swapFees.mockRejectedValueOnce(new Error("getTransaction failed"));
    expect((await get(`?tx=${TX}`)).status).toBe(503);
    flagOn = false;
    expect((await get(`?tx=${TX}`)).status).toBe(404);
  });
});
