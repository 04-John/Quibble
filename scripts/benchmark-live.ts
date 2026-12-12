// Benchmark audits on a deployed site (owner, 10 Dec 2026): one wallet at a time, since each
// function instance has its own CoinGecko rate limiter. For each wallet: wall time from the first
// request to the finished job, legs found, measured, judged (medium or high), failed, and the
// low-confidence reasons. A wallet whose audit was saved under 10 minutes ago is reported as such
// (its time would not be an audit's), never mixed into the timings.
//
//   node node_modules/tsx/dist/cli.mjs scripts/benchmark-live.ts <base url> <out.json> <address> ...
import { writeFileSync } from "node:fs";
import { AuditJob, AuditStartResponse, type AuditResponse } from "@/types/api";

// Continuation jobs (10 Dec 2026) may take several runs of a few minutes each.
const MAX_WAIT_MS = 40 * 60_000;

async function get(url: string): Promise<{ status: number; body: unknown }> {
  for (let attempt = 1; ; attempt++) {
    try {
      const r = await fetch(url, { signal: AbortSignal.timeout(60_000) });
      return { status: r.status, body: await r.json() };
    } catch (e) {
      if (attempt >= 4) throw e;
      await new Promise((r) => setTimeout(r, 2000 * attempt));
    }
  }
}

function describe(audit: AuditResponse) {
  const reasons: Record<string, number> = {};
  for (const l of audit.legs) if (l.confidence === "low") for (const r of l.confidenceReasons) reasons[r] = (reasons[r] ?? 0) + 1;
  const measured = audit.legs.length;
  const judged = audit.legs.filter((l) => l.confidence !== "low").length;
  // SPEC 4.5 peer verdict: judged against peers only (low, with a verdict).
  const peerJudged = audit.legs.filter((l) => l.confidence === "low" && l.peerVerdict).length;
  return { measured, judged, peerJudged, failed: audit.notices.legsFailed, found: measured + audit.notices.legsFailed, moreSwaps: audit.notices.moreSwaps, lowReasons: reasons };
}

async function one(base: string, address: string) {
  let t0 = Date.now();
  let start = await get(`${base}/api/audit?address=${address}`);
  // The site's per-IP limit (3 new audits a minute, SPEC 11) applies to the benchmark too: wait as told.
  for (let i = 0; start.status === 429 && i < 10; i++) {
    const wait = Number((start.body as { retryAfter?: number }).retryAfter ?? 60);
    await new Promise((r) => setTimeout(r, (wait + 1) * 1000));
    start = await get(`${base}/api/audit?address=${address}`);
  }
  if (start.status >= 400) return { address, error: start.body };
  t0 = Date.now(); // timed from the request that started the audit, not from the limit's wait
  const s = AuditStartResponse.parse(start.body);
  if (s.kind === "saved") return { address, savedWithin10Min: true, ...describe(s.audit) };
  const steps: Record<string, number> = {};
  for (;;) {
    const r = await get(`${base}/api/audit/jobs/${s.jobId}`);
    const job = AuditJob.parse(r.body);
    if (!(job.step in steps)) steps[job.step] = Math.round((Date.now() - t0) / 100) / 10;
    if (job.status === "failed") return { address, seconds: (Date.now() - t0) / 1000, failed: job.error };
    if (job.status === "done" && job.audit) return { address, seconds: Math.round((Date.now() - t0) / 100) / 10, stepsAt: steps, ...describe(job.audit) };
    if (Date.now() - t0 > MAX_WAIT_MS) return { address, seconds: (Date.now() - t0) / 1000, error: "still running" };
    await new Promise((r) => setTimeout(r, 1000));
  }
}

async function main() {
  const [base, out, ...wallets] = process.argv.slice(2);
  const results = [];
  for (const w of wallets) {
    const full = await one(base.replace(/\/$/, ""), w);
    // MASK_ADDRESSES (refresh-audits workflow): wallets that are not the benchmark's own show only a prefix.
    const r = process.env.MASK_ADDRESSES ? { ...full, address: `${w.slice(0, 6)}…` } : full;
    console.log(JSON.stringify(r));
    results.push(r);
    writeFileSync(out, JSON.stringify(results, null, 2));
  }
  const done = results.filter((r): r is typeof r & { measured: number; judged: number; found: number } => "judged" in r && !("savedWithin10Min" in r));
  const found = done.reduce((n, r) => n + r.found, 0);
  const judged = done.reduce((n, r) => n + r.judged, 0);
  const peer = done.reduce((n, r) => n + ((r as { peerJudged?: number }).peerJudged ?? 0), 0);
  const pct = (x: number) => `${((100 * x) / Math.max(1, found)).toFixed(1)}%`;
  console.log(`TOTAL wallets ${done.length} found ${found} judged ${judged} (${pct(judged)}) judged against peers ${peer} (${pct(peer)}) together ${pct(judged + peer)}`);
}

main().then(() => process.exit(0));
