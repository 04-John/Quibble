"use client";

import Link from "next/link";
import { useState } from "react";
import type { AuditedLeg, AuditResponse } from "@/types/api";
import { Avatar } from "./Avatar";
import { Chip } from "./Chip";
import { Confidence } from "./Confidence";
import { notJudgedReason } from "./confidence-reasons";
import { costliestSwaps, pairOf } from "./costliest";
import { CostBar } from "./CostBar";
import { dexName } from "./dex-names";
import { reportNotices } from "./report-notices";
import { fmtCount, fmtDay, fmtPct, fmtRank, fmtShortTime, fmtSignedPct, fmtUsd, shortAddress } from "./format";
import { Findings } from "./Findings";
import { driverCard } from "./findings";
import { DataCredit } from "./DataCredit";
import { Grade } from "./Grade";
import { LeadLine } from "./LeadLine";
import { reportLead, walletGradeNote } from "./leads";
import { Icon } from "./Icon";
import { IconButton } from "./IconButton";
import { JudgedShare } from "./JudgedShare";
import { LegGrade } from "./LegGrade";
import { LegVerdict } from "./LegVerdict";
import { PhoneLegRow } from "./PhoneLegRow";
import { QuickAction } from "./QuickAction";
import { avatarFor, dexBars, EMPTY_FILTER_TEXT, feeIsLowerBound, filterLegs, type LegFilter, legFilters, swapColumns } from "./report-data";
import { Segmented } from "./Segmented";
import { ReceiptButton } from "./ReceiptButton";
import { ShareDialog } from "./ShareDialog";
import { useToast } from "./ToastProvider";
import { auditCsv, csvFileName } from "./audit-csv";
import { swapCountText } from "./ShareCard";
import { TableRow } from "./TableRow";
import { EXTRA_COST, EXTRA_COST_TIP, HIGH_TX_TIP } from "./terms";
import { AUDIT_START } from "./last-wallet";

/** Rows shown before "Show all swaps". */
const FIRST_ROWS = 20;
const ROW_COLUMNS = "44px minmax(190px,1.5fr) 84px 72px 110px 80px 100px 176px";

const swapHref = (wallet: string, leg: AuditedLeg) => `/wallet/${wallet}/swap/${leg.txHash}`;
const sideText = (leg: AuditedLeg) => (leg.side === "buy" ? "Buy" : "Sell");
const signedUsd = (usd: number) => (usd < 0 && fmtUsd(-usd) !== "$0.00" ? `\u2212${fmtUsd(-usd)}` : fmtUsd(Math.abs(usd) < 0.005 ? 0 : usd));
const isBetter = (pct: number) => pct < 0 && fmtSignedPct(pct) !== "0.00%";

/** Peer rank's line under the figure, with the comparable trades behind it when the audit records them (SPEC 4.5). */
function rankNote(audit: AuditResponse): string {
  const { peerRank, peerRankTrades, peerRankLegs } = audit.summary;
  if (peerRank === null) return "Too few comparable trades";
  if (peerRankTrades === null || peerRankLegs === null) return `${fmtRank(peerRank)}% of similar trades did better`;
  return `${fmtRank(peerRank)}% of ${fmtCount(peerRankTrades)} comparable trades did better, across ${peerRankLegs === 1 ? "the one fully measured swap" : `the ${fmtCount(peerRankLegs)} fully measured swaps`} with a peer group`;
}

/** The notices the report must state (`reportNotices`: saved-only mode, saved time, the 100-swap cap, failed legs). */
function Notices({ audit }: { audit: AuditResponse }) {
  const notices = reportNotices(audit);
  if (notices.length === 0) return null;
  return (
    <div className="card stack g2 py-4" role="note">
      {notices.map((n) => (
        <p key={n.key} className="row g2 flex-nowrap items-start sm">
          <Icon name={n.icon} size={16} />
          <span>{n.text}</span>
        </p>
      ))}
    </div>
  );
}

function CostParts({ audit }: { audit: AuditResponse }) {
  const lower = feeIsLowerBound(audit.legs);
  return (
    <>
      <Chip className="bg-white/10 text-white">
        <span className="sw k-fee" />
        Pool fees{lower ? ", at least" : ""}
      </Chip>
      <Chip className="bg-white/10 text-white">
        <span className="sw k-imp" />
        Expected impact
      </Chip>
      <Chip tone="yellow" title={EXTRA_COST_TIP}>{EXTRA_COST}</Chip>
    </>
  );
}

