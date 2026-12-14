import { notFound } from "next/navigation";
import { Suspense } from "react";
import { AppShell } from "@/components/AppShell";
import { ReportSkeleton } from "@/components/ReportSkeleton";
import { SharedReport } from "@/components/SharedReport";
import { WalletReport } from "@/components/WalletReport";
import { withWalletGrade } from "@/data/audit-plan";
import { AuditResponse } from "@/types/api";
import sampleAverage from "../../../../../tests/fixtures/ui/sample-average.json";
import sampleGood from "../../../../../tests/fixtures/ui/sample-good.json";
import samplePoor from "../../../../../tests/fixtures/ui/sample-poor.json";

// Development only: "Get your receipt" (owner, 14 Dec 2026) on the wallet report, or with `?view=shared` on the
// shared report, as if the `receiptCard` flag were on, for a sample wallet's saved audit (good, average, poor).
// 404 in production.
const FILES = { good: sampleGood, average: sampleAverage, poor: samplePoor } as const;
type Props = { params: Promise<{ name: string }>; searchParams: Promise<Record<string, string | undefined>> };

async function Preview({ params, searchParams }: Props) {
  const { name } = await params;
  const file = FILES[name as keyof typeof FILES];
  if (!file) notFound();
  const audit = withWalletGrade(AuditResponse.parse((file as { body: unknown }).body));
  if ((await searchParams).view === "shared") return <SharedReport audit={audit} receipt />;
  return (
    <AppShell>
      <WalletReport audit={audit} receipt />
    </AppShell>
  );
}

export default function ReceiptPreview(props: Props) {
  if (process.env.NODE_ENV === "production") notFound();
  return (
    <Suspense fallback={<ReportSkeleton />}>
      <Preview {...props} />
    </Suspense>
  );
}
