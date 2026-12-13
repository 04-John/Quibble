// Whether yesterday's (UTC) execution index is due (owner, 13 Dec 2026: GitHub skipped the 01:30 scheduled index
// run on 13 Dec and started 12 Dec's 14 hours late). Prints "due" when it is past 01:00 UTC and index_daily holds no
// row for yesterday, else "not due". The collect workflow, started every 15 minutes, then starts the index workflow.
// Database reads only.
import { eq, sql } from "drizzle-orm";
import { closeDb, db } from "@/data/db";
import * as schema from "@/data/schema";

async function main() {
  const now = new Date();
  const yesterday = new Date(now.getTime() - 86_400_000).toISOString().slice(0, 10);
  if (now.getUTCHours() < 1) return console.log(`not due (before 01:00 UTC; yesterday ${yesterday})`);
  const [row] = await db().select({ n: sql<number>`count(*)::int` }).from(schema.indexDaily).where(eq(schema.indexDaily.date, yesterday));
  console.log(row.n > 0 ? `not due (${yesterday} written)` : `due (${yesterday} missing)`);
}
main()
  .catch((e) => {
    console.error(e instanceof Error ? e.message.slice(0, 300) : e);
    process.exitCode = 1;
  })
  .finally(() => closeDb());
