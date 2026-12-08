// Hourly pool fits by hand (SPEC 7.3): the scheduled pass does this every hour.
//   tsx --env-file=.env.local scripts/fits.ts [--only addr,addr] [--hours-back n] [--recompute]
// With no flags: rows missing among every tracked pool's last 6 hours. --hours-back n fits the
// last n hour boundaries (a backfill, for the index); --recompute rewrites rows that exist.
import { format } from "node:util";
import { makeRedactor } from "../src/lib/redact";
{
  const redact = makeRedactor(process.env);
  for (const level of ["log", "info", "warn", "error"] as const) {
    const write = level === "log" || level === "info" ? process.stdout : process.stderr;
    console[level] = (...args: unknown[]) => void write.write(redact(format(...args)) + "\n");
  }
}
import { closeDb } from "../src/data/db";
import { refreshPoolFits } from "../src/data/fits";
import { HOUR_SECONDS } from "../src/engine/poolfit";

const arg = (name: string) => {
  const i = process.argv.indexOf(name);
  return i >= 0 ? process.argv[i + 1] : undefined;
};

async function main() {
  const now = Math.floor(Date.now() / 1000);
  const only = arg("--only")?.split(",").map((s) => s.trim()).filter(Boolean);
  if (only?.some((a) => !/^[1-9A-HJ-NP-Za-km-z]{32,44}$/.test(a))) throw new Error("--only takes comma-separated base58 pool addresses");
  const back = arg("--hours-back");
  const n = back === undefined ? undefined : Number(back);
  if (n !== undefined && !(Number.isInteger(n) && n >= 1 && n <= 24 * 30)) throw new Error("--hours-back must be a whole number from 1 to 720");
  const latest = Math.floor(now / HOUR_SECONDS) * HOUR_SECONDS;
  const hours = n === undefined ? undefined : Array.from({ length: n }, (_, i) => latest - i * HOUR_SECONDS);
  const started = Date.now();
  const r = await refreshPoolFits({
    now,
    addresses: only,
    hours,
    recompute: process.argv.includes("--recompute") ? "all" : [],
    onPool: (p) => console.log(`${p.address}: ${p.hours.length} rows, ${p.withSlope} with a slope, ${(p.ms / 1000).toFixed(1)} s`),
  });
  console.log(`${r.length} pools, ${r.reduce((s, p) => s + p.hours.length, 0)} rows, ${((Date.now() - started) / 1000).toFixed(0)} s`);
  await closeDb();
}
main().catch((e) => { console.error(e); process.exit(1); });
