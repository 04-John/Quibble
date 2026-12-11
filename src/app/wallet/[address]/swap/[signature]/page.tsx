import { notFound } from "next/navigation";
import { Suspense } from "react";
import { isSolanaAddress } from "@/components/address";
import { AppShell } from "@/components/AppShell";
import { PageTransition } from "@/components/PageTransition";
import { SwapEvidence } from "@/components/SwapEvidence";
import { SwapSkeleton } from "@/components/SwapSkeleton";

const SIGNATURE = /^[1-9A-HJ-NP-Za-km-z]{64,90}$/;

async function Evidence({ params }: { params: Promise<{ address: string; signature: string }> }) {
  const { address, signature } = await params;
  const wallet = decodeURIComponent(address).trim();
  const tx = decodeURIComponent(signature).trim();
  if (!isSolanaAddress(wallet) || !SIGNATURE.test(tx)) notFound();
  return <SwapEvidence key={`${wallet}:${tx}`} wallet={wallet} signature={tx} />;
}

/** `/wallet/[address]/swap/[signature]`: screen 06 Swap evidence (M6). */
export default function SwapPage(props: { params: Promise<{ address: string; signature: string }> }) {
  return (
    <AppShell>
      <PageTransition>
        <Suspense fallback={<SwapSkeleton bare />}>
          <Evidence params={props.params} />
        </Suspense>
      </PageTransition>
    </AppShell>
  );
}
