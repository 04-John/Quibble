// Live page checks (owner, 13 Dec 2026): fetches pages of the deployed site from a runner, times each, checks for
// text that must or must not be on it, saves the HTML, and reports any audit job the checks started (none may).
// Sample wallets and token mints only.
//   node node_modules/tsx/dist/cli.mjs scripts/page-check.ts <base url> <out dir> kind:name=/path ...
// kind: wallet (the saved report: "Your swaps" present, "Auditing wallet" absent), shared (the /r/ card:
// "this wallet" present, "Auditing wallet" absent), page (status only).
import { mkdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { gte } from "drizzle-orm";
import { closeDb, db } from "@/data/db";
import * as schema from "@/data/schema";

const MARKERS: Record<string, { present: string[]; absent: string[] }> = {
  wallet: { present: ["Your swaps"], absent: ["Auditing wallet"] },
  shared: { present: ["this wallet"], absent: ["Auditing wallet"] },
  page: { present: [], absent: [] },
};

async function main() {
  const [base, out, ...items] = process.argv.slice(2);
  mkdirSync(out, { recursive: true });
  const started = Math.floor(Date.now() / 1000) - 5;
  for (const item of items) {
    const m = item.match(/^(wallet|shared|page):([a-z0-9-]+)=(\/[A-Za-z0-9/_?=&.-]*)$/);
    if (!m) throw new Error(`bad item: ${item}`);
    const [, kind, name, path] = m;
    const t0 = Date.now();
    const res = await fetch(base + path, { signal: AbortSignal.timeout(60_000) });
    const html = await res.text();
    const seconds = (Date.now() - t0) / 1000;
    writeFileSync(join(out, `${name}.html`), html);
    const k = MARKERS[kind];
    console.log(JSON.stringify({ name, path, status: res.status, seconds, bytes: html.length, present: Object.fromEntries(k.present.map((s) => [s, html.includes(s)])), absent: Object.fromEntries(k.absent.map((s) => [s, !html.includes(s)])) }));
  }
  const jobs = await db().select({ wallet: schema.auditJobs.wallet, startedAt: schema.auditJobs.startedAt }).from(schema.auditJobs).where(gte(schema.auditJobs.startedAt, started));
  console.log(`audit jobs started since the checks began: ${jobs.length}`);
  await closeDb();
}
main().catch((e) => {
  console.error(e instanceof Error ? e.message : e);
  process.exit(1);
});
