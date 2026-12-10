// Saves real audit responses from a deployed site as fixtures for the interface (docs/LANES.md,
// "Fixtures"): the start response, the job's progress as screen 04 sees it, the finished job, and
// the saved audit a second request returns. Nothing is edited: each file is the response body as
// received, with `_meta` saying where and when it came from.
//
//   node node_modules/tsx/dist/cli.mjs scripts/save-api-fixtures.ts https://quibble-rho.vercel.app <label>=<address> ...
import { mkdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { AuditJob, AuditStartResponse } from "@/types/api";

const OUT = join(__dirname, "..", "tests", "fixtures", "api");
const POLL_MS = 1000;
const MAX_WAIT_MS = 330_000;

function save(name: string, request: string, status: number, body: unknown) {
  writeFileSync(join(OUT, `${name}.json`), JSON.stringify({ _meta: { request, status, savedAt: new Date().toISOString() }, body }, null, 2) + "\n");
  console.log("saved", name, status);
}

async function get(url: string): Promise<{ status: number; body: unknown }> {
  for (let attempt = 1; ; attempt++) {
    try {
      const r = await fetch(url, { signal: AbortSignal.timeout(60_000), headers: { "cache-control": "no-cache" } });
      return { status: r.status, body: await r.json() };
    } catch (e) {
      if (attempt >= 4) throw e;
      console.log("retry", url, (e as Error).message);
      await new Promise((r) => setTimeout(r, 2000 * attempt));
    }
  }
}

async function one(base: string, label: string, address: string) {
  const path = `/api/audit?address=${address}`;
  const start = await get(base + path);
  const parsed = AuditStartResponse.parse(start.body);
  save(`audit-start-${label}`, path, start.status, start.body);
  if (parsed.kind === "saved") {
    console.log(label, "was already saved; the job responses were not captured");
    return;
  }
  const jobPath = `/api/audit/jobs/${parsed.jobId}`;
  const t0 = Date.now();
  let lastKey = "";
  let n = 0;
  let firstLegs = false;
  for (;;) {
    const r = await get(base + jobPath);
    const job = AuditJob.parse(r.body);
    // One snapshot per change of step, the first with any measured leg, and the last.
    const key = `${job.status}|${job.step}`;
    const withLegs = job.legs.length > 0 && !firstLegs;
    if (key !== lastKey || withLegs || job.status !== "running") {
      n++;
      save(`job-${label}-${String(n).padStart(2, "0")}-${job.status}-${job.step ?? "none"}`, jobPath, r.status, r.body);
      lastKey = key;
      if (withLegs) firstLegs = true;
    }
    if (job.status !== "running") {
      console.log(label, job.status, `${Math.round((Date.now() - t0) / 1000)} s`, `legs ${job.legsDone}/${job.legsFound}`);
      break;
    }
    if (Date.now() - t0 > MAX_WAIT_MS) throw new Error(`${label}: still running after ${MAX_WAIT_MS / 1000} s`);
    await new Promise((r) => setTimeout(r, POLL_MS));
  }
  const again = await get(base + path);
  save(`audit-saved-${label}`, path, again.status, again.body);
}

async function main() {
  const [base, ...pairs] = process.argv.slice(2);
  if (!base || pairs.length === 0) throw new Error("usage: save-api-fixtures.ts <base url> <label>=<address> ...");
  mkdirSync(OUT, { recursive: true });
  await Promise.all(
    pairs.map((p) => {
      const [label, address] = p.split("=");
      return one(base.replace(/\/$/, ""), label, address).catch((e) => console.error(label, "failed:", (e as Error).message));
    }),
  );
}

main().then(() => process.exit(0));
