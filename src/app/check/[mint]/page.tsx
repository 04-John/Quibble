import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { isSolanaAddress } from "@/components/address";
import { isOn } from "@/config/features";
import { AppShell } from "@/components/AppShell";
import { CheckSkeleton } from "@/components/CheckSkeleton";
import { parseSide, parseSize } from "@/components/pretrade-data";
import { PretradeMissing } from "@/components/PretradeMissing";
import { PretradeResult } from "@/components/PretradeResult";
import { readPretradePage } from "./pretrade-read";
import { knownUntracked } from "./tracked";

export const metadata: Metadata = { title: "Pre-trade check" };

type Props = { params: Promise<{ mint: string }>; searchParams: Promise<Record<string, string | string[] | undefined>> };

const one = (v: string | string[] | undefined) => (Array.isArray(v) ? v[0] : v);

async function Result({ mint, size, side, anyToken }: { mint: string; size: number; side: ReturnType<typeof parseSide>; anyToken: boolean }) {
  const read = await readPretradePage(mint, size, side);
  if (read.kind !== "ok") return <PretradeMissing mint={mint} read={read} anyToken={anyToken} />;
  return <PretradeResult res={read.data} />;
}

async function Check({ params, searchParams }: Props) {
  const mint = decodeURIComponent((await params).mint).trim();
  if (!isSolanaAddress(mint)) notFound();
  const q = await searchParams;
  const size = parseSize(one(q.size));
  const side = parseSide(one(q.side));
  // Flag read on the server (src/config/features.ts). Off: exactly as before, no extra read.
  const anyToken = isOn("anyTokenPretrade");
  if (!anyToken) return <Result mint={mint} size={size} side={side} anyToken={false} />;
  // An untracked token's first check fetches its trades: the skeleton says so, only when the index shows it is untracked.
  const fetching = await knownUntracked(mint);
  return (
    <Suspense fallback={<CheckSkeleton bare fetching={fetching} />}>
      <Result mint={mint} size={size} side={side} anyToken />
    </Suspense>
  );
}

/** `/check/[mint]?size=…&side=…`: screen 12 Pre-trade check, result (M10), from `GET /api/pretrade`. */
export default function CheckResultPage(props: Props) {
  return (
    <AppShell tabs={false}>
      <Suspense fallback={<CheckSkeleton bare />}>
        <Check {...props} />
      </Suspense>
    </AppShell>
  );
}
