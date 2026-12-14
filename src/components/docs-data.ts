import { SAMPLE_WALLETS } from "@/config/samples";
import { AUDIT_WINDOW_SECONDS, LEG_CAP } from "@/data/audit-plan";
import { fmtCount } from "./format";
import { methodData } from "./method-data";
import { sampleHref } from "./home-data";
import { VALIDATION } from "./validation-data";

/**
 * The /docs page (owner, 14 Dec 2026): one static page, its wording copied from the README ("Use quibble from
 * Claude, Cursor or your agent", "Known limits, and why"). No new claims: every figure comes from the same
 * constant or record the README's figure came from, so none is typed here.
 */

export const MCP_URL = "https://quibble-rho.vercel.app/api/mcp";
/** The Claude Code command, exactly as in the README. */
export const MCP_CLAUDE_CODE = `claude mcp add --transport http quibble ${MCP_URL}`;
export const REPO_URL = "https://github.com/04-John/Quibble";

/** The sample wallet the README's screenshots use ("Costlier swaps"), for the example question and the link. */
const sample = SAMPLE_WALLETS.find((s) => s.label === "Costlier swaps") ?? SAMPLE_WALLETS[0];
export const SAMPLE_REPORT_HREF = sampleHref(sample.address);

export type DocsTool = { name: string; args: string; what: string; example: string };

/** The three MCP tools, with the README's arguments and descriptions, and one example question each. */
export const MCP_TOOLS: DocsTool[] = [
  {
    name: "check_trade_cost",
    args: "token (name, symbol or mint), size_usd, side (buy or sell)",
    what: "Each pool's likely cost, the pool with the lowest likely cost, the notes the page shows, and a link to /check/<mint>.",
    example: "What would $500 of WIF cost?",
  },
  {
    name: "get_wallet_report",
    args: "address",
    what: "The saved report: wallet grade, its first sentence, extra cost, coverage and costliest swaps, with links. With no saved report it starts the same audit the site starts and returns its link, ready in a few minutes.",
    example: `What did wallet ${sample.address} pay on its swaps?`,
  },
  {
    name: "get_cost_index",
    args: "none",
    what: "The latest day of the execution-cost index, with a link to /costs.",
    example: "What did a swap cost in the tracked pools on the latest day?",
  },
];

/** "Known limits, and why", from the README, with each figure read from its record. */
export function docsLimits(): { lead: string; why: string }[] {
  const pools = methodData().pools;
  const tracked = fmtCount(pools.total);
  const low = VALIDATION.crossCheck.byFee[0];
  const size = VALIDATION.properties.find((p) => p.key === "cost_rises_with_size")?.note ?? "";
  const m = size.match(/more than ([\d.]+) pp across bands \((\d+) pools\), it rises with size in (\d+)/);
  const poll = pools.rules.pollMinutes;
  return [
    {
      lead: "A prior trade's price stands in for the pool's mid price. It is close to it, not the same.",
      why: `public trade data holds fills, not the mid; a prior fill with its fee removed is the closest price on record, and in low-fee pools it agrees with the 1-second candle within ${VALIDATION.crossCheck.tolerancePct}% in ${low.agree} of ${low.legs} sampled swaps.`,
    },
    {
      lead: "The fitted impact is a straight line of cost against size, which simplifies pools with concentrated liquidity.",
      why: `it is fitted to each pool's own recent trades, the only impact evidence public data gives, with the intercept fixed at the fee${m ? `; where cost moves with size by more than ${m[1]} pp it rises in ${m[3]} of ${m[2]} pools` : ""}.`,
    },
    {
      lead: "A routed swap is judged leg by leg. Whether the route itself was the best one is not judged, except through the best-pool comparison.",
      why: "each leg trades in one pool, with that pool's own reference price, fee and peers.",
    },
    {
      lead: `A report covers the last ${AUDIT_WINDOW_SECONDS / 86_400} days and at most ${LEG_CAP} pool legs.`,
      why: `CoinGecko's wallet trades give ${AUDIT_WINDOW_SECONDS / 86_400} days per request, and ${LEG_CAP} legs keeps an audit within the host's function time limit. Pools whose fee cannot be read or verified, and swaps with too few trades around them, are "Not judged" rather than guessed.`,
    },
    {
      lead: `The index covers the ${tracked} tracked pools only.`,
      why: `it is built from every trade those pools make, collected every ${poll} minutes, which the call allowance and the database size bound. The pre-trade check is not limited to them.`,
    },
  ];
}

/** "What quibble does", from the README's opening paragraph. */
export function docsIntro(): string[] {
  return [
    "Paste a wallet address and quibble measures each swap against the pool's price just before it, and splits the cost into the pool fee, the price impact expected for that size, and whatever is left over.",
    `It publishes a daily execution-cost index for the ${fmtCount(methodData().pools.total)} pools it tracks.`,
    "It estimates what a trade in any Solana token would cost before you make it, found by name or mint.",
  ];
}
