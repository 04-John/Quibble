// GET /api/index (SPEC 7.4, 4.9): validated input, the contract's shape, 5-minute caching.
import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("next/server", async (orig) => ({ ...(await orig<typeof import("next/server")>()), connection: async () => undefined }));
const readIndex = vi.fn();
vi.mock("@/data/index-read", () => ({ readIndex: (...a: unknown[]) => readIndex(...a) }));
const { GET } = await import("@/app/api/index/route");
const get = (qs = "") => GET(new Request(`http://localhost/api/index${qs}`));

describe("GET /api/index", () => {
  beforeEach(() => readIndex.mockReset().mockResolvedValue({ range: { from: "2026-12-04", to: "2026-12-10" }, rows: [{ date: "2026-12-10", groupType: "dex", groupValue: "orca", medianUnexplainedPct: 0.12, tradeCount: 1234 }] }));

  it("reads 7 days of every group by default, and caches for 5 minutes", async () => {
    const res = await get();
    expect(res.status).toBe(200);
    expect(readIndex).toHaveBeenCalledWith({ days: 7, group: null, now: expect.any(Number) });
    expect(res.headers.get("cache-control")).toContain("s-maxage=300");
    expect((await res.json()).rows[0]).toMatchObject({ groupType: "dex", groupValue: "orca", tradeCount: 1234 });
  });

  it("takes a group and a number of days", async () => {
    await get("?group=tier&days=30");
    expect(readIndex).toHaveBeenCalledWith({ days: 30, group: "tier", now: expect.any(Number) });
  });

  it("answers 400 for an unknown group or days out of range, reading nothing", async () => {
    for (const qs of ["?group=pool", "?days=0", "?days=31", "?days=x"]) expect((await get(qs)).status).toBe(400);
    expect(readIndex).not.toHaveBeenCalled();
  });
});
