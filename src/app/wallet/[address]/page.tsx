import { connection } from "next/server";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { isSolanaAddress } from "@/components/address";
import { AppShell } from "@/components/AppShell";
import { RememberWallet } from "@/components/RememberWallet";
import { ReportSkeleton } from "@/components/ReportSkeleton";
import { WalletAudit } from "@/components/WalletAudit";
import { WalletReport } from "@/components/WalletReport";
import { isSampleWallet } from "@/config/samples";
import { sampleAudit } from "@/data/sample-audit";
import { isOn } from "@/config/features";

async function Wallet({ params }: { params: Promise<{ address: string }> }) {
  const { address } = await params;
  const wallet = decodeURIComponent(address).trim();
  if (!isSolanaAddress(wallet)) notFound();
  // Kept for the menu's "Audit" to return to (owner, 13 Dec 2026).
  const remember = <RememberWallet wallet={wallet} />;
  // A sample wallet's saved report is rendered here, never through the audit flow (owner, 13 Dec 2026).
  if (isSampleWallet(wallet)) {
    await connection();
    const audit = await sampleAudit(wallet);
    if (audit) {
      return (
        <>
          {remember}
          <WalletReport audit={audit} csvExport={isOn("csvExport")} receipt={isOn("receiptCard")} />
        </>
      );
    }
  }
  return (
    <>
      {remember}
      <WalletAudit key={wallet} wallet={wallet} csvExport={isOn("csvExport")} receipt={isOn("receiptCard")} />
    </>
  );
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
      {children}
    </AppShell>
  );
}
