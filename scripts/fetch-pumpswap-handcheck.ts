// The on-chain data behind a PumpSwap hand-checked swap (SPEC 10.1; owner, 11 Dec 2026), saved raw:
// the pool account, PumpSwap's FeeConfig, the coin's mint account and the swap's transaction.
//   node node_modules/tsx/dist/cli.mjs --env-file=.env.local scripts/fetch-pumpswap-handcheck.ts <pool> <signature> <name>
import { writeFileSync } from "node:fs";
import { join } from "node:path";
import { decodePumpSwapPool, pumpSwapFeeConfigAddress } from "@/data/pumpswap-fee";

const rpc = async (method: string, params: unknown[]) => {
  const res = await fetch(process.env.SOLANA_RPC_URL!, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ jsonrpc: "2.0", id: 1, method, params }) });
  const body = (await res.json()) as { result?: unknown; error?: unknown };
  if (body.error || body.result == null) throw new Error(`${method} failed: ${JSON.stringify(body.error ?? null)}`);
  return body.result as Record<string, unknown>;
};

(async () => {
  const [pool, signature, name] = process.argv.slice(2);
  const accounts = async (addresses: string[]) => ((await rpc("getMultipleAccounts", [addresses, { encoding: "base64" }])) as { value: { owner: string; data: [string, string] }[] }).value;
  const [poolAcc, feeConfig] = await accounts([pool, pumpSwapFeeConfigAddress()]);
  const baseMint = decodePumpSwapPool(Buffer.from(poolAcc.data[0], "base64")).baseMint;
  const [mint] = await accounts([baseMint]);
  const tx = await rpc("getTransaction", [signature, { encoding: "json", maxSupportedTransactionVersion: 1, commitment: "confirmed" }]);
  const doc = {
    _meta: { fetched_at: new Date().toISOString(), note: "Raw Solana RPC responses, unedited: getMultipleAccounts (base64) for the pool, PumpSwap's FeeConfig and the base mint; getTransaction (json) for the swap.", requests: [`getMultipleAccounts [${pool}, ${pumpSwapFeeConfigAddress()}]`, `getMultipleAccounts [${baseMint}]`, `getTransaction ${signature}`] },
    pool: { address: pool, owner: poolAcc.owner, data_base64: poolAcc.data[0] },
    fee_config: { address: pumpSwapFeeConfigAddress(), owner: feeConfig.owner, data_base64: feeConfig.data[0] },
    mint: { address: baseMint, owner: mint.owner, data_base64: mint.data[0] },
    transaction: { signature, result: tx },
  };
  const text = JSON.stringify(doc, null, 1);
  if (/api[-_]?key/i.test(text)) throw new Error("refusing to save: looks like it holds a key");
  writeFileSync(join("tests/fixtures/handcheck/raw", `${name}.json`), text + "\n");
  console.log(`saved tests/fixtures/handcheck/raw/${name}.json`);
})().catch((e) => {
  console.error(e.message);
  process.exit(1);
});
