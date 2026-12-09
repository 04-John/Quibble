import { notFound } from "next/navigation";
import { Suspense } from "react";
import { AppShell } from "@/components/AppShell";
import { AuditEmpty } from "@/components/AuditEmpty";
import { AuditLimited } from "@/components/AuditLimited";
import { AuditUnavailable } from "@/components/AuditUnavailable";
import { PageTransition } from "@/components/PageTransition";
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
      <PageTransition>
        <Suspense fallback={null}>
          <State params={props.params} />
        </Suspense>
      </PageTransition>
    </AppShell>
  );
}
