// Read the base fee of every tracked Meteora pool on chain (SPEC 4.4, fee
// source 3) and store it in `pools` with fee_source 'onchain'. Base fees change
// rarely; run by hand, or after adding pools. The hourly refresh keeps an
// on-chain fee whenever CoinGecko's record and the pool name have none.
//
//   tsx --env-file=.env.local scripts/onchain-fees.ts [--dry-run]
//
// Pools whose fee cannot be read are left as they are and listed.

import { and, eq, like } from "drizzle-orm";
import { closeDb, db, schema } from "../src/data/db";
import { decodeMeteoraFee } from "../src/data/meteora-fee";
import { getAccounts } from "../src/data/rpc";
import { makeRedactor } from "../src/lib/redact";

async function main() {
  const dry = process.argv.includes("--dry-run");
  const p = schema.pools;
  const pools = await db().select({ address: p.address, name: p.name, dex: p.dex, feePct: p.feePct, feeSource: p.feeSource }).from(p).where(and(eq(p.tracked, true), like(p.dex, "meteora%")));
  const tracked = pools;
  const accounts = await getAccounts(tracked.map((x) => x.address));
  let stored = 0;
  const failed: string[] = [];
  for (const [i, pool] of tracked.entries()) {
    const acc = accounts[i];
    const r = acc ? decodeMeteoraFee(acc.owner, acc.data) : { ok: false as const, reason: "account not found" };
    if (!r.ok) {
      failed.push(`${pool.name} ${pool.address}: ${r.reason}`);
      continue;
    }
    // CoinGecko's record or the pool name come first (SPEC 4.4 sources 1 and 2).
    if (pool.feeSource === "pool" || pool.feeSource === "name") continue;
    console.log(`${pool.name} (${pool.dex}) ${r.feePct.toFixed()}%${r.feeIsLowerBound ? " at least" : ""}  [${r.detail}]`);
    if (!dry) {
      await db().update(p).set({ feePct: r.feePct.toFixed(), feeSource: "onchain", feeIsLowerBound: r.feeIsLowerBound }).where(eq(p.address, pool.address));
      stored++;
    }
  }
  console.log(`${dry ? "dry run: " : ""}${stored} fees stored; ${failed.length} not read`);
  for (const f of failed) console.log(`  not read: ${f}`);
  await closeDb();
}

main().catch((e) => {
  console.error(makeRedactor(process.env)(String(e)));
  process.exit(1);
});
