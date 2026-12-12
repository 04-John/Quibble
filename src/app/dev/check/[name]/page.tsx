import { readFileSync } from "node:fs";
import { join } from "node:path";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { AppShell } from "@/components/AppShell";
import { PretradeMissing } from "@/components/PretradeMissing";
import { PretradeResult } from "@/components/PretradeResult";
import { PretradeResponse } from "@/types/api";

// Development only: 12 Pre-trade check against lane A's saved responses (tests/fixtures/api/pretrade-<name>.json):
// busy-sol, thin-peaq, thin-peaq-20k-buy, busy-sol-10k-sell, untracked. 404 in production.
const NAMES = ["busy-sol", "thin-peaq", "thin-peaq-20k-buy", "busy-sol-10k-sell", "untracked"];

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
  if (!NAMES.includes(name)) notFound();
  const saved = JSON.parse(readFileSync(join(process.cwd(), `tests/fixtures/api/pretrade-${name}.json`), "utf8")) as { _meta: { request: string; status: number }; body: unknown };
  if (saved._meta.status === 404) {
    const mint = new URL(`http://x${saved._meta.request}`).searchParams.get("mint")!;
    return (
      <AppShell>
        <PretradeMissing mint={mint} kind="not_found" />
      </AppShell>
    );
  }
  return (
    <AppShell>
      <PretradeResult res={PretradeResponse.parse(saved.body)} />
    </AppShell>
  );
}
