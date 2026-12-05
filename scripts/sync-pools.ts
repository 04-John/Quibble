// Write the tracked list (src/data/tracked-pools.json) into the pools and
// collector_state tables. Pools no longer on the list are marked untracked;
// their stored trades are kept.
//   tsx --env-file=.env.local scripts/sync-pools.ts
import { readFileSync } from "node:fs";
import { notInArray, sql } from "drizzle-orm";
import { closeDb, db, schema } from "../src/data/db";

interface Entry { address: string; name: string | null; dex: string; baseMint: string; quoteMint: string; tier: number; pollMinutes: number }

async function main() {
  const list = JSON.parse(readFileSync("src/data/tracked-pools.json", "utf8")).pools as Entry[];
  const now = Math.floor(Date.now() / 1000);
  const p = schema.pools;
  await db().transaction(async (tx) => {
    await tx
      .insert(p)
      .values(list.map((e) => ({ address: e.address, dex: e.dex, name: e.name, baseMint: e.baseMint, quoteMint: e.quoteMint, tracked: true, tier: e.tier, pollMinutes: e.pollMinutes, updatedAt: now })))
      .onConflictDoUpdate({
        target: p.address,
        set: { tracked: true, tier: sql`excluded.tier`, pollMinutes: sql`excluded.poll_minutes`, dex: sql`excluded.dex`, name: sql`excluded.name` },
      });
    await tx.update(p).set({ tracked: false, tier: null, pollMinutes: null }).where(notInArray(p.address, list.map((e) => e.address)));
    await tx.insert(schema.collectorState).values(list.map((e) => ({ poolAddress: e.address }))).onConflictDoNothing();
  });
  const [c] = await db().execute<{ tracked: string; total: string }>(sql`select count(*) filter (where tracked) tracked, count(*) total from pools`);
  console.log(`pools: ${c.tracked} tracked of ${c.total}`);
  await closeDb();
}
main().catch((e) => { console.error(e); process.exit(1); });
