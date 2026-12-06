// Phase 3 probe: read every tracked Meteora pool account (SPEC 4.4, fee source 3)
// and save the raw data, so the base-fee decoder is written against real bytes.
// One getMultipleAccounts call per 100 pools.
//
// Run: node --env-file=.env.local scripts/probe-meteora.mjs
// SOLANA_RPC_URL may carry a key: it is never printed or written.

import { readFileSync, writeFileSync } from "node:fs";

const RPC = process.env.SOLANA_RPC_URL;
if (!RPC) {
  console.error("SOLANA_RPC_URL is not set.");
  process.exit(1);
}

const pools = JSON.parse(readFileSync("src/data/tracked-pools.json", "utf8")).pools.filter((p) => p.dex.startsWith("meteora"));
const out = [];
for (let i = 0; i < pools.length; i += 100) {
  const batch = pools.slice(i, i + 100);
  const res = await fetch(RPC, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ jsonrpc: "2.0", id: 1, method: "getMultipleAccounts", params: [batch.map((p) => p.address), { encoding: "base64" }] }),
    signal: AbortSignal.timeout(60000),
  });
  const j = await res.json();
  if (j.error) throw new Error(`rpc error ${j.error.code}`);
  j.result.value.forEach((v, k) => {
    const p = batch[k];
    out.push({ address: p.address, name: p.name, dex: p.dex, slot: j.result.context.slot, owner: v?.owner ?? null, length: v ? Buffer.from(v.data[0], "base64").length : null, data_base64: v?.data[0] ?? null });
  });
}
const byOwner = {};
for (const r of out) byOwner[`${r.dex} ${r.owner} ${r.length}`] = (byOwner[`${r.dex} ${r.owner} ${r.length}`] ?? 0) + 1;
console.log(byOwner);
writeFileSync(
  "tests/fixtures/onchain/meteora-pools.json",
  JSON.stringify({ _meta: { fetched_at: new Date().toISOString(), method: "getMultipleAccounts (base64)", note: "Raw account data of the tracked Meteora pools. Public on-chain data." }, accounts: out }, null, 1) + "\n",
);
console.log(`saved ${out.length} accounts`);
