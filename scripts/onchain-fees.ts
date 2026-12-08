// Read every tracked pool's fee on chain (SPEC 4.4, fee source 3, and the
// Raydium AMM v4 and CPMM reads) and store it in `pools` with fee_source
// 'onchain', with the pool's program. Fees change rarely; run by hand, or after
// adding pools. A fee from CoinGecko's record or the pool name (sources 1 and 2)
// is kept; the program is stored for every pool.
//
//   tsx --env-file=.env.local scripts/onchain-fees.ts [--dry-run] [--save-fixture]
//
// --save-fixture writes the raw public account data (pools and fee configs) to
// tests/fixtures/onchain/tracked-pool-accounts.json for the reader's tests.

import { writeFileSync } from "node:fs";
import { eq } from "drizzle-orm";
import { closeDb, db, schema } from "../src/data/db";
import { decodePoolFee, feeConfigAddress } from "../src/data/onchain-fee";
import { getAccounts } from "../src/data/rpc";
import { makeRedactor } from "../src/lib/redact";

async function main() {
  const dry = process.argv.includes("--dry-run");
  const save = process.argv.includes("--save-fixture");
  const p = schema.pools;
  const pools = await db().select({ address: p.address, name: p.name, dex: p.dex, feeSource: p.feeSource }).from(p).where(eq(p.tracked, true));
  const accounts = await getAccounts(pools.map((x) => x.address));
  const configs = [...new Set(accounts.flatMap((a) => (a ? [feeConfigAddress(a.owner, a.data)] : [])).filter((x): x is string => x !== null))];
  const configAccounts = new Map((await getAccounts(configs)).map((a, i) => [configs[i], a]));

  let stored = 0;
  const failed: string[] = [];
  const fixture: { address: string; name: string | null; dex: string; owner: string; data_base64: string; config?: { address: string; data_base64: string } }[] = [];
  for (const [i, pool] of pools.entries()) {
    const acc = accounts[i];
    if (!acc) {
      failed.push(`${pool.name} ${pool.address}: account not found`);
      continue;
    }
    const cfgAddr = feeConfigAddress(acc.owner, acc.data);
    const cfg = cfgAddr ? configAccounts.get(cfgAddr) ?? null : null;
    fixture.push({ address: pool.address, name: pool.name, dex: pool.dex, owner: acc.owner, data_base64: Buffer.from(acc.data).toString("base64"), ...(cfg && cfgAddr ? { config: { address: cfgAddr, data_base64: Buffer.from(cfg.data).toString("base64") } } : {}) });
    const r = decodePoolFee({ owner: acc.owner, data: acc.data, config: cfg?.data ?? null });
    if (!r.ok) {
      failed.push(`${pool.name} ${pool.address}: ${r.reason}`);
      if (!dry && r.program) await db().update(p).set({ program: r.program }).where(eq(p.address, pool.address));
      continue;
    }
    const keep = pool.feeSource === "pool" || pool.feeSource === "name";
    console.log(`${pool.name} (${pool.dex}, ${r.program}) ${r.feePct.toFixed()}%${r.feeIsLowerBound ? " at least" : ""}${keep ? ` [kept ${pool.feeSource} fee]` : ""}  [${r.detail}]`);
    if (!dry) {
      await db()
        .update(p)
        .set(keep ? { program: r.program } : { program: r.program, feePct: r.feePct.toFixed(), feeSource: "onchain", feeIsLowerBound: r.feeIsLowerBound })
        .where(eq(p.address, pool.address));
      if (!keep) stored++;
    }
  }
  if (save) {
    const out = JSON.stringify({ _meta: { fetched_at: new Date().toISOString(), method: "getMultipleAccounts (base64)", note: "Raw public account data of the tracked pools and their fee config accounts." }, accounts: fixture }, null, 1);
    if (process.env.SOLANA_RPC_URL && out.includes(process.env.SOLANA_RPC_URL)) throw new Error("refusing to write: output contains the RPC URL");
    writeFileSync("tests/fixtures/onchain/tracked-pool-accounts.json", out + "\n");
    console.log(`saved tests/fixtures/onchain/tracked-pool-accounts.json (${fixture.length} pools)`);
  }
  console.log(`${dry ? "dry run: " : ""}${stored} fees stored; ${failed.length} not read`);
  for (const f of failed) console.log(`  not read: ${f}`);
  await closeDb();
}

main().catch((e) => {
  console.error(makeRedactor(process.env)(String(e)));
  process.exit(1);
});
