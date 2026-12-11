import type { Metadata } from "next";
import { headers } from "next/headers";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { isSolanaAddress } from "@/components/address";
import { PageTransition } from "@/components/PageTransition";
import { PublicShell } from "@/components/PublicShell";
import { ReportSkeleton } from "@/components/ReportSkeleton";
import { SharedReport } from "@/components/SharedReport";
import { shortAddress } from "@/components/format";
import { AuditResponse } from "@/types/api";

type Params = { params: Promise<{ address: string }> };
const walletOf = async (params: Params["params"]) => decodeURIComponent((await params).address).trim();

export async function generateMetadata({ params }: Params): Promise<Metadata> {
  const wallet = await walletOf(params);
  if (!isSolanaAddress(wallet)) return {};
  const image = { url: `/r/${wallet}/card`, width: 1200, height: 630 };
  const title = `What ${shortAddress(wallet)}'s swaps really cost`;
  return { title, openGraph: { title, images: [image] }, twitter: { card: "summary_large_image", title, images: [image] } };
}

/** The wallet's latest saved audit from `GET /api/audit/latest`; null when none is saved. */
async function latest(wallet: string): Promise<AuditResponse | null | "error"> {
  const h = await headers();
  const origin = `${h.get("x-forwarded-proto") ?? "http"}://${h.get("host")}`;
  try {
    const res = await fetch(`${origin}/api/audit/latest?address=${encodeURIComponent(wallet)}`, { cache: "no-store" });
    if (res.status === 404) return null;
    const parsed = AuditResponse.safeParse(res.ok ? await res.json() : null);
    return parsed.success ? parsed.data : "error";
  } catch {
    return "error";
  }
}

async function Shared({ params }: Params) {
  const wallet = await walletOf(params);
  if (!isSolanaAddress(wallet)) notFound();
  const audit = await latest(wallet);
  if (audit && audit !== "error") return <SharedReport audit={audit} />;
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
    <PageTransition>
      <Suspense fallback={<ReportSkeleton />}>
        <Shared params={props.params} />
      </Suspense>
    </PageTransition>
  );
}
