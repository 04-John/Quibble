// Continuation jobs (owner, 10 Dec 2026): a progress poll restarts a stalled job, so a lost
// follow-up trigger never leaves an audit stuck; a job never runs twice at once.
import { describe, expect, it } from "vitest";
import { LEASE_SECONDS, MAX_RUNS, resumeDecision, START_GRACE_SECONDS } from "@/data/jobs";

const now = 100_000;
const job = (x: Partial<Parameters<typeof resumeDecision>[0]>) => ({ status: "running", leaseUntil: null, runs: 1, updatedAt: now, ...x });

describe("resumeDecision", () => {
  it("leaves a finished or failed job alone", () => {
    expect(resumeDecision(job({ status: "done" }), now)).toBe("leave");
    expect(resumeDecision(job({ status: "failed" }), now)).toBe("leave");
  });

  it("a run holding its lease is running", () => {
    expect(resumeDecision(job({ leaseUntil: now + 10 }), now)).toBe("running");
    expect(resumeDecision(job({ leaseUntil: now }), now)).toBe("running");
  });

  it("an expired lease (the run was stopped) is resumed", () => {
    expect(resumeDecision(job({ leaseUntil: now - 1, updatedAt: now - LEASE_SECONDS }), now)).toBe("resume");
  });

  it("a released job waits briefly for its trigger, then a poll resumes it", () => {
    expect(resumeDecision(job({ leaseUntil: null, updatedAt: now - START_GRACE_SECONDS }), now)).toBe("running");
    expect(resumeDecision(job({ leaseUntil: null, updatedAt: now - START_GRACE_SECONDS - 1 }), now)).toBe("resume");
    // A new job no run has claimed yet is started the same way if its first trigger was lost.
    expect(resumeDecision(job({ runs: 0, leaseUntil: null, updatedAt: now - 60 }), now)).toBe("resume");
  });

  it("gives up after MAX_RUNS runs, so a job that cannot finish does not run forever", () => {
    expect(resumeDecision(job({ runs: MAX_RUNS, leaseUntil: now - 1, updatedAt: now - 400 }), now)).toBe("failed");
    expect(resumeDecision(job({ runs: MAX_RUNS - 1, leaseUntil: now - 1, updatedAt: now - 400 }), now)).toBe("resume");
  });
});
