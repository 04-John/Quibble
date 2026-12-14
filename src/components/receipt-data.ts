import Decimal from "decimal.js";
import QRCode from "qrcode";
import type { AuditResponse } from "@/types/api";
import { siteUrl } from "@/app/site-url";
import { PRODUCT_NAME } from "@/lib/brand";
import { costliestSwaps } from "./costliest";
import { netText } from "./findings";
import { fmtCount, fmtDay, fmtUsd, fmtUsdSigned, shortAddress } from "./format";
import { feeIsLowerBound, judgedShare } from "./report-data";

/**
 * "Get your receipt" (owner, 14 Dec 2026; flag `receiptCard`): everything the printed receipt shows, as
 * text, from the saved report alone. Nothing here is a new figure: each value is a field of the saved audit
 * or a count the report already shows, formatted the way the report formats it.
 */
export type ReceiptLine = { label: string; value: string };
export type ReceiptSwap = { pair: string; side: string; size: string; extra: string };
export type ReceiptData = {
  wallet: string;
  header: ReceiptLine[];
  costs: ReceiptLine[];
  /** The total line, highlighted: "Extra you paid", or "Less than expected" when the total is below zero. */
  total: ReceiptLine & { below: boolean };
  /** "Over the 50 swaps fully measured.", or null when nothing was fully measured. */
  costsNote: string | null;
  swaps: ReceiptSwap[];
  /**
   * Under the costliest swaps, when they come to more than the total: the report's own sentence, "Swaps that cost
   * less than expected brought the total down to $X." (below zero, its own wording); otherwise null.
   */
  offset: string | null;
  /** Shown when no swap cost $0.01 or more extra, as the shared report says it. */
  noSwaps: string;
  coverage: ReceiptLine[];
  coverageOf: string;
  grade: string | null;
  qr: { target: string; size: number; path: string };
  site: string;
};

export const RECEIPT_TAGLINE = "Every swap comes with a receipt you never get.";
export const RECEIPT_TITLE = "SWAP RECEIPT";
export const RECEIPT_ATTRIBUTION = "On-chain data provided by GeckoTerminal · Powered by CoinGecko API";
/** The link preview's headline (owner, 14 Dec 2026). */
export const RECEIPT_PREVIEW_TITLE = "My Solana swap receipt";
export const RECEIPT_X_TEXT = `${RECEIPT_PREVIEW_TITLE} from ${PRODUCT_NAME}`;
export const RECEIPT_NO_SWAPS = "No swaps cost more than expected";
/** The quiet zone a QR reader needs, in modules. */
const QR_MARGIN = 4;

/** The shared report's address, which the receipt's QR code opens. */
export function receiptShareUrl(wallet: string): string {
  return `${siteUrl()}/r/${wallet}`;
}

/** The X post: the owner's sentence and the shared report's link. */
export function receiptXIntent(wallet: string): string {
  const q = new URLSearchParams({ text: RECEIPT_X_TEXT, url: receiptShareUrl(wallet) });
  return `https://x.com/intent/tweet?${q.toString()}`;
}

/** The QR code's dark modules as one SVG path, inside a quiet zone, for `target`. */
export function qrPath(target: string): { size: number; path: string } {
  const { modules } = QRCode.create(target, { errorCorrectionLevel: "M" });
  const n = modules.size;
  let path = "";
  for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) if (modules.get(y, x)) path += `M${x + QR_MARGIN} ${y + QR_MARGIN}h1v1h-1z`;
  return { size: n + 2 * QR_MARGIN, path };
}

/**
 * A dollar amount on the receipt (owner, 14 Dec 2026): as the report formats it, except that an amount above zero
 * which would round to $0.00 reads "under $0.01". Exactly zero stays $0.00.
 */
export function receiptUsd(v: number): string {
  const shown = fmtUsd(v);
  return v > 0 && shown === "$0.00" ? "under $0.01" : shown;
}

export function receiptData(audit: AuditResponse): ReceiptData {
  const s = audit.summary;
  const j = judgedShare(s);
  const usd = (v: number | null) => (v === null ? "Not judged" : receiptUsd(v));
  const listed = costliestSwaps(audit);
  const listedUsd = listed.reduce((n, c) => n.plus(c.swap.unexplainedUsd), new Decimal(0));
  const offset =
    s.totalUnexplainedUsd !== null && listed.length > 0 && listedUsd.gt(s.totalUnexplainedUsd)
      ? `Swaps that cost less than expected ${netText(new Decimal(s.totalUnexplainedUsd))}.`
      : null;
  const total = s.totalUnexplainedUsd;
  const below = total !== null && total <= -0.005;
  const target = receiptShareUrl(audit.wallet);
  return {
    wallet: audit.wallet,
    header: [
      { label: "Wallet", value: shortAddress(audit.wallet) },
      { label: "Period", value: `${fmtDay(audit.window.start)} – ${fmtDay(audit.window.end)}` },
      { label: audit.notices.moreSwaps ? "Most recent swaps" : "Swaps", value: fmtCount(s.totalLegs) },
      { label: "Fully measured", value: fmtCount(s.judgedLegs) },
    ],
    costs: [
      { label: `Pool fees${feeIsLowerBound(audit.legs) ? ", at least" : ""}`, value: usd(s.totalFeeUsd) },
      { label: "Price impact", value: usd(s.totalImpactUsd) },
    ],
    total: below
      ? { label: "Less than expected", value: fmtUsd(-(total as number)), below }
      : { label: "Extra you paid", value: total === null ? "Not judged" : total > 0 ? receiptUsd(total) : fmtUsdSigned(total), below },
    costsNote: s.judgedLegs > 0 ? `Over the ${fmtCount(s.judgedLegs)} ${s.judgedLegs === 1 ? "swap" : "swaps"} fully measured.` : null,
    swaps: listed.map(({ swap, pair }) => {
      const first = audit.legs.filter((l) => l.txHash === swap.txHash).sort((a, b) => a.order - b.order)[0];
      return {
        pair,
        side: first ? (first.side === "buy" ? "Buy" : "Sell") : "",
        size: swap.inputUsd === null ? "size not recorded" : receiptUsd(swap.inputUsd),
        extra: receiptUsd(swap.unexplainedUsd),
      };
    }),
    offset,
    noSwaps: RECEIPT_NO_SWAPS,
    coverage: [
      { label: "Fully measured", value: fmtCount(j.full) },
      ...(j.peers === null ? [] : [{ label: "Judged against peers", value: fmtCount(j.peers) }]),
      { label: "Not judged", value: fmtCount(j.of - j.total) },
    ],
    coverageOf: `Coverage, ${fmtCount(j.of)} ${j.of === 1 ? "swap" : "swaps"}`,
    grade: s.walletGrade,
    qr: { target, ...qrPath(target) },
    site: siteUrl().replace(/^https?:\/\//, ""),
  };
}
