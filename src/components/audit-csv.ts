import type { AuditedLeg, AuditResponse } from "@/types/api";
import { notJudgedReason } from "./confidence-reasons";
import { pairOf } from "./costliest";
import { dexName } from "./dex-names";
import { fmtDayTime, fmtPct, fmtRank, fmtSignedPct, fmtUsd, fmtUsdSigned } from "./format";
import { filterLegs, peerOnly } from "./report-data";
import { PEER_BAND_TEXT } from "./swap-evidence";

/**
 * CSV export of a saved audit (extra 3, behind `csvExport`; owner, 12 Dec 2026): built in the browser from
 * the audit response, one row per leg in the report's order, with the report's own labels and wording,
 * "Not judged" and its reason included, and the CoinGecko attribution under the table (SPEC 8).
 */

export const CSV_COLUMNS = [
  "Time (UTC)",
  "Pair",
  "Side",
  "DEX",
  "Size",
  "Total cost",
  "Unexplained",
  "Unexplained, USD",
  "Not judged because",
  "Verdict",
  "Peer rank",
  "Confidence",
  "Pool fee",
  "Expected impact",
  "Pool",
  "Transaction",
] as const;

/** The attribution lines (SPEC 8, "CoinGecko attribution"), with their links. */
export const CSV_ATTRIBUTION = [
  "On-chain data provided by GeckoTerminal (https://www.geckoterminal.com)",
  "Powered by CoinGecko API (https://www.coingecko.com/en/api/)",
] as const;

const CONFIDENCE = { high: "High", medium: "Medium", low: "Low" } as const;

/** The verdict cell, as the swap list shows it: the grade, the peer verdict with its gap, or "Not judged". */
function verdict(leg: AuditedLeg): string {
  if (leg.grade) return leg.grade;
  if (peerOnly(leg) && leg.peerVerdict) return `${PEER_BAND_TEXT[leg.peerVerdict.band]}, ${fmtSignedPct(leg.peerVerdict.gapPct)} vs peers' median`;
  return "Not judged";
}

/** One leg's cells, in `CSV_COLUMNS` order. A figure that was not measured says why, never blank. */
export function legCells(leg: AuditedLeg): string[] {
  const judged = leg.unexplainedPct !== null && leg.unexplainedUsd !== null;
  return [
    fmtDayTime(leg.timestamp),
    pairOf(leg),
    leg.side === "buy" ? "Buy" : "Sell",
    dexName(leg.dex),
    fmtUsd(leg.sizeUsd),
    leg.totalCostPct === null ? "No price" : fmtPct(leg.totalCostPct),
    judged ? fmtSignedPct(leg.unexplainedPct!) : "Not judged",
    judged ? fmtUsdSigned(leg.unexplainedUsd!) : "Not judged",
    judged ? "" : notJudgedReason(leg.confidenceReasons),
    verdict(leg),
    leg.peers.rank === null ? "None" : fmtRank(leg.peers.rank),
    CONFIDENCE[leg.confidence],
    leg.feePct === null ? "Unknown" : `${leg.feeIsLowerBound ? "At least " : ""}${fmtPct(leg.feePct)}`,
    leg.expectedImpactPct === null ? "Unknown" : fmtPct(leg.expectedImpactPct),
    leg.poolName ?? leg.poolAddress,
    leg.txHash,
  ];
}

/**
 * One cell, quoted when it holds a comma, quote or line break. A cell that a spreadsheet would read as a
 * formula (starting with =, +, @, tab or carriage return) gets a leading apostrophe, except a plain signed
 * figure such as "+0.01%". Negative figures use a true minus sign, so "−" never starts a formula.
 */
export function csvCell(text: string): string {
  const formula = /^[=+@\t\r]/.test(text) && !/^\+\$?[\d.,]+%?$/.test(text);
  const safe = formula ? `'${text}` : text;
  return /[",\r\n]/.test(safe) ? `"${safe.replace(/"/g, '""')}"` : safe;
}

/** The whole file: the header, one row per leg, then the wallet, the audit's time and the attribution. */
export function auditCsv(audit: AuditResponse): string {
  const rows = [
    [...CSV_COLUMNS],
    ...filterLegs(audit.legs, "all").map(legCells),
    [],
    [`Wallet ${audit.wallet}, audited ${fmtDayTime(audit.createdAt)}. Estimates from public onchain trades. Not financial advice.`],
    ...CSV_ATTRIBUTION.map((a) => [a]),
  ];
  return rows.map((r) => r.map(csvCell).join(",")).join("\r\n") + "\r\n";
}

/** The file's name, as drawn: "audit-7xKp9fQz.csv" (the address's first and last four characters). */
export const csvFileName = (wallet: string) => `audit-${wallet.slice(0, 4)}${wallet.slice(-4)}.csv`;
