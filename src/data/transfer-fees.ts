// Token-2022 transfer fees (owner, 12 Dec 2026, Phase 5): a pool with a transfer-fee token on either side
// charges more than its pool fee, which the method does not model, so its fee is unverified (SPEC 4.4).
// Mints are read on chain and recorded in `tokens`; jobs without RPC read the recorded values.
import { gt, sql } from "drizzle-orm";
import { db, withDbTimeout } from "./db";
import { transferFeeBps } from "./onchain-fee";
import { getAccounts } from "./rpc";
import * as schema from "./schema";

/** Reads the mints on chain and records each one's transfer fee; returns mint → basis points (null: not a mint). */
export async function readTransferFees(mints: string[], now: number): Promise<Map<string, number | null>> {
  const unique = [...new Set(mints)];
  const out = new Map<string, number | null>();
  if (!unique.length) return out;
  const accounts = await getAccounts(unique);
  accounts.forEach((a, i) => out.set(unique[i], a ? transferFeeBps(a) : null));
  const rows = [...out].filter(([, bps]) => bps !== null).map(([mint, bps]) => ({ mint, transferFeeBps: bps, mintReadAt: now }));
  const t = schema.tokens;
  for (let i = 0; i < rows.length; i += 200)
    await withDbTimeout("record transfer fees", () =>
      db()
        .insert(t)
        .values(rows.slice(i, i + 200))
        .onConflictDoUpdate({ target: t.mint, set: { transferFeeBps: sql`excluded.transfer_fee_bps`, mintReadAt: sql`excluded.mint_read_at` } }),
    );
  return out;
}

/** The mints recorded with a transfer fee, with the fee in basis points. */
export async function transferFeeMints(): Promise<Map<string, number>> {
  const t = schema.tokens;
  const rows = await withDbTimeout("transfer-fee mints", () => db().select({ mint: t.mint, bps: t.transferFeeBps }).from(t).where(gt(t.transferFeeBps, 0)));
  return new Map(rows.map((r) => [r.mint, r.bps ?? 0]));
}
