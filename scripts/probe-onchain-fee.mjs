// Phase 1 probe: read pool fees from on-chain accounts (SPEC 4.4, fee source 3).
// Orca Whirlpool: fee_rate (u16, millionths) in the pool account.
// Raydium CLMM: trade_fee_rate (u32, millionths) in the pool's AmmConfig account.
// Saves raw account data (public) and the decoded fee to tests/fixtures/onchain/.
//
// Run: node --env-file=.env.local scripts/probe-onchain-fee.mjs <fixture-name> <pool> [<pool> ...]
// SOLANA_RPC_URL may carry a key: it is never printed or written.

import { mkdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";

const RPC = process.env.SOLANA_RPC_URL;
if (!RPC) {
  console.error("SOLANA_RPC_URL is not set.");
  process.exit(1);
}
const WHIRLPOOL_PROGRAM = "whirLbMiicVdio4qvUfM5KAg6Ct8VwpYzGff3uctyCc";
const RAYDIUM_CLMM_PROGRAM = "CAMMCzo5YL8w4VFF8KVHrK22GGUsp5VTaW7grrKgrWqK";
const RAYDIUM_AMM_V4_PROGRAM = "675kPX9MHTjS2zt1qfr1NYHuzeLXfQM9H24wFSUt1Mp8";
const B58 = "123456789ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz";

function base58(bytes) {
  let n = 0n;
  for (const b of bytes) n = n * 256n + BigInt(b);
  let s = "";
  while (n > 0n) {
    s = B58[Number(n % 58n)] + s;
    n /= 58n;
  }
  for (const b of bytes) {
    if (b !== 0) break;
    s = "1" + s;
  }
  return s;
}

async function getAccount(address) {
  for (let attempt = 1; ; attempt++) {
    try {
      const res = await fetch(RPC, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ jsonrpc: "2.0", id: 1, method: "getAccountInfo", params: [address, { encoding: "base64" }] }),
        signal: AbortSignal.timeout(30000),
      });
      const j = await res.json();
      if (j.error) throw new Error(`rpc error ${j.error.code}`);
      if (!j.result?.value) throw new Error(`account not found: ${address}`);
      return { owner: j.result.value.owner, data: Buffer.from(j.result.value.data[0], "base64"), slot: j.result.context.slot };
    } catch (err) {
      if (attempt >= 4) throw err;
      await new Promise((r) => setTimeout(r, 2000 * attempt));
    }
  }
}

const [name, ...pools] = process.argv.slice(2);
const rows = [];
for (const pool of pools) {
  const acc = await getAccount(pool);
  const row = { pool, owner: acc.owner, slot: acc.slot, data_base64: acc.data.toString("base64") };
  if (acc.owner === WHIRLPOOL_PROGRAM) {
    // disc 8 | whirlpools_config 32 | bump 1 | tick_spacing u16 @41 | fee_tier_index_seed 2 | fee_rate u16 @45
    row.program = "orca-whirlpool";
    row.tick_spacing = acc.data.readUInt16LE(41);
    row.fee_rate_millionths = acc.data.readUInt16LE(45);
  } else if (acc.owner === RAYDIUM_CLMM_PROGRAM) {
    // PoolState: disc 8 | bump 1 | amm_config Pubkey @9
    const cfgAddr = base58(acc.data.subarray(9, 41));
    const cfg = await getAccount(cfgAddr);
    // AmmConfig: disc 8 | bump 1 | index u16 | owner 32 | protocol_fee_rate u32 @43 | trade_fee_rate u32 @47 | tick_spacing u16 @51
    row.program = "raydium-clmm";
    row.amm_config = cfgAddr;
    row.amm_config_data_base64 = cfg.data.toString("base64");
    row.tick_spacing = cfg.data.readUInt16LE(51);
    row.fee_rate_millionths = cfg.data.readUInt32LE(47);
  } else if (acc.owner === RAYDIUM_AMM_V4_PROGRAM) {
    // Not a fee source (SPEC 4.4 reads Orca and Raydium CLMM only): evidence for whether the
    // AMM v4 fee is fixed, which decides if a per-DEX default is allowed.
    // AmmInfo: 16 u64 fields (128 bytes), then Fees: min_separate num/den, trade_fee num/den @144/152,
    // pnl num/den, swap_fee num/den @176/184.
    row.program = "raydium-amm-v4";
    row.trade_fee = `${acc.data.readBigUInt64LE(144)}/${acc.data.readBigUInt64LE(152)}`;
    row.swap_fee = `${acc.data.readBigUInt64LE(176)}/${acc.data.readBigUInt64LE(184)}`;
    row.fee_rate_millionths = Number((acc.data.readBigUInt64LE(176) * 1000000n) / acc.data.readBigUInt64LE(184));
  } else {
    row.program = "unsupported";
  }
  if (row.fee_rate_millionths !== undefined) row.fee_pct = row.fee_rate_millionths / 10000;
  rows.push(row);
  console.log(`${pool} ${row.program} tick_spacing=${row.tick_spacing ?? "-"} fee=${row.fee_pct ?? "-"}%`);
}

const out = join(process.cwd(), "tests", "fixtures", "onchain");
mkdirSync(out, { recursive: true });
const json = JSON.stringify({ _meta: { fetched_at: new Date().toISOString(), method: "getAccountInfo (base64)", note: "Raw public account data and the decoded fee." }, pools: rows }, null, 2);
if (json.includes(RPC)) throw new Error("refusing to write: output contains the RPC URL");
writeFileSync(join(out, `${name}.json`), json + "\n");
console.log(`saved tests/fixtures/onchain/${name}.json`);
