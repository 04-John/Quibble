import type { AuditedLeg } from "@/types/api";
import { Chip } from "./Chip";
import { fmtSignedPct } from "./format";
import { Grade } from "./Grade";
import { peerOnly } from "./report-data";
import { PEER_BAND_TEXT } from "./swap-evidence";

const BAND_TONE = { cheaper: "green", in_line: "soft", costlier: "wash" } as const;

/**
 * A leg's verdict in the swap list (05, M5): its grade when fully judged; when judged against peers only
 * (SPEC 4.5; owner, 11 Dec 2026), the peer verdict as a pill with its gap to the peers' median instead of
 * a grade; otherwise "Not judged". Never blank.
 */
export function LegVerdict({ leg }: { leg: AuditedLeg }) {
  if (leg.grade) return <Grade grade={leg.grade} />;
  if (peerOnly(leg) && leg.peerVerdict) {
    const v = leg.peerVerdict;
    return (
      <span className="stack r gap-0.5 items-end">
        <Chip tone={BAND_TONE[v.band]} className="whitespace-nowrap">
          {PEER_BAND_TEXT[v.band]}
        </Chip>
        <span className="cap ink2 whitespace-nowrap">{fmtSignedPct(v.gapPct)} vs peers&apos; median</span>
      </span>
    );
  }
  return <Chip className="whitespace-nowrap">Not judged</Chip>;
}
