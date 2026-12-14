import { readFile } from "node:fs/promises";
import { join } from "node:path";
import { ImageResponse } from "next/og";
import { isSolanaAddress } from "@/components/address";
import { ReceiptImage } from "@/components/Receipt";
import { receiptData } from "@/components/receipt-data";
import { RECEIPT_SIZE } from "@/components/receipt-tokens";
import { isOn } from "@/config/features";
import { latestSavedAudit } from "../saved-audit";

const asset = (path: string) => readFile(join(process.cwd(), "public", path));

/**
 * `GET /r/[address]/receipt.png` ("Get your receipt", owner, 14 Dec 2026; flag `receiptCard`): the 1080 by
 * 1350 swap receipt of the wallet's latest saved audit, read through `GET /api/audit/latest` in-process (which
 * never starts an audit). 404 when the flag is off or no audit is saved.
 */
export async function GET(_request: Request, { params }: { params: Promise<{ address: string }> }) {
  if (!isOn("receiptCard")) return new Response("Not found.", { status: 404 });
  const wallet = decodeURIComponent((await params).address).trim();
  if (!isSolanaAddress(wallet)) return new Response("Not a Solana wallet address.", { status: 400 });
  const audit = await latestSavedAudit(wallet);
  if (audit === null) return new Response("No saved report for this wallet yet.", { status: 404 });
  if (audit === "error") return new Response("The saved report could not be read.", { status: 502 });

  const [medium, bold, logo] = await Promise.all([asset("fonts/IBMPlexMono-Medium.woff"), asset("fonts/IBMPlexMono-Bold.woff"), asset("logo/quibble-logo-light.svg")]);
  return new ImageResponse(<ReceiptImage data={receiptData(audit)} logo={`data:image/svg+xml;base64,${logo.toString("base64")}`} font="IBM Plex Mono" />, {
    ...RECEIPT_SIZE,
    fonts: [
      { name: "IBM Plex Mono", data: medium, weight: 500, style: "normal" },
      { name: "IBM Plex Mono", data: bold, weight: 700, style: "normal" },
    ],
    headers: {
      "cache-control": "public, s-maxage=60, stale-while-revalidate=300",
      "content-disposition": `inline; filename="quibble-receipt-${wallet.slice(0, 4)}-${wallet.slice(-4)}.png"`,
    },
  });
}
