// Solana RPC client (SPEC 4.4 fee source 3, 5): only the calls the project needs.
// SOLANA_RPC_URL may carry a key, so it is never logged; responses are
// validated with Zod.

import { z } from "zod";

const accountSchema = z
  .object({ owner: z.string(), data: z.tuple([z.string(), z.literal("base64")]) })
  .nullable();
const multipleAccountsSchema = z.object({
  result: z.object({ context: z.object({ slot: z.number() }), value: z.array(accountSchema) }),
});

export interface AccountData {
  address: string;
  owner: string;
  data: Uint8Array;
}

const ATTEMPTS = 3;

async function call<T>(url: string, method: string, params: unknown[], schema: z.ZodType<T>): Promise<T> {
  let last = "";
  for (let attempt = 1; attempt <= ATTEMPTS; attempt++) {
    try {
      const res = await fetch(url, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ jsonrpc: "2.0", id: 1, method, params }),
        signal: AbortSignal.timeout(30_000),
      });
      if (res.status === 429 || res.status >= 500) throw new Error(`HTTP ${res.status}`);
      const body: unknown = await res.json();
      const err = (body as { error?: { code?: number } }).error;
      if (err) throw new Error(`rpc error ${err.code ?? "unknown"}`);
      return schema.parse(body);
    } catch (e) {
      last = e instanceof z.ZodError ? "unexpected response shape" : ((e as Error).message ?? String(e));
      if (attempt < ATTEMPTS) await new Promise((r) => setTimeout(r, 1500 * attempt));
    }
  }
  throw new Error(`${method} failed after ${ATTEMPTS} attempts: ${last}`);
}

/** Read up to 100 accounts per call; missing accounts come back as null. */
export async function getAccounts(addresses: string[], url = process.env.SOLANA_RPC_URL): Promise<(AccountData | null)[]> {
  if (!url) throw new Error("SOLANA_RPC_URL is not set");
  const out: (AccountData | null)[] = [];
  for (let i = 0; i < addresses.length; i += 100) {
    const batch = addresses.slice(i, i + 100);
    const r = await call(url, "getMultipleAccounts", [batch, { encoding: "base64" }], multipleAccountsSchema);
    r.result.value.forEach((v, k) => out.push(v ? { address: batch[k], owner: v.owner, data: Uint8Array.from(Buffer.from(v.data[0], "base64")) } : null));
  }
  return out;
}

const parsedAccountSchema = z.object({
  result: z.object({ context: z.object({ slot: z.number() }), value: z.object({ owner: z.string(), data: z.unknown() }).nullable() }),
});

/**
 * One account read with `jsonParsed` encoding (owner, 13 Dec 2026: token facts): the slot it was read at and the
 * account (null when it does not exist). `data` is the RPC's parsed form, checked by the caller.
 */
export async function getParsedAccount(address: string, url = process.env.SOLANA_RPC_URL): Promise<{ slot: number; value: { owner: string; data: unknown } | null }> {
  if (!url) throw new Error("SOLANA_RPC_URL is not set");
  const r = await call(url, "getAccountInfo", [address, { encoding: "jsonParsed", commitment: "confirmed" }], parsedAccountSchema);
  return { slot: r.result.context.slot, value: r.result.value };
}

const feeTransactionSchema = z.object({
  result: z
    .object({
      blockTime: z.number().int().nullable(),
      meta: z.object({
        fee: z.number().int().min(0),
        preBalances: z.array(z.number().int()),
        postBalances: z.array(z.number().int()),
        loadedAddresses: z.object({ writable: z.array(z.string()), readonly: z.array(z.string()) }).nullable().optional(),
      }),
      transaction: z.object({ signatures: z.array(z.string()).min(1), message: z.object({ accountKeys: z.array(z.string()) }) }),
    })
    .nullable(),
});
export type FeeTransaction = NonNullable<z.infer<typeof feeTransactionSchema>["result"]>;

/**
 * The parts of a transaction its network fee and tips are read from (SPEC 4.10; owner, 13 Dec 2026): fee,
 * balances, account keys (static, then loaded writable, then loaded read-only, the order the balances follow),
 * signatures and block time. Null when the transaction is unknown; throws when the RPC fails.
 */
export async function getFeeTransaction(signature: string, url = process.env.SOLANA_RPC_URL): Promise<FeeTransaction | null> {
  if (!url) throw new Error("SOLANA_RPC_URL is not set");
  const r = await call(url, "getTransaction", [signature, { encoding: "json", maxSupportedTransactionVersion: 1, commitment: "confirmed" }], feeTransactionSchema);
  return r.result;
}

const blockSignaturesSchema = z.object({ result: z.object({ signatures: z.array(z.string()) }).nullable() });

/**
 * SPEC 4.2: the transaction signatures of a block (a Solana slot) in the order they ran,
 * or null when the lookup fails or the slot holds no block. The caller then uses the
 * block's median, capped at medium.
 */
export async function getBlockSignatures(slot: number, url = process.env.SOLANA_RPC_URL): Promise<string[] | null> {
  if (!url) throw new Error("SOLANA_RPC_URL is not set");
  try {
    const r = await call(url, "getBlock", [slot, { encoding: "json", transactionDetails: "signatures", rewards: false, maxSupportedTransactionVersion: 0 }], blockSignaturesSchema);
    return r.result?.signatures ?? null;
  } catch {
    return null;
  }
}

const transactionSchema = z.object({
  result: z
    .object({
      meta: z
        .object({
          logMessages: z.array(z.string()).nullable().optional(),
          innerInstructions: z.array(z.object({ instructions: z.array(z.object({ data: z.string() })) })).nullable().optional(),
        })
        .nullable(),
    })
    .nullable(),
});

/**
 * A transaction's log lines and inner instruction data (base58), for the PumpSwap event that names the
 * fee a swap paid (SPEC 4.4, owner, 11 Dec 2026). Null when the lookup fails or the transaction is unknown.
 */
export async function getTransaction(signature: string, url = process.env.SOLANA_RPC_URL): Promise<{ logMessages: string[]; innerInstructionData: string[] } | null> {
  if (!url) throw new Error("SOLANA_RPC_URL is not set");
  try {
    // Version 1 transactions exist since late 2026; version 0 and legacy ones are read the same way.
    const r = await call(url, "getTransaction", [signature, { encoding: "json", maxSupportedTransactionVersion: 1, commitment: "confirmed" }], transactionSchema);
    const meta = r.result?.meta;
    if (!meta) return null;
    return { logMessages: meta.logMessages ?? [], innerInstructionData: (meta.innerInstructions ?? []).flatMap((g) => g.instructions.map((i) => i.data)) };
  } catch {
    return null;
  }
}
