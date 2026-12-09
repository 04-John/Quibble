// GET /api/audit (owner, 9 Dec 2026): the audit runs as a background job scheduled with Next's after(),
// which Vercel backs with waitUntil, so the function keeps running after the response. The response
// must never wait for the audit.
import { beforeEach, describe, expect, it, vi } from "vitest";

const after = vi.fn<(task: () => unknown) => void>();
vi.mock("next/server", async (orig) => ({ ...(await orig<typeof import("next/server")>()), after: (t: () => unknown) => after(t), connection: async () => undefined }));

const savedAudit = vi.fn();
vi.mock("@/data/audit", () => ({ savedAudit: (...a: unknown[]) => savedAudit(...a) }));
const startOrJoin = vi.fn();
const runJob = vi.fn();
vi.mock("@/data/jobs", () => ({ startOrJoin: (...a: unknown[]) => startOrJoin(...a), runJob: (...a: unknown[]) => runJob(...a) }));

const { GET } = await import("@/app/api/audit/route");

// A real wallet (audited on 9 Dec 2026); the route only checks its form here.
const WALLET = "9HkpNL3dN6qkApF6wpzmVwzAZQpHppgCukahuy1g8VD1";
const JOB = "7d0c0a8e-4a0b-4c5e-9a43-2f1d2b6e9c11";
const get = (address: string) => GET(new Request(`http://localhost/api/audit?address=${address}`));

describe("GET /api/audit starts a background job", () => {
  beforeEach(() => {
    after.mockReset();
    savedAudit.mockReset().mockResolvedValue(null);
    startOrJoin.mockReset();
    runJob.mockReset();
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
    expect(runJob).toHaveBeenCalledWith(JOB, WALLET, expect.any(Number));
  });

  it("joins a running job for the same wallet without starting a second audit", async () => {
    startOrJoin.mockResolvedValue({ jobId: JOB, created: false });
    const res = await get(WALLET);
    expect(res.status).toBe(202);
    expect(await res.json()).toEqual({ kind: "job", jobId: JOB });
    expect(after).not.toHaveBeenCalled();
  });

  it("rejects an address that is not a Solana wallet, starting nothing", async () => {
    const res = await get("not-a-wallet");
    expect(res.status).toBe(400);
    expect(startOrJoin).not.toHaveBeenCalled();
    expect(after).not.toHaveBeenCalled();
  });
});