function Hero({ audit, onShare, onSwaps, onExport }: { audit: AuditResponse; onShare: () => void; onSwaps: () => void; onExport?: () => void }) {
  const s = audit.summary;
  const bar = { feePct: s.totalFeeUsd, impactPct: s.totalImpactUsd, unexplainedPct: s.totalUnexplainedUsd };
  const hasBar = bar.feePct !== null && bar.impactPct !== null && bar.unexplainedPct !== null;
  const median = s.medianUnexplainedPct === null ? "Median not judged" : `${fmtPct(s.medianUnexplainedPct)} median`;
  return (
    <section className="hero big stack gap-[18px]" aria-label="Headline">
      <div className="row end gap-5">
        <div className="stack gap-1 grow basis-[300px]">
          <span className="sm ink2" title={EXTRA_COST_TIP}>
            <span className="desk-only">{EXTRA_COST}, {swapCountText(audit)}</span>
            <span className="phone-only">{EXTRA_COST}</span>
          </span>
          <span className={`num-xl ${s.totalUnexplainedUsd !== null && s.totalUnexplainedUsd <= -0.005 ? "sig" : ""}`}>
            {s.totalUnexplainedUsd === null ? "Not judged" : signedUsd(s.totalUnexplainedUsd)}
          </span>
        </div>
        {/* Narrow columns, so the longer count labels wrap in place and all three figures stay on one row. */}
        <div className="desk-only max-w-[230px]">
          <JudgedShare summary={s} />
        </div>
        <div className="stack gap-0.5 desk-only max-w-[270px]">
          <span className="sm ink2">Peer rank</span>
          <span className="num-lg hi">{s.peerRank === null ? "No peer group" : `${fmtRank(s.peerRank)} / 100`}</span>
          <span className="sm ink2">{rankNote(audit)}</span>
        </div>
      </div>
      {hasBar && <CostBar {...bar} size="headline" onHero />}
      <div className="row g2">
        {hasBar && (
          <span className="desk-only contents">
            <CostParts audit={audit} />
          </span>
        )}
        <span className="grow" />
        <Chip tone="green">{median}</Chip>
        <Chip className="bg-white/10 text-white phone-only">{s.peerRank === null ? "No peer rank" : `Rank ${fmtRank(s.peerRank)} / 100`}</Chip>
        <Chip className="bg-white/10 text-white desk-only" title={HIGH_TX_TIP}>
          {fmtCount(s.coverage.highTransactions)} of {fmtCount(s.coverage.transactions)} transactions at high confidence
        </Chip>
      </div>
      <div className="row gap-3.5 max-sm:justify-between max-sm:flex-nowrap max-sm:gap-1">
        <span className="phone-only">
          <QuickAction icon="list" label="Swaps" onClick={onSwaps} />
        </span>
        <QuickAction icon="share" label="Share" onClick={onShare} />
        {/* As drawn: Share, Export, Pre-trade, Method on 05; Swaps, Share, Check, Method on M4. */}
        {onExport && (
          <span className="desk-only">
            <QuickAction icon="download" label="Export" onClick={onExport} />
          </span>
        )}
        <span className="desk-only">
          <QuickAction icon="check" label="Pre-trade" href="/check" />
        </span>
        <span className="phone-only">
          <QuickAction icon="check" label="Check" href="/check" />
        </span>
        <QuickAction icon="method" label="Method" href="/method" />
      </div>
    </section>
  );
}

function ByDex({ audit }: { audit: AuditResponse }) {
  const bars = dexBars(audit.dex);
  return (
    <section className="card stack gap-[18px]" aria-label="Median unexplained cost by DEX">
      <div className="row g2">
        <h2 className="h1 grow">By DEX</h2>
        <span className="sm ink2">Median unexplained</span>
      </div>
      {bars.length === 0 && <p className="sm ink2">No DEX had a judged swap.</p>}
      {bars.map(({ row, width }) => (
        <div key={row.dex} className="stack g2">
          <div className="row between">
            <span className="font-bold">
              {dexName(row.dex)}{" "}
              <span className="cap ink2 font-medium">
                {fmtCount(row.judgedLegs)} fully measured {row.judgedLegs === 1 ? "swap" : "swaps"}
              </span>
            </span>
            <span className={`font-extrabold ${row.medianUnexplainedPct !== null && isBetter(row.medianUnexplainedPct) ? "sig" : ""}`}>
              {row.medianUnexplainedPct === null ? "Not judged" : fmtSignedPct(row.medianUnexplainedPct)}
            </span>
          </div>
          {width !== null && (
            <span className="bar">
              <i className={row.medianUnexplainedPct !== null && row.medianUnexplainedPct < 0 ? "sig" : ""} style={{ width: `${width}%` }} />
            </span>
          )}
        </div>
      ))}
    </section>
  );
}

