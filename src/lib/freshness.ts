// Collector freshness for /api/health (owner, 6 Dec 2026): the age of the
// newest stored trade in each liquidity tier, and a warning when any tracked
// pool's stored trades are more than two hours old.

/** A pool counts as not collected when its stored trades end more than this long ago. */
export const POOL_STALE_SECONDS = 2 * 3600;

export interface TierNewest {
  tier: number | null;
  /** UNIX seconds of the newest stored trade in the tier; null when the tier has none. */
  newestTrade: number | null;
}

export interface PoolPosition {
  address: string;
  name: string | null;
  tier: number | null;
  /** Every trade up to this time is stored (collector_state.last_timestamp); null before the first window. */
  collectedTo: number | null;
}

export interface Freshness {
  tiers: { tier: number | null; newestTrade: number | null; ageSeconds: number | null }[];
  stalePools: { address: string; name: string | null; tier: number | null; collectedTo: number | null; ageSeconds: number | null }[];
  warning: string | null;
}

/** Summarise freshness at `now` (UNIX seconds). Pure: the caller reads the database. */
export function freshness(a: { now: number; tiers: TierNewest[]; pools: PoolPosition[] }): Freshness {
  const age = (t: number | null) => (t === null ? null : Math.max(0, a.now - t));
  const key = (v: number | null) => v ?? Number.MAX_SAFE_INTEGER; // nulls (never collected, no trades) sort as oldest
  const tiers = [...a.tiers]
    .sort((x, y) => key(x.tier) - key(y.tier))
    .map((t) => ({ tier: t.tier, newestTrade: t.newestTrade, ageSeconds: age(t.newestTrade) }));
  const stalePools = a.pools
    .filter((p) => p.collectedTo === null || a.now - p.collectedTo > POOL_STALE_SECONDS)
    .map((p) => ({ ...p, ageSeconds: age(p.collectedTo) }))
    .sort((x, y) => key(y.ageSeconds) - key(x.ageSeconds));
  const n = stalePools.length;
  const warning = n === 0 ? null : `${n} tracked ${n === 1 ? "pool has" : "pools have"} not been collected for over 2 hours.`;
  return { tiers, stalePools, warning };
}
