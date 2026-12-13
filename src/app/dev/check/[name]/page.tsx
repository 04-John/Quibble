import { notFound } from "next/navigation";
import { Suspense } from "react";
import { AppShell } from "@/components/AppShell";
import { PretradeMissing } from "@/components/PretradeMissing";
import { PretradeResult } from "@/components/PretradeResult";
import { PretradeResponse } from "@/types/api";
import busySol from "../../../../../tests/fixtures/api/pretrade-busy-sol.json";
import busySol10kSell from "../../../../../tests/fixtures/api/pretrade-busy-sol-10k-sell.json";
import busySol4kBuy from "../../../../../tests/fixtures/api/pretrade-busy-sol-4k-buy.json";
import thinPeaq from "../../../../../tests/fixtures/api/pretrade-thin-peaq.json";
import thinPeaq20kBuy from "../../../../../tests/fixtures/api/pretrade-thin-peaq-20k-buy.json";
import untracked from "../../../../../tests/fixtures/api/pretrade-untracked.json";
import untrackedFee from "../../../../../tests/fixtures/api/pretrade-untracked-fee.json";
import untrackedNofee from "../../../../../tests/fixtures/api/pretrade-untracked-nofee.json";

// Development only: 12 Pre-trade check against lane A's saved responses (tests/fixtures/api/pretrade-<name>.json).
// Imported at build time: no file is read at run time. 404 in production.
type Saved = { _meta: { request: string; status: number }; body: unknown };
const FILES: Record<string, Saved> = {
  "busy-sol": busySol,
  "busy-sol-4k-buy": busySol4kBuy,
  "busy-sol-10k-sell": busySol10kSell,
  "thin-peaq": thinPeaq,
  "thin-peaq-20k-buy": thinPeaq20kBuy,
  untracked,
  "untracked-fee": untrackedFee,
  "untracked-nofee": untrackedNofee,
};

// The production check comes before params are read, and the rest is in Suspense, as /dev/skeletons/[name]
// does: reading params outside Suspense failed the production build (Vercel, from efae818).
export default function CheckResultPreview(props: { params: Promise<{ name: string }> }) {
  if (process.env.NODE_ENV === "production") notFound();
  return (
    <Suspense fallback={null}>
      <Preview params={props.params} />
    </Suspense>
  );
}

async function Preview({ params }: { params: Promise<{ name: string }> }) {
  const { name } = await params;
  const saved = Object.hasOwn(FILES, name) ? FILES[name] : null;
  if (!saved) notFound();
  if (saved._meta.status === 404) {
    const mint = new URL(`http://x${saved._meta.request}`).searchParams.get("mint")!;
    return (
      <AppShell>
        <PretradeMissing mint={mint} read={{ kind: "not_found", message: null }} />
      </AppShell>
    );
  }
  return (
    <AppShell>
      <PretradeResult res={PretradeResponse.parse(saved.body)} />
    </AppShell>
  );
}
