// Audits as background jobs (owner, 9 Dec 2026): no web request waits for a whole audit. A job
// row holds screen 04's progress; the audit writes it as it goes (at most about once a second),
// and the page polls it.
//
// Continuation (owner, 10 Dec 2026): a job runs in one or more runs, one per function call. A run
// claims the job with a lease, measures what fits in its time budget, saves what it measured, and
// hands over to the next run with a request to /api/audit/jobs/{id}/continue. If that request is
// lost, or a run is stopped, the next progress poll finds the job stalled and starts the next run
// itself, so an audit never sticks. A time limit never fails a leg.

import { randomUUID } from "node:crypto";
import { and, desc, eq, gt, gte, isNull, lt, or, sql } from "drizzle-orm";
import { AuditJob, AuditResponse } from "../types/api";
import { decodeDecimals, encodeDecimals } from "../lib/decimal-json";
import { runAuditRun, type AuditProgress, type AuditResume } from "./audit";
import { CoinGeckoError, takeCallCounts } from "./coingecko";
import { callsOnDay, db, recordCalls, schema, withDbTimeout } from "./db";
import { serial } from "../lib/concurrency";

/** A run holds its job this long: longer than a function may run (300 s), so a live run is never doubled. */
export const LEASE_SECONDS = 320;
/** A released job not claimed this long after its last update is started by the next progress poll. */
export const START_GRACE_SECONDS = 20;
/** Runs one job may take: about 20 × 4 minutes, far beyond any audit seen; past it the job fails rather than loop. */
export const MAX_RUNS = 20;
/** A job is joined by a new request for the same wallet only while it has been updated this recently. */
const JOIN_SECONDS = 600;
/** Progress is written at most this often, plus at every change of step. */
const PROGRESS_EVERY_MS = 1000;

const unixNow = () => Math.floor(Date.now() / 1000);

/**
 * SPEC 11 "Protecting the live site": new audits one connection may start in a minute. Saved
 * audits and joining a wallet's running audit do not count, so reports already opened still load.
 */
export const AUDIT_STARTS_PER_MINUTE = 3;

/**
 * SPEC 11: once the day's recorded CoinGecko calls (UTC day, every source) reach this, no new audit
 * starts and saved audits are served with a notice. About 458,000 calls were left on 10 Dec for 21
 * days (about 21,800 a day); the collector uses about 5,000 a day.
 */
export const DAILY_CALL_THRESHOLD = 25_000;

/** Whether one more audit may start, given this connection's start times; else seconds until one may. */
export function startLimit(a: { recentStarts: number[]; now: number; perMinute?: number }): { ok: true } | { ok: false; retryAfter: number } {
  const per = a.perMinute ?? AUDIT_STARTS_PER_MINUTE;
  const inMinute = a.recentStarts.filter((s) => s > a.now - 60).sort((x, y) => x - y);
  if (inMinute.length < per) return { ok: true };
  return { ok: false, retryAfter: Math.max(1, inMinute[inMinute.length - per] + 60 - a.now) };
}

/** True when today's calls have reached `DAILY_CALL_THRESHOLD` (saved-audits-only mode). */
export async function savedOnlyMode(now: number): Promise<boolean> {
  return (await callsOnDay(new Date(now * 1000).toISOString().slice(0, 10))) >= DAILY_CALL_THRESHOLD;
}

/**
 * The running job for this wallet, or a new one. `created` tells the caller to start it. A new
 * one is refused with `retryAfter` when `client` has started `AUDIT_STARTS_PER_MINUTE` in the last minute.
 */
