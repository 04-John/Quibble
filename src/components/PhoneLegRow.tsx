import Link from "next/link";
import type { AuditedLeg } from "@/types/api";
import { notJudgedReason } from "./confidence-reasons";
import { pairOf } from "./costliest";
import { dexName } from "./dex-names";
import { fmtShortTime, fmtSignedPct, fmtUsd, fmtUsdSigned } from "./format";
import { LegGrade } from "./LegGrade";

const isBetter = (pct: number) => pct < 0 && fmtSignedPct(pct) !== "0.00%";

/**
 * One swap as a phone list row (M5, and M3 while the list fills): pair, time, DEX and size, then the
 * signed unexplained cost or the reason it was not judged, then the grade. A link when `href` is given.
 */
export function PhoneLegRow({ leg, href }: { leg: AuditedLeg; href?: string }) {
  const body = (
    <>
      <span className="stack grow min-w-0">
        <span className="h3 truncate">{pairOf(leg)}</span>
        <span className="cap ink2 truncate">
          {fmtShortTime(leg.timestamp)} · {dexName(leg.dex)} · {fmtUsd(leg.sizeUsd)}
        </span>
      </span>
      {leg.unexplainedPct === null || leg.unexplainedUsd === null ? (
        <span className="cap ink2 r max-w-[40%]">{notJudgedReason(leg.confidenceReasons)}</span>
      ) : (
        <span className="stack r">
          <span className={`sm font-bold ${isBetter(leg.unexplainedPct) ? "sig" : ""}`}>{fmtSignedPct(leg.unexplainedPct)}</span>
          <span className={`cap ${isBetter(leg.unexplainedPct) ? "sig" : "ink2"}`}>{fmtUsdSigned(leg.unexplainedUsd)}</span>
        </span>
      )}
      <LegGrade grade={leg.grade} />
    </>
  );
  const cls = `mrow ${leg.confidence === "low" ? "opacity-70" : ""}`;
  return href ? (
    <Link href={href} className={cls}>
      {body}
    </Link>
  ) : (
    <div className={cls}>{body}</div>
  );
}
