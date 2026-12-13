"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { AuditResponse, type AuditedLeg } from "@/types/api";
import { Confidence } from "./Confidence";
import { notJudgedReason, REASON_TEXT } from "./confidence-reasons";
import { pairOf } from "./costliest";
import { CostBar } from "./CostBar";
import { dexName } from "./dex-names";
import {
  fmtCount,
  fmtDayTime,
  fmtPct,
  fmtRank,
  fmtShortTime,
  fmtSignedPct,
  fmtUsd,
  shortAddress,
} from "./format";
import { Grade } from "./Grade";
import { Icon } from "./Icon";
import { LegGrade } from "./LegGrade";
import { PeerGroup } from "./PeerGroup";
import { SwapSkeleton } from "./SwapSkeleton";
import { DataCredit } from "./DataCredit";
import { NetworkFees } from "./NetworkFees";
import { LeadLine } from "./LeadLine";
import { EXTRA_COST, EXTRA_COST_TIP } from "./terms";
import {
  ageText,
  FEE_SOURCE_TEXT,
  fmtPrice,
  IMPACT_SOURCE_TEXT,
  legsOf,
  partUsd,
  REFERENCE_SOURCE_TEXT,
  swapNav,
  TRADE_SOURCE_TEXT,
} from "./swap-evidence";

const solscan = (tx: string) => `https://solscan.io/tx/${tx}`;
const usd = (v: number | null) =>
  v === null
    ? ""
    : ` · ${v < 0 && fmtUsd(-v) !== "$0.00" ? `−${fmtUsd(-v)}` : fmtUsd(Math.abs(v) < 0.005 ? 0 : v)}`;
const better = (pct: number | null) =>
  pct !== null && pct < 0 && fmtSignedPct(pct) !== "0.00%";
const CONF = { high: "High", medium: "Medium", low: "Low" } as const;

function Kv({
  k,
  v,
  strong = false,
}: {
  k: React.ReactNode;
  v: React.ReactNode;
  strong?: boolean;
}) {
  return (
    <div className="kv">
      <span className={strong ? "text-ink" : ""}>{k}</span>
      <i />
      <span className={strong ? "font-medium" : ""}>{v}</span>
    </div>
  );
}

/** "Where the cost went": the three parts as a bar and as figures, each with where it came from. */
function CostCard({ leg, compact }: { leg: AuditedLeg; compact: boolean }) {
  const lower = leg.feeIsLowerBound;
  return (
    <section
      className="card stack g5 max-sm:gap-3"
      aria-label="Where the cost went"
    >
      <div className="row between">
        <h2 className="h2 max-sm:text-[15px]">Where the cost went</h2>
        <span className="mono ink2 max-sm:text-[12px]">
          {leg.totalCostPct === null
            ? "No reference price"
            : `Total ${fmtPct(leg.totalCostPct)}${compact ? "" : usd(partUsd(leg.sizeUsd, leg.totalCostPct))}`}
        </span>
      </div>
      <CostBar
        feePct={leg.feePct}
        impactPct={leg.expectedImpactPct}
        unexplainedPct={leg.unexplainedPct}
        size="hero"
      />
      <div className="stack">
        <Kv
          k={
            <>
              <span className="sw k-fee" />
              Pool fee{lower ? ", at least" : ""}
            </>
          }
          v={
            leg.feePct === null
              ? "Unknown"
              : `${fmtPct(leg.feePct)}${compact ? "" : usd(partUsd(leg.sizeUsd, leg.feePct))}`
          }
        />
        <Kv
          k={
            <>
              <span className="sw k-imp" />
              {compact
                ? "Expected impact"
                : `Expected impact of ${fmtUsd(leg.sizeUsd)} in this pool`}
            </>
          }
          v={
            leg.expectedImpactPct === null
              ? "Unknown"
              : `${fmtPct(leg.expectedImpactPct)}${compact ? "" : usd(partUsd(leg.sizeUsd, leg.expectedImpactPct))}`
          }
        />
        <Kv
          strong
          k={
            <>
              <span className="sw k-un" />
              Unexplained
            </>
          }
          v={
            leg.unexplainedPct === null
              ? `Not judged: ${notJudgedReason(leg.confidenceReasons)}`
              : `${fmtSignedPct(leg.unexplainedPct)}${compact ? "" : usd(leg.unexplainedUsd)}`
          }
        />
      </div>
      {!compact && (
        <p className="cap ink2">
          {leg.feeSource === "unknown"
            ? "The pool fee is not known."
            : `Fee from ${FEE_SOURCE_TEXT[leg.feeSource]}${lower ? ", a lower bound" : ""}.`}{" "}
          {leg.impactSource === "none"
            ? "No impact estimate."
            : `Expected impact ${IMPACT_SOURCE_TEXT[leg.impactSource]}.`}
        </p>
      )}
    </section>
  );
}

