// Reads every stored pool's two mints on chain and records each one's Token-2022 transfer fee in `tokens`
// (owner, 12 Dec 2026): a pool with a transfer-fee token on either side has its fee unverified (SPEC 4.4).
// Run before the index and Phase 5 jobs (.github/workflows/index.yml, phase5.yml); audits read their own.
//   tsx --env-file=.env.local scripts/transfer-fees.ts
import { closeDb, db, withDbTimeout } from "../src/data/db";
import * as schema from "../src/data/schema";
import { readTransferFees } from "../src/data/transfer-fees";

async function main() {
  const p = schema.pools;
  const pools = await withDbTimeout("pools", () => db().select({ name: p.name, tracked: p.tracked, base: p.baseMint, quote: p.quoteMint }).from(p));
  const read = await readTransferFees(pools.flatMap((x) => [x.base, x.quote]), Math.floor(Date.now() / 1000));
  const withFee = new Map([...read].filter(([, bps]) => (bps ?? 0) > 0));
  const hit = pools.filter((x) => withFee.has(x.base) || withFee.has(x.quote));
  console.log(`${read.size} mints read, ${withFee.size} with a transfer fee; ${hit.length} pools affected (${hit.filter((x) => x.tracked).length} tracked)`);
  for (const x of hit.filter((y) => y.tracked)) console.log(`  tracked: ${x.name} (${[x.base, x.quote].filter((m) => withFee.has(m)).map((m) => `${withFee.get(m)} bps`).join(", ")})`);
  await closeDb();
}
main().catch((e) => {
  console.error(e instanceof Error ? e.message.slice(0, 300) : e);
  process.exit(1);
});
