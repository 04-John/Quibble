// Read-only (owner, 12 Dec 2026): a wallet's latest audit jobs and the failures each recorded
// (`audit_jobs.timings.failures`: pool, trade, attempt, error), to find why a leg failed.
//   tsx --env-file=.env.local scripts/job-failures.ts <wallet>
import { desc, eq } from "drizzle-orm";
import { closeDb, db } from "../src/data/db";
import * as schema from "../src/data/schema";

async function main() {
  const wallet = process.argv[2] ?? "";
  if (!/^[1-9A-HJ-NP-Za-km-z]{32,44}$/.test(wallet)) throw new Error("usage: job-failures.ts <wallet>");
  const j = schema.auditJobs;
  const jobs = await db().select().from(j).where(eq(j.wallet, wallet)).orderBy(desc(j.startedAt)).limit(3);
  for (const job of jobs) {
    const t = (job.timings ?? {}) as { failures?: unknown[]; [k: string]: unknown };
    const st = (job.state ?? {}) as { attempts?: Record<string, number> };
    console.log(`job ${job.id.slice(0, 8)} ${job.status} started ${new Date(job.startedAt * 1000).toISOString()} runs ${job.runs}`);
    console.log(`  progress ${JSON.stringify(job.progress)}`);
    console.log(`  attempts ${JSON.stringify(st.attempts ?? {})}`);
    for (const f of t.failures ?? []) console.log(`  failure ${JSON.stringify(f)}`);
    const keys = Object.keys(t).filter((k) => k !== "failures");
    console.log(`  timings ${JSON.stringify(Object.fromEntries(keys.map((k) => [k, t[k]])))}`.slice(0, 1500));
  }
  await closeDb();
}
main().catch((e) => {
  console.error(e instanceof Error ? e.message.slice(0, 300) : e);
  process.exit(1);
});
