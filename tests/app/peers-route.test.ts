// GET /api/audit/peers (owner, 11 Dec 2026): screen 06's peer table, read on demand, validated input.
import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("next/server", async (orig) => ({ ...(await orig<typeof import("next/server")>()), connection: async () => undefined }));
const readPeerTable = vi.fn();
vi.mock("@/data/peers-read", () => ({ readPeerTable: (...a: unknown[]) => readPeerTable(...a) }));
const { GET } = await import("@/app/api/audit/peers/route");

const WALLET = "9HkpNL3dN6qkApF6wpzmVwzAZQpHppgCukahuy1g8VD1";
const TX = "3WMcQkS6mAfaEAaYWmyRRk69aSi6mHR2tCsPkxjcqetjxdob4J4rLNwyaw3h6wa3QxYh6q3W81dTZRyZEm3b6w4M";
const get = (qs: string) => GET(new Request(`http://localhost/api/audit/peers?${qs}`));
const table = { windowMinutes: 30, basis: "total_cost", swapGapPct: 0.5, swapPosition: 4, peers: [{ timestamp: 1, trader: "7xKX…gAsU", sizeUsd: 25, totalCostPct: 0.1, gapPct: -0.1, position: 1 }] };

describe("GET /api/audit/peers", () => {
  beforeEach(() => readPeerTable.mockReset());

  it("returns one leg's table, cacheable", async () => {
    readPeerTable.mockResolvedValue(table);
    const res = await get(`address=${WALLET}&createdAt=1796942100&tx=${TX}&order=15`);
    expect(res.status).toBe(200);
    expect(readPeerTable).toHaveBeenCalledWith({ wallet: WALLET, createdAt: 1796942100, txHash: TX, order: 15 });
    expect(await res.json()).toEqual(table);
    expect(res.headers.get("cache-control")).toContain("immutable");
  });

  it("answers 404 when the leg has no peer verdict", async () => {
    readPeerTable.mockResolvedValue(null);
    expect((await get(`address=${WALLET}&createdAt=1796942100&tx=${TX}&order=15`)).status).toBe(404);
  });

  it("answers 400 for missing or malformed input, reading nothing", async () => {
    for (const qs of [`address=nope&createdAt=1&tx=${TX}&order=1`, `address=${WALLET}&tx=${TX}&order=1`, `address=${WALLET}&createdAt=1&tx=short&order=1`, `address=${WALLET}&createdAt=1&tx=${TX}&order=-1`]) {
      expect((await get(qs)).status).toBe(400);
    }
    expect(readPeerTable).not.toHaveBeenCalled();
  });
});