/** "Reference price and your fill", with the Solscan links (SPEC 3: the reference trade with its age). */
function ReferenceCard({
  leg,
  compact,
}: {
  leg: AuditedLeg;
  compact: boolean;
}) {
  const quote = leg.quoteSymbol ?? shortAddress(leg.quoteMint);
  const ref = leg.reference;
  return (
    <section
      className="card stack g4 max-sm:gap-2"
      aria-label="Reference price"
    >
      <h2 className="h2 max-sm:text-[15px]">
        {compact ? "Reference and fill" : "Reference price and your fill"}
      </h2>
      <div className="stack">
        <Kv
          k={compact ? "Price before" : "Pool price just before your swap"}
          v={ref ? `${fmtPrice(ref.price)} ${quote}` : "No recent price"}
        />
        {ref && (
          <Kv
            k="Source"
            v={`${REFERENCE_SOURCE_TEXT[ref.source]}, ${ageText(ref.ageSeconds)}`}
          />
        )}
        <Kv k="Your fill" v={`${fmtPrice(leg.fillPrice)} ${quote}`} />
        {leg.totalCostPct !== null && !compact && (
          <Kv k="Difference" v={fmtSignedPct(leg.totalCostPct)} />
        )}
        {compact && (
          <Kv
            k="Peer rank"
            v={
              leg.peers.rank === null
                ? "No peer group"
                : `${fmtRank(leg.peers.rank)} / 100`
            }
          />
        )}
      </div>
      {!compact && leg.tradeSources.length > 0 && (
        <p className="cap ink2">
          Pool trades{" "}
          {leg.tradeSources.map((s) => TRADE_SOURCE_TEXT[s]).join(", ")}.
        </p>
      )}
      <div className="row g4">
        <a
          className="link"
          href={solscan(leg.txHash)}
          target="_blank"
          rel="noreferrer"
        >
          {compact ? "View on Solscan" : "Your swap on Solscan"}
        </a>
        {ref?.txHash && !compact && (
          <a
            className="link"
            href={solscan(ref.txHash)}
            target="_blank"
            rel="noreferrer"
          >
            The reference trade
          </a>
        )}
      </div>
    </section>
  );
}

function verdict(leg: AuditedLeg, noun = "swap"): string {
  if (leg.unexplainedPct === null)
    return `This ${noun} could not be judged: ${notJudgedReason(leg.confidenceReasons).toLowerCase()}.`;
  const pct = fmtPct(Math.abs(leg.unexplainedPct));
  const first =
    pct === "0.00%"
      ? `This ${noun} cost what the pool fee and its size explain.`
      : leg.unexplainedPct > 0
        ? `This ${noun} cost ${pct} more than the pool fee and its size explain.`
        : `This ${noun} cost ${pct} less than the pool fee and its size explain.`;
  const peers =
    leg.peers.rank === null
      ? ""
      : ` ${fmtRank(leg.peers.rank)}% of ${fmtCount(leg.peers.count)} similar trades in the same ${leg.peers.windowMinutes} minutes did better on total cost.`;
  return first + peers;
}

/**
 * "In plain words" (06, desktop), at the top of the page under the swap's title (owner, 12 Dec 2026,
 * night): the verdict sentence for the swap, or for each leg of a routed one, then its peer rank and
 * confidence with the reasons.
 */
export function PlainWords({ legs }: { legs: AuditedLeg[] }) {
  const single = legs.length === 1;
  const first = legs[0];
  return (
    <section className="card row items-start g8 dots desk-only" aria-label="In plain words">
      <div className="stack g3 grow basis-[420px]">
        <span className="label">In plain words</span>
        {legs.map((leg) => (
          <LeadLine key={leg.order}>
            {!single && <span className="font-bold">{pairOf(leg)}: </span>}
            {verdict(leg, single ? "swap" : "leg")}
          </LeadLine>
        ))}
      </div>
      <div className="stack g2 basis-[300px] shrink-0">
        <div className="stack">
          {single && (
            <Kv
              k="Peer rank"
              v={
                first.peers.rank === null
                  ? "No peer group"
                  : `${fmtRank(first.peers.rank)} / 100`
              }
            />
          )}
          {legs.map((leg) => (
            <Kv
              key={leg.order}
              k={single ? "Confidence" : `Confidence, ${pairOf(leg)}`}
              v={CONF[leg.confidence]}
            />
          ))}
        </div>
        {legs.some((l) => l.confidenceReasons.length > 0) && (
          <ul className="cap ink2 stack g1">
            {[...new Set(legs.flatMap((l) => l.confidenceReasons))].map((r) => (
              <li key={r}>{REASON_TEXT[r]}</li>
            ))}
          </ul>
        )}
      </div>
    </section>
  );
}

