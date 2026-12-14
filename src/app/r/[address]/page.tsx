import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { isSolanaAddress } from "@/components/address";
import { PublicShell } from "@/components/PublicShell";
import { ReportSkeleton } from "@/components/ReportSkeleton";
import { SharedReport } from "@/components/SharedReport";
import { shortAddress } from "@/components/format";
import { isOn } from "@/config/features";
import { latestSavedAudit } from "./saved-audit";

type Params = { params: Promise<{ address: string }> };
const walletOf = async (params: Params["params"]) => decodeURIComponent((await params).address).trim();

export async function generateMetadata({ params }: Params): Promise<Metadata> {
  const wallet = await walletOf(params);
  if (!isSolanaAddress(wallet)) return {};
  // With "Get your receipt" on (owner, 14 Dec 2026), shared links preview as the receipt, in its landscape
  // 1200 by 630 form, which X shows whole; the portrait receipt stays the download.
  const image = isOn("receiptCard") ? { url: `/r/${wallet}/receipt-preview.png`, width: 1200, height: 630 } : { url: `/r/${wallet}/card`, width: 1200, height: 630 };
  const title = `What ${shortAddress(wallet)}'s swaps really cost`;
  return { title, openGraph: { title, images: [image] }, twitter: { card: "summary_large_image", title, images: [image] } };
}

async function Shared({ params }: Params) {
  const wallet = await walletOf(params);
  if (!isSolanaAddress(wallet)) notFound();
  const audit = await latestSavedAudit(wallet);
  if (audit && audit !== "error") return <SharedReport audit={audit} receipt={isOn("receiptCard")} />;
  return (
    <PublicShell>
      <main className="wrap narrow stack g6 pt16 pb16 enter">
        <section className="card stack g4 items-start">
          <h1 className="h1">{audit === null ? "No saved report for this wallet yet" : "The saved report could not be read"}</h1>
          <p className="ink2">Run an audit of {shortAddress(wallet)} to see what its swaps really cost.</p>
          <Link className="btn pri" href={`/wallet/${wallet}`}>
            Audit this wallet
          </Link>
        </section>
      </main>
    </PublicShell>
  );
}

/** `/r/[address]`: screen 09, the shared report card, from the wallet's latest saved audit. */
export default function SharedPage(props: Params) {
  return (
    <Suspense fallback={<ReportSkeleton />}>
      <Shared params={props.params} />
    </Suspense>
  );
}
