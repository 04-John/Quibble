// Raw Solana RPC responses saved as fixtures (owner, 13 Dec 2026: token facts). The RPC URL may carry a key: it is
// read from the environment, never logged, and every file is checked not to contain it before it is written.
//   node scripts/probe-rpc.mjs mint-parsed <mint> <fixture-name>
//   node scripts/probe-rpc.mjs tx <signature> <fixture-name>     (getTransaction, json, for network fees and tips)
import { mkdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";

const URL_ = process.env.SOLANA_RPC_URL;
if (!URL_) throw new Error("SOLANA_RPC_URL is not set");
const OUT = join(process.cwd(), "tests", "fixtures", "onchain");
mkdirSync(OUT, { recursive: true });
const [step, arg, name] = process.argv.slice(2);
if (step !== "mint-parsed" && step !== "tx") throw new Error(`unknown step ${step}`);
const method = step === "tx" ? "getTransaction" : "getAccountInfo";
const params = step === "tx" ? [arg, { encoding: "json", maxSupportedTransactionVersion: 1, commitment: "confirmed" }] : [arg, { encoding: "jsonParsed", commitment: "confirmed" }];
const res = await fetch(URL_, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ jsonrpc: "2.0", id: 1, method, params }), signal: AbortSignal.timeout(30000) });
const body = await res.json();
const doc = { _meta: { request: { method, params }, status: res.status, fetched_at: new Date().toISOString(), note: "Raw Solana RPC response saved by scripts/probe-rpc.mjs. Real data, unedited." }, response: body };
const json = JSON.stringify(doc, null, 2);
const u = new URL(URL_);
for (const secret of [URL_, u.search.slice(1), u.pathname.slice(1)]) if (secret && secret.length >= 6 && json.includes(secret)) throw new Error("Refusing to write: the file contains the RPC URL or its key.");
writeFileSync(join(OUT, `${name}.json`), json + "\n");
console.log(`${res.status} ${method} saved tests/fixtures/onchain/${name}.json`);
