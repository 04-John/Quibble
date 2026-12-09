// One collector pass (SPEC 7.3), run locally on a schedule until the site is deployed.
//   tsx --env-file=.env.local scripts/collect.ts [--trigger cron]
//     [--backfill [--only addr,addr | --behind-hours h] [--concurrency n] [--budget-minutes m]]
//     [--no-fits]   skip the hourly pool fits (the owner's local cron: slow PC, flaky uplink)
// --behind-hours picks the tracked pools whose stored trades are more than h hours old.
// Schedule it under flock so two passes never overlap (see docs/COLLECTOR.md).
// Each fetched window is appended to logs/collector-windows.log, so the overlap
// between consecutive ranges can be checked.
import { appendFileSync, mkdirSync } from "node:fs";
import { format } from "node:util";
import { makeRedactor } from "../src/lib/redact";

// Everything this script prints passes through the redactor first: in GitHub
// Actions its output is public (the repo is public), and database errors name
// the host. Installed before anything else can log.
{
  const redact = makeRedactor(process.env);
  for (const level of ["log", "info", "warn", "error"] as const) {
    const write = level === "log" || level === "info" ? process.stdout : process.stderr;
    console[level] = (...args: unknown[]) => void write.write(redact(format(...args)) + "\n");
  }
  process.on("uncaughtException", (err) => {
    console.error("uncaught:", err);
    process.exit(1);
  });
  process.on("unhandledRejection", (err) => {
    console.error("unhandled rejection:", err);
    process.exit(1);
  });
}
import { coingeckoForCollector } from "../src/data/coingecko";
import { runCollector, trackedPools, type CollectorRunResult, type WindowLog } from "../src/data/collector";
import { scheduledPass } from "../src/data/scheduled";
import { closeDb } from "../src/data/db";

function arg(name: string): string | undefined {
  const i = process.argv.indexOf(name);
  return i >= 0 ? process.argv[i + 1] : undefined;
}

/** A numeric flag, checked against its range (the backfill workflow passes them from hand-typed inputs). */
function num(name: string, fallback: number, min: number, max: number): number {
  const raw = arg(name);
  if (raw === undefined || raw.trim() === "") return fallback;
  const n = Number(raw);
  if (!Number.isFinite(n) || n < min || n > max) throw new Error(`${name} must be a number from ${min} to ${max}`);
  return n;
}

const BASE58_ADDRESS = /^[1-9A-HJ-NP-Za-km-z]{32,44}$/;

async function main() {
  const backfill = process.argv.includes("--backfill");
  const budgetMinutes = num("--budget-minutes", 240, 1, 240);
  const concurrency = num("--concurrency", 8, 1, 16);
  const behindHours = arg("--behind-hours") === undefined ? undefined : num("--behind-hours", 2, 0, 24 * 30);
  const only = arg("--only")?.split(",").map((s) => s.trim()).filter(Boolean);
  if (only?.some((a) => !BASE58_ADDRESS.test(a))) throw new Error("--only takes comma-separated base58 pool addresses");
  // Watchdog: whatever hangs, the process ends, so it can never hold the lock
  // into the next 15-minute slot. Every network and database call also has its
  // own timeout; this is the last line of defence.
  const hardLimitMs = backfill ? (budgetMinutes + Math.min(15, Math.max(10, budgetMinutes / 4))) * 60_000 : 13 * 60_000;
  const watchdog = setTimeout(() => {
    console.log(`${new Date().toISOString()} watchdog: pass ran over ${hardLimitMs / 60_000} minutes; exiting so the next pass can run`);
    process.exit(3);
  }, hardLimitMs);
  const trigger = arg("--trigger") ?? (backfill ? "backfill" : "manual");
  mkdirSync("logs", { recursive: true });
  const log = (line: string) => appendFileSync("logs/collector-windows.log", line + "\n");
  const started = new Date().toISOString();
  const onWindow = (w: WindowLog) =>
    log([started, trigger, w.address, `position=${w.position ?? "none"}`, `from=${w.from}`, `to=${w.to}`, `overlap=${w.position === null ? 0 : w.position - w.from}`, `pages=${w.pages}`, `fetched=${w.fetched}`, `inserted=${w.inserted}`].join(" "));
  let r: CollectorRunResult;
  let extra = "";
  if (backfill) {
    let pools = only;
    if (behindHours !== undefined && !pools) {
      const now = Math.floor(Date.now() / 1000);
      pools = (await trackedPools()).filter((p) => p.lastTimestamp === null || now - p.lastTimestamp > behindHours * 3600).map((p) => p.address);
      console.log(`${new Date().toISOString()} ${pools.length} pools more than ${behindHours} h behind`);
    }
    r = await runCollector({
      client: coingeckoForCollector(),
      trigger,
      budgetMs: budgetMinutes * 60_000,
      // Fewer at a time on a slow uplink: each busy window is one large upload.
      concurrency,
      only: pools,
      flushEachPool: true,
      onWindow,
      onPool: (p) => console.log(`${new Date().toISOString()} ${p.address} windows=${p.windows} pages=${p.pages} inserted=${p.inserted}${p.error ? ` ERROR ${p.error}` : ""}`),
    });
  } else {
    // A scheduled pass must finish well inside its 15-minute slot.
    const s = await scheduledPass({ client: coingeckoForCollector(), trigger, budgetMs: 10 * 60_000, concurrency: 4, onWindow, fits: !process.argv.includes("--no-fits") });
    extra = `, ${s.poolsRefreshed} pools refreshed (${s.refreshCalls} calls), ${s.fits ? `fits written for ${s.fits.pools} pools (${s.fits.rows} rows)` : "fits off"}`;
    r = s;
  }
  console.log(`${new Date().toISOString()} run ${r.runId} (${r.trigger}): ${r.poolsRun}/${r.poolsDue} due pools run, ${r.poolsHeld} held by another pass, ${r.poolsCaughtUp} caught up, ${r.inserted} trades inserted, ${r.calls} calls, ${r.errors.length} errors, ${r.seconds}s${extra}`);
  for (const e of r.errors) console.log(`  error ${e.address}: ${e.error}`);
  await closeDb();
  clearTimeout(watchdog);
}
main().catch((e) => { console.error(e); process.exit(1); });
