// Hourly pool refresh (SPEC 7.3, 7.7): pool fee and reserve from the pool record,
// token metadata from the same response. On-chain fee reads come in Phase 3.

import { and, eq, inArray, lt, sql } from "drizzle-orm";
import type { CoinGeckoClient, Pool } from "./coingecko";
import { db, schema, withDbTimeout } from "./db";

/** SPEC 4.4 source 2: a fee tier at the end of the pool name, e.g. "SOL / USDC 0.01%". */
export function feeFromName(name: string | null): string | null {
  const m = name?.match(/(\d+(?:\.\d+)?)%\s*$/);
  return m ? m[1] : null;
}

export interface RefreshResult {
  pool: Pool;
  feeSource: "pool" | "name" | "none";
}

/**
 * Refresh the given pools (all tracked pools older than `maxAgeSeconds` when no list
 * is given). One API call per pool; one database transaction for the whole batch.
 */
export async function refreshPools(a: {
  client: CoinGeckoClient;
  addresses?: string[];
  maxAgeSeconds?: number;
  now: number;
  /** Stop starting new calls after this time (ms since epoch); the rest wait for the next pass. */
  deadline?: number;
}): Promise<RefreshResult[]> {
  const p = schema.pools;
  const addresses =
    a.addresses ??
    (
      await withDbTimeout("pools to refresh", () =>
        db()
          .select({ address: p.address })
          .from(p)
          .where(and(eq(p.tracked, true), lt(p.updatedAt, a.now - (a.maxAgeSeconds ?? 3600)))),
      )
    ).map((r) => r.address);
  if (addresses.length === 0) return [];

  const results: RefreshResult[] = [];
  const tokens = new Map<string, typeof schema.tokens.$inferInsert>();
  for (const address of addresses) {
    if (a.deadline !== undefined && Date.now() >= a.deadline) break;
    try {
      const r = await a.client.pool({ address });
      const fromName = feeFromName(r.pool.name);
      results.push({ pool: r.pool, feeSource: r.pool.feePct ? "pool" : fromName ? "name" : "none" });
      for (const t of r.tokens) tokens.set(t.mint, { mint: t.mint, symbol: t.symbol, name: t.name, image: t.image, decimals: t.decimals });
    } catch {
      // One pool failing never stops the batch; it is retried next hour.
    }
  }

  if (results.length === 0) return [];
  const current = new Map(
    (
      await withDbTimeout("current fee sources", () =>
        db().select({ address: p.address, feeSource: p.feeSource }).from(p).where(inArray(p.address, results.map((r) => r.pool.address))),
      )
    ).map((r) => [r.address, r.feeSource]),
  );
  await withDbTimeout("refresh write", () => db().transaction(async (tx) => {
    for (const { pool, feeSource } of results) {
      const fee = feeSource === "pool" ? pool.feePct!.toFixed() : feeSource === "name" ? feeFromName(pool.name) : null;
      // Keep a fee found another way (on chain, Phase 3) when the record and name have none.
      const keep = feeSource === "none" && current.get(pool.address) !== "unknown";
      await tx
        .update(p)
        .set({
          name: pool.name,
          reserveUsd: pool.reserveUsd?.toFixed() ?? null,
          updatedAt: a.now,
          ...(keep ? {} : { feePct: fee, feeSource: feeSource === "none" ? "unknown" : feeSource }),
        })
        .where(eq(p.address, pool.address));
    }
    if (tokens.size > 0) {
      await tx
        .insert(schema.tokens)
        .values([...tokens.values()])
        .onConflictDoUpdate({
          target: schema.tokens.mint,
          set: { symbol: sql`excluded.symbol`, name: sql`excluded.name`, image: sql`excluded.image`, decimals: sql`excluded.decimals` },
        });
    }
  }));
  return results;
}
