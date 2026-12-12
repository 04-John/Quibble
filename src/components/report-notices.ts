import type { AuditResponse } from "@/types/api";
import { fmtCount, fmtDayTime } from "./format";

export type ReportNotice = { key: "saved_only" | "saved" | "more_swaps" | "legs_failed"; icon: "info" | "warning"; text: string };

/**
 * The notices the wallet report states, in order: SPEC 11 saved-only mode, the saved time of a saved
 * report (SPEC "Sample wallets": show the saved time), the 100-swap cap (SPEC 11, owner 9 Dec 2026:
 * "the 100 most recent swaps"), and SPEC 8 "Some legs failed". Empty when there is nothing to say.
 */
export function reportNotices(audit: AuditResponse): ReportNotice[] {
  const { legsFailed, savedOnly, moreSwaps, legCap } = audit.notices;
  const out: ReportNotice[] = [];
  if (savedOnly)
    out.push({ key: "saved_only", icon: "info", text: `New audits are paused for today to stay within the data allowance. This is the report saved on ${fmtDayTime(audit.createdAt)}.` });
  else if (audit.fromSaved) out.push({ key: "saved", icon: "info", text: `This is the report saved on ${fmtDayTime(audit.createdAt)}.` });
  if (moreSwaps)
    out.push({ key: "more_swaps", icon: "info", text: `The wallet made more swaps in these 30 days than one report covers, so this report covers the ${fmtCount(legCap)} most recent swaps.` });
  if (legsFailed > 0)
    out.push({ key: "legs_failed", icon: "warning", text: `${fmtCount(legsFailed)} ${legsFailed === 1 ? "swap" : "swaps"} could not be fetched or finished in time, so the report is built from the rest.` });
  return out;
}