export function LegEvidence({
  leg,
  heading,
  wallet,
  createdAt,
}: {
  leg: AuditedLeg;
  heading: string | null;
  wallet: string;
  createdAt: number;
}) {
  return (
    <div className="stack g6 max-sm:gap-3">
      {heading && (
        <h2 className="h1 row g3">
          {heading}
          <LegGrade grade={leg.grade} />
        </h2>
      )}
      <div className="desk-only stack g6">
        <CostCard leg={leg} compact={false} />
        <ReferenceCard leg={leg} compact={false} />
        <PeerGroup leg={leg} wallet={wallet} createdAt={createdAt} />
      </div>
      <div className="phone-only stack g3">
        <CostCard leg={leg} compact />
        <ReferenceCard leg={leg} compact />
      </div>
    </div>
  );
}

function Missing({ wallet, text }: { wallet: string; text: string }) {
  return (
    <main className="wrap stack g6 pt16 pb16 enter">
      <section className="card stack g4 items-start">
        <h1 className="h1">{text}</h1>
        <p className="ink2">
          Open the wallet&apos;s report to see its audited swaps.
        </p>
        <Link className="btn pri" href={`/wallet/${wallet}`}>
          Open the report
        </Link>
      </section>
    </main>
  );
}

type State =
  | { kind: "loading" }
  | { kind: "ready"; audit: AuditResponse }
  | { kind: "none" }
  | { kind: "error" };

/**
 * Screen 06 Swap evidence (M6 at phone width) for one transaction of the wallet's latest saved audit
 * (`GET /api/audit/latest`, which never starts an audit): the verdict, where the cost went, the
 * reference and the fill with Solscan links, the peer group, the next step, and Previous and Next
 * through the swaps. A routed transaction shows each leg's evidence in turn.
 */
