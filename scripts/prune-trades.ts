// Delete stored trades older than N days (default 21). NEVER run this without the
// owner's explicit go-ahead (owner, 5 Dec 2026). It refuses to delete unless
// --yes is given, and prints what it would delete first.
//   tsx --env-file=.env.local scripts/prune-trades.ts [--days 21]          # dry run
//   tsx --env-file=.env.local scripts/prune-trades.ts [--days 21] --yes    # delete
import { sql } from "drizzle-orm";
import { closeDb, db } from "../src/data/db";

async function main() {
  const i = process.argv.indexOf("--days");
  const days = i >= 0 ? Number(process.argv[i + 1]) : 21;
  if (!Number.isInteger(days) || days < 1) throw new Error("--days must be a whole number of days");
  const cutoff = Math.floor(Date.now() / 1000) - days * 86400;
  const [c] = await db().execute<{ n: string }>(sql`select count(*) n from trades where timestamp < ${cutoff}`);
  console.log(`${c.n} trades older than ${days} days (before ${new Date(cutoff * 1000).toISOString()})`);
  if (!process.argv.includes("--yes")) {
    console.log("Dry run. Nothing deleted. Add --yes only with the owner's go-ahead.");
  } else {
    const r = await db().execute(sql`delete from trades where timestamp < ${cutoff}`);
    console.log(`deleted ${r.count} trades; run VACUUM (or let autovacuum) to reuse the space`);
  }
  await closeDb();
}
main().catch((e) => { console.error(e); process.exit(1); });
