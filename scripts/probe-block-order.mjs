// Phase 1 probe (SPEC 4.2, owner's decision of 4 Dec): order of transactions inside a block.
// One getBlock call per block, signatures only (no transaction bodies, no rewards).
// Saves the ordered signature list to tests/fixtures/onchain/<name>.json with call count and time.
//
// Run: node --env-file=.env.local scripts/probe-block-order.mjs <name> <slot> [<slot> ...]
// SOLANA_RPC_URL may carry a key: it is never printed or written.

import { mkdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";

const RPC = process.env.SOLANA_RPC_URL;
if (!RPC) {
  console.error("SOLANA_RPC_URL is not set.");
  process.exit(1);
}

async function getBlockSignatures(slot) {
  const started = performance.now();
  let calls = 0;
  for (let attempt = 1; ; attempt++) {
    calls++;
    try {
      const res = await fetch(RPC, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          jsonrpc: "2.0",
          id: 1,
          method: "getBlock",
          params: [slot, { transactionDetails: "signatures", rewards: false, maxSupportedTransactionVersion: 0, commitment: "finalized" }],
        }),
        signal: AbortSignal.timeout(30000),
      });
      const text = await res.text();
      const j = JSON.parse(text);
      if (j.error) throw new Error(`rpc error ${j.error.code}: ${j.error.message}`);
      return { slot, calls, ms: Math.round(performance.now() - started), bytes: text.length, blockTime: j.result.blockTime, signatures: j.result.signatures };
    } catch (err) {
      if (attempt >= 3) return { slot, calls, ms: Math.round(performance.now() - started), error: String(err.message) };
      await new Promise((r) => setTimeout(r, 1000 * attempt));
    }
  }
}

const [name, ...slots] = process.argv.slice(2);
const blocks = [];
for (const s of slots) {
  const b = await getBlockSignatures(Number(s));
  blocks.push(b);
  console.log(`slot ${s}: ${b.error ?? `${b.signatures.length} signatures`}, ${b.calls} call(s), ${b.ms} ms, ${b.bytes ?? 0} bytes`);
}
const out = join(process.cwd(), "tests", "fixtures", "onchain");
mkdirSync(out, { recursive: true });
const json = JSON.stringify({ _meta: { fetched_at: new Date().toISOString(), method: "getBlock (transactionDetails: signatures, rewards: false)", note: "Ordered transaction signatures of each block; position = order of execution." }, blocks }, null, 1);
if (json.includes(RPC)) throw new Error("refusing to write: output contains the RPC URL");
writeFileSync(join(out, `${name}.json`), json + "\n");
console.log(`saved tests/fixtures/onchain/${name}.json`);
