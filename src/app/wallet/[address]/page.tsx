import { notFound } from "next/navigation";
import { Suspense } from "react";
import { isSolanaAddress } from "@/components/address";
import { AppShell } from "@/components/AppShell";
import { PageTransition } from "@/components/PageTransition";
import { ReportSkeleton } from "@/components/ReportSkeleton";
import { WalletAudit } from "@/components/WalletAudit";

async function Wallet({ params }: { params: Promise<{ address: string }> }) {
  const { address } = await params;
  const wallet = decodeURIComponent(address).trim();
  if (!isSolanaAddress(wallet)) notFound();
  return <WalletAudit key={wallet} wallet={wallet} />;
}

/** `/wallet/[address]`: screens 04, 05, 16, 17 and 18 (M3, M4, M13). */
export default function WalletPage(props: { params: Promise<{ address: string }> }) {
  return (
    <Suspense fallback={<ReportSkeleton />}>
      <WalletShell>
        <Wallet params={props.params} />
      </WalletShell>
    </Suspense>
  );
}

function WalletShell({ children }: { children: React.ReactNode }) {
  return (
    <AppShell>
      <PageTransition>{children}</PageTransition>
    </AppShell>
  );
}
