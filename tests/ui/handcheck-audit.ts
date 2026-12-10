// A wallet-shaped audit for interface layout checks, made by running the real engine over the
// hand-checked legs (SPEC 10.1, tests/fixtures/handcheck/), as lane A's contract test does. The legs
// come from different wallets, so `wallet` is the label "handcheck", not an address: this is a layout
// fixture for development pages only and never reaches the live site (hard rule 2). Every figure in
// it is the engine's output; tests/ui/handcheck-audit.test.ts checks the saved file against a rebuild.
import { auditLeg, auditWallet, type LegAudit } from "@/engine/audit";
import { toAuditResponse, toAuditedLeg } from "@/data/audit-plan";
import type { AuditResponse } from "@/types/api";
import { impactLegInputs } from "../engine/handcheck-harness";

export const HANDCHECK_AUDIT_FILE = "tests/fixtures/ui/handcheck-audit.json";
const THIRTY_DAYS = 30 * 86_400;

/** "SOL / USDC 0.01%" -> ["SOL", "USDC"]: the symbols as the pool name gives them. */
function symbolsOf(name: string): [string, string] {
  const [base, quote] = name.split(" / ");
  return [base.trim(), quote.trim().split(" ")[0]];
}

export function buildHandcheckAudit(): AuditResponse {
  const inputs = impactLegInputs();
  const legs: LegAudit[] = [];
  const audited = inputs.map(({ input, expected }) => {
    const r = auditLeg(input);
    if (r.kind !== "done") throw new Error(`hand-checked leg ${expected.trade_id} needs data`);
    legs.push(r.leg);
    // A buy takes in the quote token and gives out the base token; a sell the reverse.
    const [baseMint, quoteMint] = input.trade.side === "buy" ? [input.outputMint, input.inputMint] : [input.inputMint, input.outputMint];
    const [baseSymbol, quoteSymbol] = symbolsOf(expected.pool_name);
    return toAuditedLeg(r.leg, { name: expected.pool_name, baseMint, quoteMint }, new Map([[baseMint, baseSymbol], [quoteMint, quoteSymbol]]));
  });
  // The newest leg stands in for the audit's time; the window is the 30 days before it (SPEC 3).
  const end = Math.max(...audited.map((l) => l.timestamp));
  return toAuditResponse({
    wallet: "handcheck",
    window: { from: end - THIRTY_DAYS, to: end },
    createdAt: end,
    audit: auditWallet({ legs }),
    legs: audited,
    legsFailed: 0,
    moreSwaps: false,
  });
}
