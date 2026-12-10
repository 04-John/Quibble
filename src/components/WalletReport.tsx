import type { AuditResponse } from "@/types/api";
import { SummaryStats } from "./SummaryStats";
import { WalletHeader } from "./WalletHeader";

/** Screen 05 Wallet report (M4 at phone width). */
export function WalletReport({ audit }: { audit: AuditResponse }) {
  return (
    <main className="wrap stack g6 pt16 pb16 enter">
      <WalletHeader wallet={audit.wallet} />
      <SummaryStats summary={audit.summary} />
    </main>
  );
}
