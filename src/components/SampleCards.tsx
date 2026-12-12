import Link from "next/link";
import type { SampleWallet } from "@/config/samples";
import type { AuditResponse } from "@/types/api";
import { shortAddress } from "./format";
import { Grade } from "./Grade";
import { walletGradeNote } from "./leads";
import { SAMPLE_TONE, sampleCardFigures, sampleHref, savedText } from "./home-data";

export type LoadedSample = { sample: SampleWallet; audit: AuditResponse };

/**
 * 01's "Open a sample report": one card per sample wallet whose saved audit could be read, with lane A's
 * label, its wallet grade, and the extra cost in $ and peer rank its report shows (owner, 12 Dec 2026). The grade is
 * left out when no swap of the sample is graded. Nothing at all when no sample could be read.
 */
export function SampleCards({ samples }: { samples: LoadedSample[] }) {
  if (samples.length === 0) return null;
  const saved = savedText(samples.map((s) => s.audit));
  return (
    <section className="stack g6" aria-label="Sample reports">
      <div className="row between g3">
        <div className="stack g2">
          <span className="label">Try it</span>
          <h2 className="title">Open a sample report</h2>
        </div>
        {saved && <span className="tag">{saved}</span>}
      </div>
      <div className="grid3 g5 rows">
        {samples.map(({ sample, audit }) => {
          const f = sampleCardFigures(audit);
          return (
            <Link key={sample.address} className="card hov stack g4 bg-ground" href={sampleHref(sample.address)}>
              <span className="row g3 flex-nowrap">
                <span className={`avatar ${SAMPLE_TONE[sample.label]}`}>{sample.address.slice(0, 3)}</span>
                <span className="stack grow">
                  <span className="h3" title={sample.address}>
                    {shortAddress(sample.address)}
                  </span>
                  <span className="cap ink2">{sample.label}</span>
                </span>
                {audit.summary.walletGrade !== null && (
                  <Grade grade={audit.summary.walletGrade} label="Wallet grade" title={walletGradeNote(audit.summary) ?? undefined} />
                )}
              </span>
              <span className="row between end">
                <span className={`num-lg ${f.better ? "sig" : ""}`}>{f.total}</span>
                <span className="cap ink2">{f.caption}</span>
              </span>
            </Link>
          );
        })}
      </div>
    </section>
  );
}
