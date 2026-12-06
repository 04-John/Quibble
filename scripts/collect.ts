// One collector pass (SPEC 7.3), run locally on a schedule until the site is deployed.
//   tsx --env-file=.env.local scripts/collect.ts [--trigger cron] [--backfill [--only addr,addr] [--concurrency n]]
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
import { coingecko } from "../src/data/coingecko";
import { runCollector, type CollectorRunResult, type WindowLog } from "../src/data/collector";
import { scheduledPass } from "../src/data/scheduled";
import { closeDb } from "../src/data/db";

function arg(name: string): string | undefined {
  const i = process.argv.indexOf(name);
  return i >= 0 ? process.argv[i + 1] : undefined;
}

async function main() {
  const backfill = process.argv.includes("--backfill");
  // Watchdog: whatever hangs, the process ends, so it can never hold the lock
  // into the next 15-minute slot. Every network and database call also has its
  // own timeout; this is the last line of defence.
  const hardLimitMs = backfill ? 4 * 3600_000 + 15 * 60_000 : 13 * 60_000;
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
    r = await runCollector({
      client: coingecko(),
      trigger,
      budgetMs: 4 * 3600_000,
      // Fewer at a time on a slow uplink: each busy window is one large upload.
      concurrency: Number(arg("--concurrency") ?? 8),
      only: arg("--only")?.split(","),
      flushEachPool: true,
      onWindow,
      onPool: (p) => console.log(`${new Date().toISOString()} ${p.address} windows=${p.windows} pages=${p.pages} inserted=${p.inserted}${p.error ? ` ERROR ${p.error}` : ""}`),
    });
  } else {
    // A scheduled pass must finish well inside its 15-minute slot.
    const s = await scheduledPass({ client: coingecko(), trigger, budgetMs: 10 * 60_000, concurrency: 4, onWindow });
    extra = `, ${s.poolsRefreshed} pools refreshed (${s.refreshCalls} calls)`;
    r = s;
  }
  console.log(`${new Date().toISOString()} run ${r.runId} (${r.trigger}): ${r.poolsRun}/${r.poolsDue} due pools run, ${r.poolsHeld} held by another pass, ${r.poolsCaughtUp} caught up, ${r.inserted} trades inserted, ${r.calls} calls, ${r.errors.length} errors, ${r.seconds}s${extra}`);
  for (const e of r.errors) console.log(`  error ${e.address}: ${e.error}`);
  await closeDb();
  clearTimeout(watchdog);
}
main().catch((e) => { console.error(e); process.exit(1); });