function PerSwapChart({ audit }: { audit: AuditResponse }) {
  const cols = swapColumns(audit.legs);
  const { start, end } = audit.window;
  return (
    <section className="card stack g5" aria-label="Extra cost per swap">
      <div className="row between g3">
        <h2 className="h1" title={EXTRA_COST_TIP}>{EXTRA_COST} per swap</h2>
        <span className="row g4 sm ink2">
          <span>
            <span className="sw k-un" />
            Worse than expected
          </span>
          <span>
            <span className="sw k-good" />
            Better
          </span>
        </span>
      </div>
      {cols.length === 0 ? (
        <p className="sm ink2">No swap was judged, so there is nothing to chart.</p>
      ) : (
        <div className="cols" role="img" aria-label={`Bar chart of unexplained cost for each of ${cols.length} judged swaps, oldest first`}>
          {cols.map(({ leg, up, down }) => (
            <span key={`${leg.txHash}:${leg.order}`} title={`${pairOf(leg)}, ${fmtShortTime(leg.timestamp)}: ${fmtSignedPct(leg.unexplainedPct ?? 0)}`}>
              <span className="up">
                <i style={{ height: `${up}px` }} />
              </span>
              <span className="dn">
                <i style={{ height: `${down}px` }} />
              </span>
            </span>
          ))}
        </div>
      )}
      <div className="row between sm ink2">
        <span>{fmtDay(start).replace(/ \d{4}$/, "")}</span>
        <span>{fmtDay(Math.round((start + end) / 2)).replace(/ \d{4}$/, "")}</span>
        <span>{fmtDay(end).replace(/ \d{4}$/, "")}</span>
      </div>
    </section>
  );
}

function UnexplainedCell({ leg }: { leg: AuditedLeg }) {
  if (leg.unexplainedPct === null || leg.unexplainedUsd === null) {
    return (
      <span className="stack r gap-0.5">
        <span className="font-extrabold ink2">Not judged</span>
        <span className="cap ink2 truncate">{notJudgedReason(leg.confidenceReasons)}</span>
      </span>
    );
  }
  return (
    <span className="stack r gap-0.5">
      <span className={`font-extrabold ${isBetter(leg.unexplainedPct) ? "sig" : ""}`}>{fmtSignedPct(leg.unexplainedPct)}</span>
      <span className="cap ink2">{signedUsd(leg.unexplainedUsd)}</span>
    </span>
  );
}

function SwapTable({ audit, symbols }: { audit: AuditResponse; symbols: string[] }) {
  const [filter, setFilter] = useState<LegFilter>("all");
  const [all, setAll] = useState(false);
  const legs = filterLegs(audit.legs, filter);
  const shown = all ? legs : legs.slice(0, FIRST_ROWS);
  return (
    <section className="stack g4 desk-only" aria-label="Swaps">
      <div className="row g3">
        <h2 className="h1 grow">Your swaps</h2>
        <Segmented options={legFilters(audit.legs)} value={filter} onChange={setFilter} label="Order and filter the swaps" />
      </div>
      <div className="card flush">
        <div className="scroll">
          <div className="rows min-w-[984px]">
            {shown.length === 0 && <p className="pad sm ink2">{EMPTY_FILTER_TEXT[filter]}</p>}
            {shown.map((leg) => {
              const av = avatarFor(leg.baseSymbol, symbols);
              return (
                <TableRow
                  key={`${leg.txHash}:${leg.order}`}
                  columns={ROW_COLUMNS}
                  href={swapHref(audit.wallet, leg)}
                  dim={leg.confidence === "low"}
                  label={`Open the evidence for the ${pairOf(leg)} swap`}
                  className="min-h-14"
                >
                  <Avatar code={av.code} tone={av.tone} />
                  <span className="stack gap-0.5">
                    <span className="h3">{pairOf(leg)}</span>
                    <span className="cap ink2">
                      {sideText(leg)} · {dexName(leg.dex)} · {fmtShortTime(leg.timestamp)}
                    </span>
                  </span>
                  <span className="stack r gap-0.5">
                    <span className="font-bold">{fmtUsd(leg.sizeUsd)}</span>
                    <span className="cap ink2">size</span>
                  </span>
                  <span className="stack r gap-0.5">
                    <span className="font-bold">{leg.totalCostPct === null ? "No price" : fmtPct(leg.totalCostPct)}</span>
                    <span className="cap ink2">total</span>
                  </span>
                  <UnexplainedCell leg={leg} />
                  <span className="stack r gap-0.5">
                    <span className="font-bold">{leg.peers.rank === null ? "None" : fmtRank(leg.peers.rank)}</span>
                    <span className="cap ink2">peer rank</span>
                  </span>
                  <Confidence level={leg.confidence} label={{ high: "High", medium: "Medium", low: "Low" }[leg.confidence]} />
                  <LegVerdict leg={leg} />
                </TableRow>
              );
            })}
          </div>
        </div>
        <div className="head row between border-b-0 border-t border-line">
          <span className="sm ink2">
            {fmtCount(shown.length)} of {fmtCount(legs.length)} swaps
          </span>
          {legs.length > shown.length && (
            <button type="button" className="link" onClick={() => setAll(true)}>
              Show all swaps
            </button>
          )}
        </div>
      </div>
    </section>
  );
}

