// GET /api/audit (owner, 9 Dec 2026): the audit runs as a background job scheduled with Next's after(),
// which Vercel backs with waitUntil, so the function keeps running after the response. The response
// must never wait for the audit.
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { beforeEach, describe, expect, it, vi } from "vitest";

const after = vi.fn<(task: () => unknown) => void>();
vi.mock("next/server", async (orig) => ({ ...(await orig<typeof import("next/server")>()), after: (t: () => unknown) => after(t), connection: async () => undefined }));

const savedAudit = vi.fn();
vi.mock("@/data/audit", () => ({ savedAudit: (...a: unknown[]) => savedAudit(...a) }));
const startOrJoin = vi.fn();
const runJob = vi.fn();
const savedOnlyMode = vi.fn();
vi.mock("@/data/jobs", () => ({ startOrJoin: (...a: unknown[]) => startOrJoin(...a), runJob: (...a: unknown[]) => runJob(...a), savedOnlyMode: (...a: unknown[]) => savedOnlyMode(...a) }));

const { GET } = await import("@/app/api/audit/route");
const { SAMPLE_WALLETS } = await import("@/config/samples");
const { METHOD_VERSION } = await import("@/engine/method-version");

// A real wallet (audited on 9 Dec 2026); the route only checks its form here.
const WALLET = "9HkpNL3dN6qkApF6wpzmVwzAZQpHppgCukahuy1g8VD1";
const JOB = "7d0c0a8e-4a0b-4c5e-9a43-2f1d2b6e9c11";
const get = (address: string, ip = "203.0.113.7") => GET(new Request(`http://localhost/api/audit?address=${address}`, { headers: { "x-real-ip": ip } }));
// A real saved audit from the deployed site (tests/fixtures/api), so the route's parse sees a real shape.
const SAVED = JSON.parse(readFileSync(join(__dirname, "..", "fixtures", "api", "audit-saved-routed.json"), "utf8")).body.audit;
// The sample wallets' saved reports as committed (src/data/sample-audit.ts), in SAMPLE_WALLETS order.
const COMMITTED = ["good", "average", "poor"].map((n) => JSON.parse(readFileSync(join(__dirname, "..", "fixtures", "ui", `sample-${n}.json`), "utf8")));

describe("GET /api/audit starts a background job", () => {
  beforeEach(() => {
    after.mockReset();
    savedAudit.mockReset().mockResolvedValue(null);
    startOrJoin.mockReset();
    runJob.mockReset();
    savedOnlyMode.mockReset().mockResolvedValue(false);
  });

  it("answers 202 with the job id while the audit is still running, and hands the audit to after()", async () => {
    startOrJoin.mockResolvedValue({ jobId: JOB, created: true });
    runJob.mockReturnValue(new Promise(() => undefined)); // an audit that never ends
    const res = await get(WALLET);
    expect(res.status).toBe(202);
    expect(await res.json()).toEqual({ kind: "job", jobId: JOB });
    // Nothing ran inside the request: the audit starts only when after() runs its task.
    expect(runJob).not.toHaveBeenCalled();
    expect(after).toHaveBeenCalledTimes(1);
    after.mock.calls[0][0]();
    expect(runJob).toHaveBeenCalledWith(JOB, "http://localhost");
  });

  it("joins a running job for the same wallet without starting a second audit", async () => {
    startOrJoin.mockResolvedValue({ jobId: JOB, created: false });
    const res = await get(WALLET);
    expect(res.status).toBe(202);
    expect(await res.json()).toEqual({ kind: "job", jobId: JOB });
    expect(after).not.toHaveBeenCalled();
  });

  it("serves a sample wallet's latest saved audit whatever its age, starting nothing (owner, 12 Dec 2026)", async () => {
    const sample = SAMPLE_WALLETS[0].address;
    savedAudit.mockImplementation(async (_w: string, _now: number, maxAge?: number | null) => (maxAge === null ? { ...SAVED, wallet: sample, methodVersion: METHOD_VERSION } : null));
    const res = await get(sample);
    expect(res.status).toBe(200);
    const body = await res.json();
    expect(body.kind).toBe("saved");
    expect(body.audit.wallet).toBe(sample);
    expect(savedAudit).toHaveBeenCalledWith(sample, expect.any(Number), null);
    expect(startOrJoin).not.toHaveBeenCalled();
  });

  it("re-runs a fresh saved audit made with an earlier method version (owner, 12 Dec 2026)", async () => {
    savedAudit.mockResolvedValue({ ...SAVED, methodVersion: METHOD_VERSION - 1 });
    startOrJoin.mockResolvedValue({ jobId: JOB, created: true });
    runJob.mockReturnValue(new Promise(() => undefined));
    const res = await get(WALLET);
    expect(res.status).toBe(202);
    expect(startOrJoin).toHaveBeenCalled();
  });

  it("serves it as it is when no new audit may start (rate limit), so the page can say it is from an earlier method", async () => {
    savedAudit.mockResolvedValue({ ...SAVED, methodVersion: METHOD_VERSION - 1 });
    startOrJoin.mockResolvedValue({ retryAfter: 30 });
    const res = await get(WALLET);
    expect(res.status).toBe(200);
    const body = await res.json();
    expect(body.kind).toBe("saved");
    expect(body.audit.methodVersion).toBe(METHOD_VERSION - 1);
  });

  it("serves a fresh saved audit of the current method at once", async () => {
    savedAudit.mockResolvedValue({ ...SAVED, methodVersion: METHOD_VERSION });
    const res = await get(WALLET);
    expect((await res.json()).kind).toBe("saved");
    expect(startOrJoin).not.toHaveBeenCalled();
  });

  // Owner, 13 Dec 2026, replacing the 12 Dec rule that re-ran a sample's earlier-method audit: a sample wallet always
  // opens its saved report and never starts a job.
  it("serves a sample's saved audit made with an earlier method as it is, starting nothing", async () => {
    const sample = SAMPLE_WALLETS[0].address;
    savedAudit.mockResolvedValue({ ...SAVED, wallet: sample, methodVersion: METHOD_VERSION - 1 });
    const res = await get(sample);
    expect(res.status).toBe(200);
    expect((await res.json()).kind).toBe("saved");
    expect(startOrJoin).not.toHaveBeenCalled();
  });

  it("when the database cannot be read, a sample serves its committed saved report; never a job", async () => {
    for (const [i, s] of SAMPLE_WALLETS.entries()) {
      savedAudit.mockReset().mockRejectedValue(new Error("database call took over 60 s"));
      const res = await get(s.address);
      expect(res.status).toBe(200);
      const body = await res.json();
      expect(body.kind).toBe("saved");
      expect(body.audit.wallet).toBe(s.address);
      expect(body.audit.createdAt).toBe(COMMITTED[i].body.createdAt);
      expect(savedAudit).toHaveBeenCalledTimes(2);
      // None saved in the database: the committed copy too.
      savedAudit.mockReset().mockResolvedValue(null);
      expect((await (await get(s.address)).json()).audit.wallet).toBe(s.address);
    }
    expect(startOrJoin).not.toHaveBeenCalled();
    expect(after).not.toHaveBeenCalled();
  });

  it("keeps the 10-minute rule for any other wallet", async () => {
    startOrJoin.mockResolvedValue({ jobId: JOB, created: false });
    await get(WALLET);
    expect(savedAudit.mock.calls[0][2]).toBeUndefined();
    expect(SAMPLE_WALLETS.map((s) => s.label)).toEqual(["Mostly low-cost swaps", "Typical swaps", "Costlier swaps"]);
  });

  it("rejects an address that is not a Solana wallet, starting nothing", async () => {
    const res = await get("not-a-wallet");
    expect(res.status).toBe(400);
    expect(startOrJoin).not.toHaveBeenCalled();
    expect(after).not.toHaveBeenCalled();
  });
});

