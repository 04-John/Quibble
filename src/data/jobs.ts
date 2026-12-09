// Audits as background jobs (owner, 9 Dec 2026): no web request waits for a whole audit. A job
// row holds screen 04's progress; the audit writes it as it goes (at most about once a second),
// and the page polls it. A job that stops updating (its function was stopped) reads as failed.

import { randomUUID } from "node:crypto";
import { and, desc, eq, gte } from "drizzle-orm";
import { AuditJob, AuditResponse, type ApiError } from "../types/api";
import { runAudit, type AuditProgress } from "./audit";
import { CoinGeckoError, takeCallCounts } from "./coingecko";
import { db, recordCalls, schema, withDbTimeout } from "./db";
import { serial } from "../lib/concurrency";

/** A running job not updated for this long has stopped (progress is written at least every few seconds while it runs). */
export const JOB_STALE_SECONDS = 90;
/** Progress is written at most this often, plus at every change of step. */
const PROGRESS_EVERY_MS = 1000;

const unixNow = () => Math.floor(Date.now() / 1000);

/** The running job for this wallet, or a new one. `created` tells the caller to start it. */
export async function startOrJoin(wallet: string, now: number): Promise<{ jobId: string; created: boolean }> {
  const j = schema.auditJobs;
  const [running] = await withDbTimeout("running job", () =>
    db().select({ id: j.id }).from(j).where(and(eq(j.wallet, wallet), eq(j.status, "running"), gte(j.updatedAt, now - JOB_STALE_SECONDS))).orderBy(desc(j.startedAt)).limit(1),
  );
  if (running) return { jobId: running.id, created: false };
  const jobId = randomUUID();
  const progress: AuditProgress = { step: "find_swaps", legsFound: null, moreSwaps: false, pools: null, legsDone: 0, legs: [] };
  await withDbTimeout("new job", () => db().insert(j).values({ id: jobId, wallet, status: "running", progress, startedAt: now, updatedAt: now }));
  return { jobId, created: true };
}

/** What a failed audit tells the page (SPEC 8: data error → screen 17, too many requests → 18). */
export function jobError(e: unknown): NonNullable<AuditJob["error"]> {
  if (e instanceof CoinGeckoError) {
    if (e.status === 429 || /HTTP 429/.test(e.message)) return { error: "rate_limited", message: "CoinGecko is limiting requests right now. Try again in a minute." };
    return { error: "upstream_unavailable", message: "The trade data could not be fetched. Try again shortly." };
  }
  return { error: "internal", message: "The audit stopped unexpectedly." };
}

/** Run the audit for a job, writing its progress, then its result or error. Never throws. */
export async function runJob(jobId: string, wallet: string, now: number): Promise<void> {
  const j = schema.auditJobs;
  const write = serial();
  let lastWrite = 0;
  let lastStep = "";
  const save = (progress: AuditProgress, force = false) => {
    const ms = Date.now();
    if (!force && progress.step === lastStep && ms - lastWrite < PROGRESS_EVERY_MS) return Promise.resolve();
    lastWrite = ms;
    lastStep = progress.step;
    return write(() => withDbTimeout("job progress", () => db().update(j).set({ progress, updatedAt: unixNow() }).where(eq(j.id, jobId))).then(() => undefined)).catch(() => undefined);
  };
  let latest = null as AuditProgress | null; // set inside the callback below
  // A heartbeat, so a long step with no progress (a busy pool's trades) never reads as stopped.
  const beat = setInterval(() => latest && void save(latest, true), 20_000);
  try {
    const r = await runAudit({
      address: wallet,
      now,
      // Step lines in the server log (Vercel's function logs): where a slow audit spends its time.
      onStep: (name, ms, detail) => console.log(`audit ${jobId.slice(0, 8)} ${name}${ms ? ` ${Math.round(ms)} ms` : ""}${detail ? ` ${JSON.stringify(detail)}` : ""}`),
      onProgress: (p) => {
        latest = p;
        void save(p);
      },
    });
    clearInterval(beat);
    const final: AuditProgress = { step: "rank", legsFound: latest?.legsFound ?? r.response.legs.length, moreSwaps: r.response.notices.moreSwaps, pools: latest?.pools ?? null, legsDone: latest?.legsDone ?? r.response.legs.length, legs: r.response.legs };
    await write(() =>
      withDbTimeout("job done", () => db().update(j).set({ status: "done", progress: final, auditCreatedAt: r.response.createdAt, timings: r.timings, updatedAt: unixNow() }).where(eq(j.id, jobId))),
    );
    // The fetched trades are written after the report is ready; their time is recorded too.
    await r.writes;
    await withDbTimeout("job timings", () => db().update(j).set({ timings: r.timings }).where(eq(j.id, jobId))).catch(() => undefined);
  } catch (e) {
    clearInterval(beat);
    console.error(`audit job ${jobId} failed:`, e instanceof Error ? e.message.slice(0, 300) : e);
    await write(() => withDbTimeout("job failed", () => db().update(j).set({ status: "failed", error: jobError(e), updatedAt: unixNow() }).where(eq(j.id, jobId)))).catch(() => undefined);
  } finally {
    // SPEC 7.6: every CoinGecko call is counted, against the 500,000 allowance.
    await recordCalls("audit", takeCallCounts()).catch(() => undefined);
  }
}

/** A job in the contract's shape, or null when there is none with that id. */
export async function getJob(jobId: string, now: number): Promise<AuditJob | null> {
  const j = schema.auditJobs;
  const [row] = await withDbTimeout("get job", () => db().select().from(j).where(eq(j.id, jobId)).limit(1));
  if (!row) return null;
  const progress = row.progress as AuditProgress;
  let status = row.status as AuditJob["status"];
  let error = (row.error as AuditJob["error"]) ?? null;
  if (status === "running" && row.updatedAt < now - JOB_STALE_SECONDS) {
    status = "failed";
    error = { error: "internal", message: "The audit stopped before it finished. Try again." } satisfies Pick<ApiError, "message"> & { error: "internal" };
  }
  let audit: AuditResponse | null = null;
  if (status === "done" && row.auditCreatedAt !== null) {
    const a = schema.audits;
    const [saved] = await withDbTimeout("job audit", () => db().select().from(a).where(and(eq(a.wallet, row.wallet), eq(a.createdAt, row.auditCreatedAt!))).limit(1));
    if (saved) {
      const parsed = AuditResponse.safeParse({ ...(saved.summary as object), legs: saved.legs, fromSaved: false });
      if (parsed.success) audit = parsed.data;
    }
  }
  return AuditJob.parse({
    jobId: row.id,
    wallet: row.wallet,
    status,
    step: progress.step,
    legsFound: progress.legsFound,
    moreSwaps: progress.moreSwaps,
    pools: progress.pools,
    legsDone: progress.legsDone,
    legs: progress.legs,
    startedAt: row.startedAt,
    updatedAt: row.updatedAt,
    audit,
    error: status === "failed" ? error : null,
  });
}
