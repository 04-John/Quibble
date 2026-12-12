import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { isSolanaAddress } from "@/components/address";
import { AppShell } from "@/components/AppShell";
import { CheckSkeleton } from "@/components/CheckSkeleton";
import { PageTransition } from "@/components/PageTransition";
import { parseSide, parseSize } from "@/components/pretrade-data";
import { PretradeMissing } from "@/components/PretradeMissing";
import { PretradeResult } from "@/components/PretradeResult";
import { readPretradePage } from "./pretrade-read";

export const metadata: Metadata = { title: "Pre-trade check" };

type Props = { params: Promise<{ mint: string }>; searchParams: Promise<Record<string, string | string[] | undefined>> };

const one = (v: string | string[] | undefined) => (Array.isArray(v) ? v[0] : v);

async function Check({ params, searchParams }: Props) {
  const mint = decodeURIComponent((await params).mint).trim();
  if (!isSolanaAddress(mint)) notFound();
  const q = await searchParams;
  const read = await readPretradePage(mint, parseSize(one(q.size)), parseSide(one(q.side)));
  if (read.kind !== "ok") return <PretradeMissing mint={mint} kind={read.kind} />;
  return <PretradeResult res={read.data} />;
}

/** `/check/[mint]?size=…&side=…`: screen 12 Pre-trade check, result (M10), from `GET /api/pretrade`. */
export default function CheckResultPage(props: Props) {
  return (
    <AppShell>
      <PageTransition>
        <Suspense fallback={<CheckSkeleton bare />}>
          <Check {...props} />
        </Suspense>
      </PageTransition>
    </AppShell>
  );
}