// SPEC 11 "Protecting the live site" (owner, 10 Dec 2026).
describe("GET /api/audit protects the call allowance", () => {
  beforeEach(() => {
    after.mockReset();
    savedAudit.mockReset().mockResolvedValue(null);
    startOrJoin.mockReset();
    runJob.mockReset();
    savedOnlyMode.mockReset().mockResolvedValue(false);
  });

  it("passes a key for the connection, never the address itself", async () => {
    startOrJoin.mockResolvedValue({ jobId: JOB, created: true });
    await get(WALLET);
    const key = startOrJoin.mock.calls[0][2] as string;
    expect(key).toMatch(/^[0-9a-f]{32}$/);
    expect(key).not.toContain("203.0.113.7");
  });

  it("answers 429 with retryAfter and a Retry-After header when the connection has started too many audits", async () => {
    startOrJoin.mockResolvedValue({ retryAfter: 41 });
    const res = await get(WALLET);
    expect(res.status).toBe(429);
    expect(res.headers.get("retry-after")).toBe("41");
    expect(await res.json()).toMatchObject({ error: "rate_limited", retryAfter: 41 });
    expect(after).not.toHaveBeenCalled();
  });

  it("serves a saved audit under 10 minutes old without counting it against the limit", async () => {
    savedAudit.mockResolvedValue(SAVED);
    const res = await get(WALLET);
    expect(res.status).toBe(200);
    expect((await res.json()).kind).toBe("saved");
    expect(startOrJoin).not.toHaveBeenCalled();
  });

  it("past the day's threshold, serves the wallet's last saved audit of any age with the savedOnly notice", async () => {
    savedOnlyMode.mockResolvedValue(true);
    savedAudit.mockImplementation(async (_w: string, _now: number, maxAge?: number | null) => (maxAge === null ? SAVED : null));
    const res = await get(WALLET);
    expect(res.status).toBe(200);
    const body = await res.json();
    expect(body.kind).toBe("saved");
    expect(body.audit.notices.savedOnly).toBe(true);
    expect(startOrJoin).not.toHaveBeenCalled();
  });

  it("past the day's threshold with nothing saved, answers 503 upstream_unavailable and starts nothing", async () => {
    savedOnlyMode.mockResolvedValue(true);
    const res = await get(WALLET);
    expect(res.status).toBe(503);
    expect((await res.json()).error).toBe("upstream_unavailable");
    expect(startOrJoin).not.toHaveBeenCalled();
    expect(after).not.toHaveBeenCalled();
  });
});
