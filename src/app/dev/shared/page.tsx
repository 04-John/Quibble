import { notFound } from "next/navigation";
import { SharedReport } from "@/components/SharedReport";
import { handcheckAudit } from "../states/fixture";

// Development only: 09 Shared report card against the hand-check audit, until /r/[address] reads
// saved audits. 404 in production.
export default function SharedPreview() {
  if (process.env.NODE_ENV === "production") notFound();
  return <SharedReport audit={handcheckAudit()} />;
}
