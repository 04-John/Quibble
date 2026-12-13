import Decimal from "decimal.js";
import type { TokenFacts } from "@/types/api";

/** One token fact as read, in plain words (owner, 13 Dec 2026): facts only, never a verdict or a score. */
export type Fact = { key: "mint" | "freeze" | "fee" | "honeypot"; label: string; value: string; text: string | null };

export const TOKEN_FACTS = "Token facts";

/** Basis points as a percent with no trailing zeros: 100 -> "1%", 25 -> "0.25%". */
export const bpsPct = (bps: number) => `${new Decimal(bps).div(100).toString()}%`;

/** The owner's words for a transfer fee (13 Dec 2026), under the likely cost it is left out of. */
export const TRANSFER_FEE_NOTE = (bps: number) => `This token takes a ${bpsPct(bps)} fee on every transfer. It is not included in the likely cost above.`;

const AUTHORITY = {
  mint: { active: "The issuer can mint more of this token.", renounced: "No one can mint more of this token." },
  freeze: { active: "The issuer can freeze token accounts.", renounced: "No one can freeze token accounts." },
} as const;

/**
 * The facts in the strip's order; an unknown authority or fee reads "unknown." with nothing said beyond it. The honeypot
 * row shows only when CoinGecko says yes or no (owner, 13 Dec 2026): unknown leaves it out.
 */
export function tokenFacts(f: TokenFacts): Fact[] {
  const authority = (key: "mint" | "freeze", label: string, v: TokenFacts["mintAuthority"]): Fact =>
    v === "unknown" ? { key, label, value: "unknown", text: null } : { key, label, value: v, text: AUTHORITY[key][v] };
  const fee: Fact =
    f.transferFeeBps === null
      ? { key: "fee", label: "Transfer fee", value: "unknown", text: null }
      : f.transferFeeBps === 0
        ? { key: "fee", label: "Transfer fee", value: "none", text: "Transfers of this token carry no fee." }
        : { key: "fee", label: "Transfer fee", value: bpsPct(f.transferFeeBps), text: TRANSFER_FEE_NOTE(f.transferFeeBps) };
  const honeypot: Fact[] =
    f.honeypot === "yes"
      ? [{ key: "honeypot", label: "Honeypot flag", value: "yes", text: "CoinGecko flags this token as a honeypot." }]
      : f.honeypot === "no"
        ? [{ key: "honeypot", label: "Honeypot flag", value: "no", text: "CoinGecko does not flag this token as a honeypot." }]
        : [];
  return [authority("mint", "Mint authority", f.mintAuthority), authority("freeze", "Freeze authority", f.freezeAuthority), fee, ...honeypot];
}