function PhoneLegs({ audit, onBack }: { audit: AuditResponse; onBack: () => void }) {
  const [filter, setFilter] = useState<LegFilter>("all");
  const legs = filterLegs(audit.legs, filter);
  return (
    <div className="stack g4">
      <div className="row g3 flex-nowrap">
        <button type="button" className="ico flex-none" onClick={onBack} aria-label="Back to the report">
          <Icon name="chevron" size={16} className="rotate-180" />
        </button>
        <div className="stack grow">
          <span className="label">{shortAddress(audit.wallet)}</span>
          <h1 className="title text-[21px]">Swaps</h1>
        </div>
        <span className="sm ink2">{fmtCount(audit.legs.length)}</span>
      </div>
      <Segmented options={legFilters(audit.legs)} value={filter} onChange={setFilter} label="Order and filter the swaps" />
      <div className="rows">
        {legs.length === 0 && <p className="sm ink2">{EMPTY_FILTER_TEXT[filter]}</p>}
        {legs.map((leg) => (
          <PhoneLegRow key={`${leg.txHash}:${leg.order}`} leg={leg} href={swapHref(audit.wallet, leg)} />
        ))}
      </div>
    </div>
  );
}

function PhoneCostliest({ audit, symbols, onAll }: { audit: AuditResponse; symbols: string[]; onAll: () => void }) {
  const costly = costliestSwaps(audit);
  return (
    <section className="stack g3" aria-label="Costliest swaps">
      <div className="row between">
        <h2 className="h1">Costliest swaps</h2>
        <button type="button" className="link" onClick={onAll}>
          See all {fmtCount(audit.legs.length)}
        </button>
      </div>
      {costly.length === 0 && <p className="card sm ink2">No swaps cost more than expected</p>}
      {costly.map(({ swap, pair }) => {
        const first = audit.legs.find((l) => l.txHash === swap.txHash);
        const av = avatarFor(first?.baseSymbol ?? null, symbols);
        return (
          <Link key={swap.txHash} href={first ? swapHref(audit.wallet, first) : "#"} className="card stack g3">
            <span className="row g3 flex-nowrap">
              <Avatar code={av.code} tone={av.tone} />
              <span className="stack grow min-w-0">
                <span className="h3 truncate">{pair}</span>
                <span className="cap ink2">{fmtShortTime(swap.timestamp)}</span>
              </span>
              <LegGrade grade={swap.grade} />
            </span>
            <span className="row between sm">
              <span className="ink2">Unexplained</span>
              <span className="font-bold">
                {swap.unexplainedPct === null ? "" : `${fmtSignedPct(swap.unexplainedPct)} · `}
                {fmtUsd(swap.unexplainedUsd)}
              </span>
            </span>
          </Link>
        );
      })}
    </section>
  );
}

/**
 * Screen 05 Wallet report (M4 at phone width, with M5's full swap list behind "See all"): the header,
 * notices, the hero (total unexplained, peer rank, the wallet's cost bar from the judged legs' summed
 * fee, impact and unexplained USD, median, judged and coverage), by DEX, the per-swap chart and the
 * swap list with its filters. Plain-language findings, CSV export and the sandwich flag join with
 * their own items.
 */
