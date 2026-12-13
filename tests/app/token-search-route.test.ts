// GET /api/token-search (owner, 13 Dec 2026): input checks and the route's answers for each lookup result.
import { describe, expect, it, vi } from "vitest";

vi.mock("next/server", async (orig) => ({ ...(await orig<typeof import("next/server")>()), connection: async () => undefined }));
const searchTokens = vi.fn();
vi.mock("@/data/token-search", () => ({ searchTokens: (...a: unknown[]) => searchTokens(...a) }));
vi.mock("@/data/coingecko", () => ({ coingecko: () => ({}) }));
const { GET } = await import("@/app/api/token-search/route");
const get = (q: string) => GET(new Request(`http://localhost/api/token-search?q=${encodeURIComponent(q)}`));

describe("GET /api/token-search", () => {
  it("400 for a query under 2 or over 64 characters, with no search", async () => {
    expect((await get("w")).status).toBe(400);
    expect((await get("x".repeat(65))).status).toBe(400);
    expect(searchTokens).not.toHaveBeenCalled();
  });

  it("200 with the lookup's body; 429, 503 and 503 for the limit, the threshold and an unreachable CoinGecko", async () => {
    searchTokens.mockResolvedValueOnce({ body: { query: "zzq", match: null, matches: [], searchedAt: 1_797_150_000 } });
    const ok = await get("zzq");
    expect(ok.status).toBe(200);
    expect(await ok.json()).toEqual({ query: "zzq", match: null, matches: [], searchedAt: 1_797_150_000 });
    searchTokens.mockResolvedValueOnce({ retryAfter: 12 });
    const limited = await get("zzq");
    expect([limited.status, limited.headers.get("retry-after"), (await limited.json()).error]).toEqual([429, "12", "rate_limited"]);
    searchTokens.mockResolvedValueOnce({ savedOnly: true });
    expect((await get("zzq")).status).toBe(503);
    searchTokens.mockRejectedValueOnce(new Error("CoinGecko 500"));
    const down = await get("zzq");
    expect([down.status, (await down.json()).error]).toEqual([503, "upstream_unavailable"]);
  });
});
