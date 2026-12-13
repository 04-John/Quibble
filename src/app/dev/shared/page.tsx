import { notFound } from "next/navigation";
import { SharedReport } from "@/components/SharedReport";
import { withWalletGrade } from "@/data/audit-plan";
import { AuditResponse } from "@/types/api";
import samplePoor from "../../../../tests/fixtures/ui/sample-poor.json";

// Development only: 09 Shared report card against the "Costlier swaps" sample's saved audit (812AJc…),
// graded as the API serves it. 404 in production.
export default function SharedPreview() {
  if (process.env.NODE_ENV === "production") notFound();
  return <SharedReport audit={withWalletGrade(AuditResponse.parse((samplePoor as { body?: unknown }).body ?? samplePoor))} />;
}