/** `receipt`: "Get your receipt" (owner, 14 Dec 2026), shown while the `receiptCard` flag is on. */
export function WalletReport({ audit, csvExport = false, receipt = false }: { audit: AuditResponse; csvExport?: boolean; receipt?: boolean }) {
  const [sharing, setSharing] = useState(false);
  const toast = useToast();
  // Export CSV (extra 3, behind `csvExport`): the file is built here from the audit; nothing is fetched.
  const onExport = csvExport
    ? () => {
        const name = csvFileName(audit.wallet);
        const url = URL.createObjectURL(new Blob([auditCsv(audit)], { type: "text/csv;charset=utf-8" }));
        const a = document.createElement("a");
        a.href = url;
        a.download = name;
        a.click();
        setTimeout(() => URL.revokeObjectURL(url), 1000);
        toast(`Saved ${name}`);
      }
    : undefined;
  const [phoneList, setPhoneList] = useState(false);
  const symbols = [...new Set(audit.legs.map((l) => l.baseSymbol ?? "?"))];
  const s = audit.summary;
  const driver = driverCard(audit);
  const openList = () => {
    setPhoneList(true);
    window.scrollTo({ top: 0 });
  };

  return (
    <main className="wrap stack pb16 enter gap-[18px] max-sm:pt-2">
      <div className={phoneList ? "phone-only stack" : "hidden"}>
        <PhoneLegs audit={audit} onBack={() => setPhoneList(false)} />
      </div>

      <div className={`stack gap-[18px] ${phoneList ? "desk-only" : ""}`}>
        <div className="row g3 flex-nowrap">
          <div className="stack grow min-w-0">
            <span className="label">
              <span className="desk-only" title={audit.wallet}>
                {shortAddress(audit.wallet)} · {fmtDay(audit.window.start)} to {fmtDay(audit.window.end)}
              </span>
              <span className="phone-only">Wallet report, 30 days</span>
            </span>
            <h1 className="title max-sm:text-[21px]">
              <span className="desk-only">Wallet report</span>
              <span className="phone-only" title={audit.wallet}>
                {shortAddress(audit.wallet)}
              </span>
            </h1>
          </div>
          <span className="desk-only">
            <IconButton icon="audit" label="Audit another wallet" href={AUDIT_START} />
          </span>
          {receipt && (
            <span className="desk-only">
              <ReceiptButton audit={audit} />
            </span>
          )}
          <IconButton icon="share" label="Share report" onClick={() => setSharing(true)} />
          <span className="avatar flex-none text-[14px]" aria-hidden="true">
            {audit.wallet.slice(0, 2)}
          </span>
        </div>

        {/* The answer first (owner, 12 Dec 2026, night): the wallet grade, when any swap is graded, and one plain sentence. */}
        <div className="row g5 flex-nowrap items-center max-sm:gap-3.5">
          {s.walletGrade !== null && (
            <span className="stack g1 items-center flex-none">
              <Grade grade={s.walletGrade} size="xl" label="Wallet grade" title={walletGradeNote(s) ?? undefined} />
              <span className="cap ink2 whitespace-nowrap">Wallet grade</span>
            </span>
          )}
          <LeadLine>{reportLead(audit)}</LeadLine>
        </div>
        <Notices audit={audit} />
        <Hero audit={audit} onShare={() => setSharing(true)} onSwaps={openList} onExport={onExport} />
        {receipt && (
          <span className="phone-only">
            <ReceiptButton audit={audit} className="btn m full" />
          </span>
        )}
        <DataCredit />

        <div className="row g3 flex-nowrap items-stretch phone-only">
          <div className="card stack g2 grow basis-0">
            <JudgedShare summary={s} />
          </div>
          <div className="card stack g2 grow basis-0">
            {driver ? (
              <>
                <span className="num-md">{driver.share}</span>
                <span className="sm ink2">{driver.text}</span>
              </>
            ) : (
              <>
                <span className="num-md">
                  {fmtCount(s.coverage.highTransactions)} of {fmtCount(s.coverage.transactions)}
                </span>
                <span className="sm ink2" title={HIGH_TX_TIP}>
                  Transactions audited at high confidence
                </span>
              </>
            )}
          </div>
        </div>
        <div className="phone-only stack">
          <Findings audit={audit} />
        </div>
        <div className="phone-only stack">
          <PhoneCostliest audit={audit} symbols={symbols} onAll={openList} />
        </div>

        <div className="grid2 g5 desk-only">
          <Findings audit={audit} />
          <ByDex audit={audit} />
        </div>
        <div className="desk-only stack">
          <PerSwapChart audit={audit} />
        </div>
        <SwapTable audit={audit} symbols={symbols} />
      </div>

      <ShareDialog audit={audit} open={sharing} onClose={() => setSharing(false)} imageHref={`/r/${audit.wallet}/card`} />
    </main>
  );
}
