// Read-only (owner, 13 Dec 2026): for each sample wallet, its latest saved audits (time, method version, and whether
// each still passes the contract, with the first issues if not), what GET /api/audit would serve now, and its audit
// jobs since 12 Dec 12:00 UTC (status, error, runs). Sample wallets are public; nothing else is named.
import { and, desc, eq, gte, lte } from "drizzle-orm";
import { SAMPLE_WALLETS } from "../src/config/samples";
import { savedAudit } from "../src/data/audit";
import { closeDb, db } from "../src/data/db";
import * as schema from "../src/data/schema";
import { isEarlierMethod } from "../src/engine/method-version";
import { AuditResponse } from "../src/types/api";

const iso = (s: number) => new Date(s * 1000).toISOString();

async function main() {
  const now = Math.floor(Date.now() / 1000);
  for (const { address, label } of SAMPLE_WALLETS) {
    console.log(`\n${label}: ${address}`);
    const rows = await db().select().from(schema.audits).where(eq(schema.audits.wallet, address)).orderBy(desc(schema.audits.createdAt)).limit(3);
    for (const r of rows) {
      const p = AuditResponse.safeParse({ ...(r.summary as object), legs: r.legs, fromSaved: true });
      const mv = (r.summary as { methodVersion?: number }).methodVersion;
      console.log(`  audit ${iso(r.createdAt)} methodVersion ${mv} parses ${p.success}${p.success ? "" : " " + JSON.stringify(p.error.issues.slice(0, 4).map((i) => ({ path: i.path.join("."), code: i.code, message: i.message })))}`);
    }
    const served = await savedAudit(address, now, null);
    console.log(`  served now: ${served ? `audit ${iso(served.createdAt)} earlierMethod ${isEarlierMethod(served)}` : "none (a job would start)"}`);
    const j = schema.auditJobs;
    const jobs = await db().select().from(j).where(and(eq(j.wallet, address), gte(j.startedAt, Date.UTC(2026, 11, 12, 12) / 1000))).orderBy(desc(j.startedAt));
    for (const job of jobs) console.log(`  job ${job.id.slice(0, 8)} ${job.status} started ${iso(job.startedAt)} updated ${iso(job.updatedAt)} runs ${job.runs} audit ${job.auditCreatedAt ? iso(job.auditCreatedAt) : null} error ${JSON.stringify(job.error)}`);
  }
  // Every audit job from 11:30 to 12:45 UTC on 13 Dec (owner's sweep saw a failure at about 12:05): wallet prefix only,
  // whether it is a sample wallet or merely starts like one, its status, error and recorded failures.
  const j = schema.auditJobs;
  const from = Date.UTC(2026, 11, 13, 11, 30) / 1000;
  const to = Date.UTC(2026, 11, 13, 12, 45) / 1000;
  const jobs = await db().select().from(j).where(and(gte(j.startedAt, from), lte(j.startedAt, to))).orderBy(desc(j.startedAt));
  console.log(`\njobs 11:30-12:45 UTC: ${jobs.length}`);
  for (const job of jobs) {
    const like = SAMPLE_WALLETS.find((s) => s.address.slice(0, 6) === job.wallet.slice(0, 6));
    const t = (job.timings ?? {}) as { failures?: unknown[] };
    console.log(`  job ${job.id.slice(0, 8)} wallet ${job.wallet.slice(0, 6)}… (${job.wallet.length} chars) sample ${SAMPLE_WALLETS.some((s) => s.address === job.wallet)} startsLikeSample ${like ? like.label : false} ${job.status} started ${iso(job.startedAt)} updated ${iso(job.updatedAt)} runs ${job.runs} error ${JSON.stringify(job.error)}`);
    for (const f of (t.failures ?? []).slice(0, 5)) console.log(`    failure ${JSON.stringify(f).slice(0, 400)}`);
    const rest = Object.fromEntries(Object.entries(t).filter(([k]) => k !== "failures"));
    console.log(`    timings ${JSON.stringify(rest).slice(0, 600)}`);
  }
  await closeDb();
}
main().catch((e) => {
  console.error(e instanceof Error ? e.message.slice(0, 300) : e);
  process.exit(1);
});