export async function startOrJoin(wallet: string, now: number, client?: string): Promise<{ jobId: string; created: boolean } | { retryAfter: number }> {
  const j = schema.auditJobs;
  const [running] = await withDbTimeout("running job", () =>
    db().select({ id: j.id }).from(j).where(and(eq(j.wallet, wallet), eq(j.status, "running"), gte(j.updatedAt, now - JOIN_SECONDS), lt(j.runs, MAX_RUNS))).orderBy(desc(j.startedAt)).limit(1),
  );
  if (running) return { jobId: running.id, created: false };
  if (client) {
    const starts = await withDbTimeout("client starts", () => db().select({ at: j.startedAt }).from(j).where(and(eq(j.client, client), gt(j.startedAt, now - 60))));
    const limit = startLimit({ recentStarts: starts.map((x) => x.at), now });
    if (!limit.ok) return { retryAfter: limit.retryAfter };
  }
  const jobId = randomUUID();
  const progress: AuditProgress = { step: "find_swaps", legsFound: null, moreSwaps: false, pools: null, legsDone: 0, legs: [] };
  await withDbTimeout("new job", () => db().insert(j).values({ id: jobId, wallet, status: "running", progress, startedAt: now, updatedAt: now, client: client ?? null }));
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

/**
 * What a progress poll does with a job (owner, 10 Dec 2026): "running" while a run holds its lease,
 * or for a short grace after a run released it (its follow-up request should claim it); "resume" when
 * the lease ran out (the run was stopped) or no run claimed it in time (the request was lost);
 * "failed" after `MAX_RUNS` runs; "leave" once done or failed.
 */
export function resumeDecision(job: { status: string; leaseUntil: number | null; runs: number; updatedAt: number }, now: number): "leave" | "running" | "resume" | "failed" {
  if (job.status !== "running") return "leave";
  if (job.leaseUntil !== null && job.leaseUntil >= now) return "running";
  if (job.leaseUntil === null && job.updatedAt >= now - START_GRACE_SECONDS) return "running";
  return job.runs >= MAX_RUNS ? "failed" : "resume";
}

/** Claim a running job for one run, atomically: no other run holds it, and it has runs left. Null if not claimed. */
async function claim(jobId: string, now: number) {
  const j = schema.auditJobs;
  const [row] = await withDbTimeout("claim job", () =>
    db()
      .update(j)
      .set({ leaseUntil: now + LEASE_SECONDS, runs: sql`${j.runs} + 1`, updatedAt: now })
      .where(and(eq(j.id, jobId), eq(j.status, "running"), lt(j.runs, MAX_RUNS), or(isNull(j.leaseUntil), lt(j.leaseUntil, now))))
      .returning(),
  );
  return row ?? null;
}

/** Ask for the next run in a new function call (fire and forget; a lost request is caught by the next poll). */
async function handOver(jobId: string, origin: string | undefined): Promise<void> {
  const secret = process.env.COLLECT_SECRET;
  if (!origin || !secret) return;
  await fetch(`${origin}/api/audit/jobs/${jobId}/continue`, { method: "POST", headers: { "x-continue-secret": secret }, signal: AbortSignal.timeout(10_000) })
    .then(() => undefined)
    .catch(() => undefined);
}

/**
 * One run of a job: claim it, measure what fits, then save the report (done), or save what was
 * measured and hand over to the next run (partial). Never throws. `origin` is the site's own
 * address, for the hand-over request.
 */
export async function runJob(jobId: string, origin?: string): Promise<void> {
  const j = schema.auditJobs;
  const row = await claim(jobId, unixNow()).catch(() => null);
  if (!row) return;
  const write = serial();
  let lastWrite = 0;
  let lastStep = "";
  const runStarted = Date.now();
  const steps: string[] = [];
  const save = (progress: AuditProgress, force = false) => {
    const ms = Date.now();
    if (!force && progress.step === lastStep && ms - lastWrite < PROGRESS_EVERY_MS) return Promise.resolve();
    lastWrite = ms;
    lastStep = progress.step;
    // The run's latest step lines go with each progress write, so a run stopped before its hand-over leaves where it was.
    return write(() => withDbTimeout("job progress", () => db().update(j).set({ progress, timings: { runSteps: steps.slice(-40) }, updatedAt: unixNow() }).where(eq(j.id, jobId))).then(() => undefined)).catch(() => undefined);
  };
  let latest = null as AuditProgress | null; // set inside the callback below
  // A heartbeat, so a long step with no progress (a busy pool's trades) shows the job is alive.
  const beat = setInterval(() => latest && void save(latest, true), 20_000);
  const resume = row.state ? (decodeDecimals(row.state) as AuditResume) : undefined;
  let handOverNext = false;
  try {
    const r = await runAuditRun({
      address: row.wallet,
      // Every run audits the same window: the job's start.
      now: row.startedAt,
      resume,
      // Step lines in the server log (Vercel's function logs): where a slow audit spends its time.
      onStep: (name, ms, detail) => {
        const line = `${Math.round((Date.now() - runStarted) / 1000)}s ${name}${ms ? ` ${Math.round(ms)} ms` : ""}${detail ? ` ${JSON.stringify(detail).slice(0, 300)}` : ""}`;
        steps.push(line);
        console.log(`audit ${jobId.slice(0, 8)} run ${row.runs} ${line}`);
      },
      onProgress: (p) => {
        latest = p;
        void save(p);
      },
    });
    clearInterval(beat);
    if (r.kind === "done") {
      const final: AuditProgress = { step: "rank", legsFound: latest?.legsFound ?? r.response.legs.length, moreSwaps: r.response.notices.moreSwaps, pools: latest?.pools ?? null, legsDone: latest?.legsDone ?? r.response.legs.length, legs: r.response.legs };
      await write(() =>
        withDbTimeout("job done", () =>
          db().update(j).set({ status: "done", progress: final, auditCreatedAt: r.response.createdAt, timings: r.timings, state: null, leaseUntil: null, updatedAt: unixNow() }).where(eq(j.id, jobId)),
        ),
      );
      // The fetched trades are written after the report is ready; their time is recorded too.
      await r.writes;
      await withDbTimeout("job timings", () => db().update(j).set({ timings: r.timings }).where(eq(j.id, jobId))).catch(() => undefined);
    } else {
      // Save what this run measured first, keeping the lease: if the function is stopped while the
      // fetched trades are being stored, the measured legs survive and the next run (resumed when the
      // lease runs out) only fetches the unstored trades again.
      await write(() =>
        withDbTimeout("job state", () => db().update(j).set({ progress: r.progress, state: encodeDecimals(r.resume), timings: r.timings, updatedAt: unixNow() }).where(eq(j.id, jobId))),
      );
      // Store this run's trades, so the next run reads them instead of fetching them again; then hand over.
      await r.writes;
      await write(() => withDbTimeout("job hand-over", () => db().update(j).set({ timings: r.timings, leaseUntil: null, updatedAt: unixNow() }).where(eq(j.id, jobId))));
      handOverNext = true;
    }
  } catch (e) {
    clearInterval(beat);
    console.error(`audit job ${jobId} run ${row.runs} failed:`, e instanceof Error ? e.message.slice(0, 300) : e);
    // The wallet's own trades could not be fetched: try again in the next run, up to MAX_RUNS; then the job fails.
    if (row.runs < MAX_RUNS && !(e instanceof CoinGeckoError && (e.status === 400 || e.status === 404))) {
      await write(() => withDbTimeout("job retry", () => db().update(j).set({ leaseUntil: null, updatedAt: unixNow() }).where(eq(j.id, jobId)))).catch(() => undefined);
      handOverNext = true;
    } else {
      await write(() => withDbTimeout("job failed", () => db().update(j).set({ status: "failed", error: jobError(e), leaseUntil: null, updatedAt: unixNow() }).where(eq(j.id, jobId)))).catch(() => undefined);
    }
  } finally {
    // SPEC 7.6: every CoinGecko call is counted, against the 500,000 allowance.
    await recordCalls("audit", takeCallCounts()).catch(() => undefined);
  }
  if (handOverNext) await handOver(jobId, origin);
}

/**
 * A job in the contract's shape, or null when there is none with that id. `resume` is true when the
 * job has stalled with work left (owner, 10 Dec 2026): the caller starts its next run.
 */
export async function getJob(jobId: string, now: number): Promise<{ job: AuditJob; resume: boolean } | null> {
  const j = schema.auditJobs;
  const [row] = await withDbTimeout("get job", () => db().select().from(j).where(eq(j.id, jobId)).limit(1));
  if (!row) return null;
  const progress = row.progress as AuditProgress;
  const decision = resumeDecision(row, now);
  let status = row.status as AuditJob["status"];
  let error = (row.error as AuditJob["error"]) ?? null;
  if (decision === "failed") {
    status = "failed";
    error = { error: "internal", message: "The audit could not finish. Try again." };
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
  const job = AuditJob.parse({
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
  return { job, resume: decision === "resume" };
}
