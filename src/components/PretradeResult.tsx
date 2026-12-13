import Link from "next/link";
import type { PretradeResponse } from "@/types/api";
import { fmtCount, fmtDayTime, shortAddress } from "./format";
import { BandChart } from "./BandChart";
import { PageHeader } from "./PageHeader";
import { PoolCards } from "./PoolCards";
import { PoolTable } from "./PoolTable";
import { PretradeForm } from "./PretradeForm";
import { PretradeHeadline } from "./PretradeHeadline";
import { TokenFactsStrip } from "./TokenFactsStrip";
import { bandBars, fmtLiquidity, poolRows, readLines, scaleMax } from "./pretrade-data";
import { DataCredit } from "./DataCredit";
import { LeadLine } from "./LeadLine";
import { pretradeLead } from "./leads";

/**
 * Screen 12 Pre-trade check, result (M10 at phone width), from `GET /api/pretrade` (SPEC 4.9; owner,
 * 12 Dec 2026): the side and size, the likely cost in the cheapest pool, "How to read this" when one of
 * its templates holds, each pool's likely cost, and the token's total cost by trade size. The Jupiter
 * hand-off (13) is behind its flag and not shown.
 */
export function PretradeResult({ res }: { res: PretradeResponse }) {
  const name = res.symbol ?? shortAddress(res.mint);
  const rows = poolRows(res.pools);
  const scale = scaleMax(res.pools);
  const lines = readLines(res.pools);
  const liq = res.liquidity;
  const fetched = res.source === "fetched";
  const one = res.pools.length === 1;
  const word = one ? "pool" : "pools";
  // A token quibble does not track (any-token pre-trade): its pools and trades were fetched on request.
  // A tracked token with thin coverage (SPEC 4.9 "Thin coverage"): its tracked pools, then pools fetched on
  // request; the liquidity figure stays the tracked pools' own, so it says so.
  const tracked = res.pools.filter((p) => !p.fetched).length;
  const onRequest = res.pools.length - tracked;
  const fetchTime = res.fetchedAt === null ? "" : ` at ${fmtDayTime(res.fetchedAt)}`;
  const pools = fetched
    ? `Not tracked: ${fmtCount(res.pools.length)} ${word} and ${one ? "its" : "their"} last 24 hours of trades fetched${fetchTime}`
    : `${fmtCount(tracked)} tracked ${tracked === 1 ? "pool" : "pools"}${onRequest > 0 ? ` and ${fmtCount(onRequest)} fetched on request${fetchTime}` : ""}`;
  const liqWhere = !fetched && onRequest > 0 ? ` in the tracked ${tracked === 1 ? "pool" : "pools"}` : "";
  const lead = pretradeLead(res, name);
  const read = lines.length > 0 && (
    <section className="main card stack g3" aria-label="How to read this">
      <span className="label">How to read this</span>
      {lines.map((l) => (
        <p key={l} className="lg">
          {l}
        </p>
      ))}
    </section>
  );
  return (
    <main className="wrap stack g10 pt10 pb16 enter max-sm:gap-4 max-sm:pt-2">
      <div className="stack g2">
        <Link href="/check" className="link desk-only">
          All tokens
        </Link>
        <div className="row between end g4">
          <PageHeader label={`Pre-trade check · mint ${shortAddress(res.mint)}`} title={name} />
          <div className="desk-only">
            <PretradeForm key={res.sizeUsd} mint={res.mint} sizeUsd={res.sizeUsd} side={res.side} />
          </div>
        </div>
        {lead && <LeadLine className="pt-1">{lead}</LeadLine>}
        <span className="sm ink2">
          {pools}
          {/* A fetched token's liquidity is read at the fetch, whose time the line already gives. */}
          {liq && ` · ${fmtLiquidity(liq.reserveUsd)} liquidity${liqWhere}${fetched ? "" : ` at ${fmtDayTime(liq.snapshotAt)}`}`}
        </span>
      </div>

      <div className="phone-only">
        <PretradeForm mint={res.mint} sizeUsd={res.sizeUsd} side={res.side} phone />
      </div>

      <div className={read ? "split g6 end" : "stack"}>
        <div className={read ? "side" : undefined}>
          <PretradeHeadline res={res} name={name} />
        </div>
        {read}
      </div>

      {res.tokenFacts && <TokenFactsStrip facts={res.tokenFacts} />}

      <PoolTable rows={rows} scale={scale} asOf={fmtDayTime(res.asOf)} />
      <PoolCards rows={rows} scale={scale} />
      <DataCredit />

      <div className="split g6">
        {/* A fetched token has no 7-day index history, so no chart rather than "Not enough similar trades". */}
        {fetched ? <span className="main" /> : <BandChart bars={bandBars(res.bands)} name={name} />}
        <aside className="side card stack g3 self-start">
          <span className="label">After you trade</span>
          <p className="ink2">
            Come back and audit your wallet. The swap you just made will be measured the same way, so you can see how the estimate held up.
          </p>
          <Link href="/audit" className="link">
            Audit a wallet
          </Link>
        </aside>
      </div>
    </main>
  );
}
