import Link from "next/link";
import type { AuditResponse } from "@/types/api";
import { CostBar } from "./CostBar";
import { heroFigures, sampleHref } from "./home-data";
import { Grade } from "./Grade";
import { Icon } from "./Icon";
import { walletGradeNote } from "./leads";

/**
 * 01's hero card (M1 too): a sample wallet's saved audit, with its total extra cost and wallet grade, the cost bar
 * from the fee, impact and unexplained USD summed over judged legs, its swap count and period, and the way
 * to its report. No peer rank (owner, 12 Dec 2026, late night); it stays in the report. The sticker says every figure links to its trades: every swap's
 * evidence page links its transaction on Solscan (`SwapEvidence`), confirmed 12 Dec 2026.
 */
export function SampleHeroCard({ audit, label }: { audit: AuditResponse; label: string }) {
  const f = heroFigures(audit);
  return (
    <div className="stack w-full items-end max-sm:items-stretch">
      <Link className="hero stack enter w-full max-w-[380px] gap-3.5 max-sm:max-w-none" href={sampleHref(audit.wallet)} aria-label={`Open the sample report: ${label}`}>
        <span className="row g3 flex-nowrap">
          <span className="avatar">{audit.wallet.slice(0, 3)}</span>
          <span className="stack grow min-w-0">
            <span className="h3">{label}</span>
            <span className="cap ink2" title={audit.wallet}>
              {f.wallet}
            </span>
          </span>
          <span className="tag sig whitespace-nowrap">Sample wallet</span>
        </span>
        <span className="row between end g3 flex-nowrap">
          <span className="stack g1">
            <span className={`num-xl ${f.better ? "sig" : "hi"}`}>{f.total}</span>
            <span className="sm ink2">{f.period}</span>
          </span>
          {audit.summary.walletGrade !== null && (
            <span className="stack g1 items-center flex-none">
              <Grade grade={audit.summary.walletGrade} label="Wallet grade" title={walletGradeNote(audit.summary) ?? undefined} />
              <span className="cap ink2">Grade</span>
            </span>
          )}
        </span>
        {f.bar && <CostBar {...f.bar} onHero />}
        {f.bar && <span className="cap ink2">Fee, expected impact, extra cost</span>}
        <span className="btn pri full desk-only">Open the report</span>
      </Link>
      <div className="relative self-start -mt-3.5 -ml-3 desk-only">
        <div className="sticker row g3 flex-nowrap">
          <span className="avatar k size-[30px]">
            <Icon name="tick" size={15} />
          </span>
          <span className="stack">
            {/* Balanced lines, and "check it" kept together, so no word sits alone (owner, 13 Dec 2026). */}
            <span className="h3 text-balance">Every figure links to its trades</span>
            <span className="cap text-balance">Open any swap on Solscan and check{"\u00a0"}it</span>
          </span>
        </div>
      </div>
    </div>
  );
}

/** The hero card's shape while the sample's audit loads (no figures). */
export function SampleHeroSkeleton() {
  return (
    <div className="stack w-full items-end max-sm:items-stretch" aria-busy="true" aria-label="Loading the sample wallet">
      <div className="hero stack w-full max-w-[380px] gap-3.5 max-sm:max-w-none">
        <span className="row g3">
          <span className="avatar" />
          <span className="stack grow g2">
            <span className="skel w-28" />
            <span className="skel w-36" />
          </span>
        </span>
        <span className="skel h-9 w-40" />
        <span className="skel h-[22px] w-full" />
        <span className="skel w-48" />
      </div>
    </div>
  );
}
