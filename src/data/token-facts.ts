// Token facts for the pre-trade check (owner, 13 Dec 2026; SPEC 4.9 "Token facts"): for the checked token, its mint
// and freeze authorities and Token-2022 transfer fee from one `getAccountInfo` (jsonParsed), and CoinGecko's
// honeypot flag from its token info. Facts only, never a verdict or a score: anything missing or unreadable is
// "unknown" (transfer fee null). One read per token, cached 15 minutes.
import { z } from "zod";
import type { CoinGeckoClient } from "./coingecko";
import { takeCallCounts } from "./coingecko";
import { recordCalls } from "./db";
import { getParsedAccount } from "./rpc";
import type { TokenFacts } from "@/types/api";

export const FACTS_CACHE_SECONDS = 900;
/** Mainnet's epoch schedule: 432,000 slots an epoch, no warm-up. Gives the epoch a transfer fee is read at. */
export const SLOTS_PER_EPOCH = 432_000;

const zFee = z.object({ epoch: z.number().int(), transferFeeBasisPoints: z.number().int().min(0).max(10_000) });
const zMint = z.object({
  program: z.enum(["spl-token", "spl-token-2022"]),
  parsed: z.object({
    type: z.literal("mint"),
    info: z.object({
      mintAuthority: z.string().nullable(),
      freezeAuthority: z.string().nullable(),
      extensions: z.array(z.object({ extension: z.string(), state: z.unknown() })).optional(),
    }),
  }),
});

type MintFacts = Pick<TokenFacts, "mintAuthority" | "freezeAuthority" | "transferFeeBps">;
const UNKNOWN: MintFacts = { mintAuthority: "unknown", freezeAuthority: "unknown", transferFeeBps: null };

/**
 * The mint's facts from a `getAccountInfo` (jsonParsed) result. An authority set to an address is "active", one set
 * to null "renounced". The transfer fee is the one in effect at the read's epoch (Token-2022 holds an older and a
 * newer fee; the newer applies from its epoch on); 0 for a mint with no transfer fee. Anything else is unknown.
 */
export function mintFacts(read: { slot: number; value: { owner: string; data: unknown } | null } | null): MintFacts {
  if (!read?.value) return UNKNOWN;
  const m = zMint.safeParse(read.value.data);
  if (!m.success) return UNKNOWN;
  const { info } = m.data.parsed;
  const authority = (a: string | null) => (a === null ? "renounced" : "active");
  let transferFeeBps: number | null = 0;
  const cfg = m.data.program === "spl-token-2022" ? info.extensions?.find((e) => e.extension === "transferFeeConfig") : undefined;
  if (cfg) {
    const fees = z.object({ olderTransferFee: zFee, newerTransferFee: zFee }).safeParse(cfg.state);
    if (!fees.success) transferFeeBps = null;
    else {
      const epoch = Math.floor(read.slot / SLOTS_PER_EPOCH);
      const { olderTransferFee: older, newerTransferFee: newer } = fees.data;
      transferFeeBps = epoch >= newer.epoch ? newer.transferFeeBasisPoints : older.transferFeeBasisPoints;
    }
  }
  return { mintAuthority: authority(info.mintAuthority), freezeAuthority: authority(info.freezeAuthority), transferFeeBps };
}

/** CoinGecko's `is_honeypot` as given: "yes" or "no" (or true/false); anything else, or missing, is "unknown". */
export function honeypotFact(raw: unknown): TokenFacts["honeypot"] {
  if (raw === "yes" || raw === true) return "yes";
  if (raw === "no" || raw === false) return "no";
  return "unknown";
}

const cache = new Map<string, TokenFacts>();

/** Reads a token's facts (one RPC call, one CoinGecko call), or serves them from the 15-minute cache. Never throws. */
export async function tokenFacts(a: { client: CoinGeckoClient; mint: string; now: number; readAccount?: typeof getParsedAccount }): Promise<TokenFacts> {
  const hit = cache.get(a.mint);
  if (hit && a.now - hit.readAt < FACTS_CACHE_SECONDS) return hit;
  const [account, info] = await Promise.all([
    (a.readAccount ?? getParsedAccount)(a.mint).catch(() => null),
    a.client.tokenInfo({ mint: a.mint }).catch(() => null),
  ]);
  await recordCalls("pretrade", takeCallCounts()).catch(() => undefined);
  const facts: TokenFacts = { ...mintFacts(account), honeypot: honeypotFact(info?.isHoneypot), readAt: a.now };
  // A failed read is not kept, so the next check tries again.
  if (account && info) cache.set(a.mint, facts);
  for (const [k, v] of cache) if (a.now - v.readAt >= FACTS_CACHE_SECONDS) cache.delete(k);
  return facts;
}

/** Tests only. */
export function clearTokenFactsCache() {
  cache.clear();
}
