import { notFound } from "next/navigation";
import { AppShell } from "@/components/AppShell";
import { WalletHeader } from "@/components/WalletHeader";
import { handcheckAudit } from "../states/fixture";
import { ShareDemo } from "./ShareDemo";

// Development only: 08 Share dialog (M7 at phone width) against the hand-check audit. 404 in production.
export default function SharePreview() {
  if (process.env.NODE_ENV === "production") notFound();
  const audit = handcheckAudit();
  return (
    <AppShell>
      <main className="stack g6">
        <WalletHeader wallet={audit.wallet} />
        <ShareDemo audit={audit} />
      </main>
    </AppShell>
  );
}
