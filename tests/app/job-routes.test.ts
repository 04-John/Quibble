// Continuation jobs (owner, 10 Dec 2026): a poll that finds a job stalled starts its next run after
// answering; the continue route runs the next part only with the server secret.
import { beforeEach, describe, expect, it, vi } from "vitest";

const after = vi.fn<(task: () => unknown) => void>();
vi.mock("next/server", async (orig) => ({ ...(await orig<typeof import("next/server")>()), after: (t: () => unknown) => after(t), connection: async () => undefined }));
const getJob = vi.fn();
const runJob = vi.fn();
vi.mock("@/data/jobs", () => ({ getJob: (...a: unknown[]) => getJob(...a), runJob: (...a: unknown[]) => runJob(...a) }));

const poll = (await import("@/app/api/audit/jobs/[id]/route")).GET;
const cont = (await import("@/app/api/audit/jobs/[id]/continue/route")).POST;

const JOB = "7d0c0a8e-4a0b-4c5e-9a43-2f1d2b6e9c11";
const params = { params: Promise.resolve({ id: JOB }) };
const job = { jobId: JOB, status: "running" };

describe("GET /api/audit/jobs/{id}", () => {
  beforeEach(() => {
    after.mockReset();
    getJob.mockReset();
    runJob.mockReset();
  });

  it("starts the next run of a stalled job after answering, without waiting for it", async () => {
    getJob.mockResolvedValue({ job, resume: true });
    runJob.mockReturnValue(new Promise(() => undefined));
    const res = await poll(new Request(`https://site.example/api/audit/jobs/${JOB}`), params);
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual(job);
    expect(runJob).not.toHaveBeenCalled();
    after.mock.calls[0][0]();
    expect(runJob).toHaveBeenCalledWith(JOB, "https://site.example");
  });

  it("only reads a job that is running normally", async () => {
    getJob.mockResolvedValue({ job, resume: false });
    await poll(new Request(`https://site.example/api/audit/jobs/${JOB}`), params);
    expect(after).not.toHaveBeenCalled();
  });
});

describe("POST /api/audit/jobs/{id}/continue", () => {
  beforeEach(() => {
    after.mockReset();
    runJob.mockReset();
    vi.stubEnv("COLLECT_SECRET", "s3cret-for-tests");
  });

  it("refuses a request without the secret, or with a wrong one", async () => {
    expect((await cont(new Request(`https://site.example/x`, { method: "POST" }), params)).status).toBe(401);
    expect((await cont(new Request(`https://site.example/x`, { method: "POST", headers: { "x-continue-secret": "wrong" } }), params)).status).toBe(401);
    expect(after).not.toHaveBeenCalled();
  });

  it("with the secret, answers 202 and runs the next part after the response", async () => {
    const res = await cont(new Request(`https://site.example/x`, { method: "POST", headers: { "x-continue-secret": "s3cret-for-tests" } }), params);
    expect(res.status).toBe(202);
    after.mock.calls[0][0]();
    expect(runJob).toHaveBeenCalledWith(JOB, "https://site.example");
  });
});
