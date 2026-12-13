import { notFound } from "next/navigation";
import { Suspense } from "react";
import { AppShell } from "@/components/AppShell";
import { AuditEmpty } from "@/components/AuditEmpty";
import { AuditLimited } from "@/components/AuditLimited";
import { AuditUnavailable } from "@/components/AuditUnavailable";
import { withWalletGrade } from "@/data/audit-plan";
import { AuditResponse } from "@/types/api";
import samplePoor from "../../../../../tests/fixtures/ui/sample-poor.json";
import { handcheckAudit } from "../fixture";

// Development only: the wallet page's end states, full page, until screen 04 wires them to the audit
// job. Figures come from the engine run over the hand-checked legs. Returns 404 in production.

async function State({ params }: { params: Promise<{ state: string }> }) {
  const { state } = await params;
  const audit = handcheckAudit();
  switch (state) {
    case "empty":
      return <AuditEmpty wallet={audit.wallet} since={audit.window.start} />;
    case "unavailable":
      return <AuditUnavailable wallet={audit.wallet} saved={audit} savedHref="/dev/parts" />;
    case "unavailable-poor": {
      // The "Costlier swaps" sample's saved audit (812AJc…), with its wallet grade as served.
      const saved = withWalletGrade(AuditResponse.parse((samplePoor as { body?: unknown }).body ?? samplePoor));
      return <AuditUnavailable wallet={saved.wallet} saved={saved} savedHref="/dev/parts" />;
    }
    case "unavailable-ours": {
      // Our own request failed (owner, 13 Dec 2026): the owner's wording, with the sample's saved audit.
      const saved = withWalletGrade(AuditResponse.parse((samplePoor as { body?: unknown }).body ?? samplePoor));
      return <AuditUnavailable wallet={saved.wallet} cause={{ kind: "ours" }} saved={saved} savedHref="/dev/parts" />;
    }
    case "unavailable-ours-none":
      return <AuditUnavailable wallet={audit.wallet} cause={{ kind: "ours" }} saved={null} />;
    case "unavailable-none":
      return <AuditUnavailable wallet={audit.wallet} saved={null} />;
    case "limit":
      // A preview wait of one minute; the real one is the route's retryAfter.
      return <AuditLimited retryAfter={60} retryHref="/" />;
    default:
      notFound();
  }
}

export default function StatePage(props: { params: Promise<{ state: string }> }) {
  if (process.env.NODE_ENV === "production") notFound();
  return (
    <AppShell>
      <Suspense fallback={null}>
        <State params={props.params} />
      </Suspense>
    </AppShell>
  );
}