export function SwapEvidence({
  wallet,
  signature,
}: {
  wallet: string;
  signature: string;
}) {
  const [state, setState] = useState<State>({ kind: "loading" });

  useEffect(() => {
    const ctrl = new AbortController();
    (async () => {
      try {
        const res = await fetch(
          `/api/audit/latest?address=${encodeURIComponent(wallet)}`,
          { signal: ctrl.signal },
        );
        if (res.status === 404) return setState({ kind: "none" });
        const parsed = AuditResponse.safeParse(
          res.ok ? await res.json() : null,
        );
        setState(
          parsed.success
            ? { kind: "ready", audit: parsed.data }
            : { kind: "error" },
        );
      } catch {
        if (!ctrl.signal.aborted) setState({ kind: "error" });
      }
    })();
    return () => ctrl.abort();
  }, [wallet]);

  if (state.kind === "loading") return <SwapSkeleton bare />;
  if (state.kind === "none")
    return (
      <Missing wallet={wallet} text="No saved report for this wallet yet" />
    );
  if (state.kind === "error")
    return (
      <Missing wallet={wallet} text="The saved report could not be read" />
    );

  const { audit } = state;
  const swap = audit.swaps.find((s) => s.txHash === signature);
  if (!swap)
    return (
      <Missing
        wallet={wallet}
        text="This swap is not in the wallet's latest report"
      />
    );
  const legs = legsOf(audit, swap);
  const first = legs[0];
  const nav = swapNav(audit, signature);
  const href = (tx: string) => `/wallet/${wallet}/swap/${tx}`;
  const pair = pairOf(first) + (legs.length > 1 ? ` +${legs.length - 1}` : "");
  // The token the pre-trade check opens: the pair's base, bought or sold.
  const token = { symbol: first.baseSymbol, mint: first.baseMint };
  const tokenName = token.symbol ?? shortAddress(token.mint);
  const meta = `${first.side === "buy" ? "Buy" : "Sell"} · ${dexName(first.dex)}`;
  const single = legs.length === 1;
  const confidence = single
    ? `${CONF[first.confidence].toLowerCase()} confidence`
    : `${legs.length} legs`;

  return (
    <>
      <main className="wrap stack g8 pt10 pb16 enter max-sm:gap-4 max-sm:pt-2">
        <div className="row between g3 desk-only">
          <Link className="link ink2" href={`/wallet/${wallet}`}>
            <Icon name="chevron" size={14} className="rotate-180" />
            Report for {shortAddress(wallet)}
          </Link>
          <div className="row g2">
            {nav.index >= 0 && (
              <span className="sm ink3 mono">
                Swap {nav.index + 1} of {nav.count}
              </span>
            )}
            {/* As drawn: both buttons always; the one with nowhere to go is disabled. */}
            {nav.previous ? (
              <Link className="btn" href={href(nav.previous.txHash)}>
                Previous
              </Link>
            ) : (
              <button type="button" className="btn cursor-not-allowed opacity-50" disabled>
                Previous
              </button>
            )}
            {nav.next ? (
              <Link className="btn" href={href(nav.next.txHash)}>
                Next swap
              </Link>
            ) : (
              <button type="button" className="btn cursor-not-allowed opacity-50" disabled>
                Next swap
              </button>
            )}
          </div>
        </div>

        <div className="row between end g4 desk-only">
          <div className="stack g2">
            <span className="label">
              {meta} · {fmtDayTime(swap.timestamp)}
            </span>
            <h1 className="title">{pair}</h1>
            <span className="ink2">
              {swap.inputUsd === null
                ? "Size unknown"
                : `${fmtUsd(swap.inputUsd)} swapped`}{" "}
              · {confidence}
            </span>
          </div>
          <div className="row g4">
            <div className="stack g1 r">
              <span className="label" title={EXTRA_COST_TIP}>{EXTRA_COST}</span>
              <span
                className={`num-lg ${better(swap.unexplainedPct) ? "sig" : ""}`}
              >
                {swap.unexplainedPct === null
                  ? "Not judged"
                  : fmtSignedPct(swap.unexplainedPct)}
              </span>
              <span className="sm ink2">
                {swap.unexplainedUsd === null
                  ? ""
                  : usd(swap.unexplainedUsd).slice(3)}
                {swap.totalCostPct === null
                  ? ""
                  : `${swap.unexplainedUsd === null ? "" : " · "}total ${fmtPct(swap.totalCostPct)}`}
              </span>
            </div>
            {swap.grade && <Grade grade={swap.grade} />}
          </div>
        </div>

        {/* The answer first (owner, 12 Dec 2026, night): "In plain words" opens the page, then the details. */}
        <PlainWords legs={legs} />

        <div className="row g1 flex-nowrap phone-only items-center">
          <Link
            className="ico flex-none"
            href={`/wallet/${wallet}`}
            aria-label="Back to the report"
          >
            <Icon name="chevron" size={16} className="rotate-180" />
          </Link>
          <div className="stack grow min-w-0">
            <span className="label">
              {meta} · {fmtShortTime(swap.timestamp)}
            </span>
            <span className="h2 text-[21px] truncate">{pair}</span>
          </div>
          <LegGrade grade={swap.grade} />
        </div>
        <div className="stack g2 phone-only">
          <LeadLine>
            {single
              ? verdict(first)
              : verdict(first, "leg").replace("This leg", "The first leg")}
          </LeadLine>
          <span className="row between">
            <span className="label" title={EXTRA_COST_TIP}>{EXTRA_COST}</span>
            {single && (
              <Confidence
                level={first.confidence}
                label={CONF[first.confidence]}
              />
            )}
          </span>
          <span
            className={`num-xl !text-[56px] !leading-[60px] ${better(swap.unexplainedPct) ? "sig" : ""}`}
          >
            {swap.unexplainedPct === null
              ? "Not judged"
              : fmtSignedPct(swap.unexplainedPct)}
          </span>
        </div>

        <div className="split g6 max-sm:gap-3">
          <div className="main stack g8 max-sm:gap-5">
            {legs.map((leg, i) => (
              <LegEvidence
                key={leg.order}
                leg={leg}
                wallet={wallet}
                createdAt={audit.createdAt}
                heading={
                  single
                    ? null
                    : `Leg ${i + 1} of ${legs.length}: ${pairOf(leg)}, ${dexName(leg.dex)}`
                }
              />
            ))}
            <NetworkFees signature={signature} />
            <DataCredit />
          </div>
          <aside className="side stack g6">
            <section className="card stack g3 desk-only" aria-label="Next step">
              <span className="label">Before your next {tokenName} trade</span>
              <p className="ink2">
                See what this size is likely to cost in each {tokenName} pool
                right now.
              </p>
              <Link className="btn pri full" href={`/check/${token.mint}`}>
                Check {tokenName} before trading
              </Link>
            </section>
            <Link className="link desk-only" href="/method">
              How these numbers are calculated
            </Link>
          </aside>
        </div>
      </main>
      {/* M6's fixed primary action, in place of the tab bar (DESIGN.md screen map). */}
      <div className="mfoot phone-only stack">
        <Link className="btn pri m full" href={`/check/${token.mint}`}>
          Check {tokenName} before trading
        </Link>
      </div>
    </>
  );
}
