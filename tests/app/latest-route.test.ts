// GET /api/audit/latest?address=… (owner, 10 Dec 2026, for /r/[address]): the latest saved audit,
// read only. It never starts an audit and never uses the per-IP allowance.
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("next/server", async (orig) => ({ ...(await orig<typeof import("next/server")>()), connection: async () => undefined }));
const savedAudit = vi.fn();
vi.mock("@/data/audit", () => ({ savedAudit: (...a: unknown[]) => savedAudit(...a) }));
const startOrJoin = vi.fn();
vi.mock("@/data/jobs", () => ({ startOrJoin: (...a: unknown[]) => startOrJoin(...a) }));

const { GET } = await import("@/app/api/audit/latest/route");
const WALLET = "9HkpNL3dN6qkApF6wpzmVwzAZQpHppgCukahuy1g8VD1";
const SAVED = JSON.parse(readFileSync(join(__dirname, "..", "fixtures", "api", "audit-saved-routed.json"), "utf8")).body.audit;
const get = (address: string) => GET(new Request(`http://localhost/api/audit/latest?address=${address}`));

describe("GET /api/audit/latest", () => {
  beforeEach(() => {
    savedAudit.mockReset();
    startOrJoin.mockReset();
  });

  it("returns the latest saved audit whatever its age, and starts nothing", async () => {
    savedAudit.mockResolvedValue(SAVED);
    const res = await get(WALLET);
    expect(res.status).toBe(200);
    expect((await res.json()).wallet).toBe(SAVED.wallet);
    expect(savedAudit).toHaveBeenCalledWith(WALLET, expect.any(Number), null);
    expect(startOrJoin).not.toHaveBeenCalled();
  });

  it("answers 404 when nothing is saved, still starting nothing", async () => {
    savedAudit.mockResolvedValue(null);
    const res = await get(WALLET);
    expect(res.status).toBe(404);
    expect((await res.json()).error).toBe("not_found");
    expect(startOrJoin).not.toHaveBeenCalled();
  });

  // Owner, 13 Dec 2026: a sample wallet's report always opens (/r/ and the wallet page's fallback read it here).
  it("a sample wallet the database cannot read serves its committed saved report", async () => {
    const { SAMPLE_WALLETS } = await import("@/config/samples");
    savedAudit.mockRejectedValue(new Error("database call took over 60 s"));
    const res = await get(SAMPLE_WALLETS[2].address);
    expect(res.status).toBe(200);
    expect((await res.json()).wallet).toBe(SAMPLE_WALLETS[2].address);
    expect(savedAudit).toHaveBeenCalledTimes(2);
    expect(startOrJoin).not.toHaveBeenCalled();
  });

  it("answers 400 for an address that is not a wallet", async () => {
    expect((await get("nope")).status).toBe(400);
    expect(savedAudit).not.toHaveBeenCalled();
  });
});
