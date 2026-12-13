"use client";

import Link from "next/link";
import { useState } from "react";
import { fmtCount, fmtDay, fmtShortTime } from "./format";
import type { TokenItem } from "./index-data";
import { checkHref, fmtLiquidity } from "./pretrade-data";
import { TableRow } from "./TableRow";

/** Rows shown before "Show all". */
const FIRST_TOKENS = 15;
const COLUMNS = "minmax(150px,1.3fr) 130px 112px 64px 92px 104px 110px 104px 104px";
const MIN_WIDTH = 1010;

const liquidity = (t: TokenItem) => (t.liquidityUsd === null ? null : fmtLiquidity(t.liquidityUsd));

const day = (date: string) => fmtDay(Date.parse(`${date}T00:00:00Z`) / 1000).replace(/ \d{4}$/, "");

/**
 * The tracked-tokens table on the execution index (10, M8; owner, 11 Dec 2026): each base token of the
 * tracked pools at its latest day, busiest first, led by the median total cost in bp, then the unexplained
 * median, 90th percentile and share graded C or worse, with its liquidity dated by the snapshot, as drawn
 * (owner, 12 Dec 2026). A table on desktop, a list on the phone. Each row opens the token's pre-trade check
 * (12, M10).
 */
export function TokenTable({ tokens, date }: { tokens: TokenItem[]; date: string }) {
  const [all, setAll] = useState(false);
  const shown = all ? tokens : tokens.slice(0, FIRST_TOKENS);
  const more = tokens.length > shown.length && (
    <button type="button" className="link" onClick={() => setAll(true)}>
      Show all {fmtCount(tokens.length)} tokens
    </button>
  );
  const onDay = (t: TokenItem) => (t.date ? ` · on ${day(t.date)}` : "");
  return (
    <section className="stack g4" aria-label="Tracked tokens">
      <div className="row between g3">
        <h2 className="h1">Tracked tokens</h2>
        <span className="sm ink2">
          {fmtCount(tokens.length)} tokens · busiest first · {day(date)}
        </span>
      </div>
      {tokens.length === 0 && <p className="card sm ink2">No tracked token had trades in the index that day.</p>}

      {tokens.length > 0 && (
        <div className="card flush desk-only">
          <div className="scroll">
            <TableRow columns={COLUMNS} minWidth={MIN_WIDTH} head>
              <span>Token</span>
              <span>Main DEX</span>
              <span className="r">Liquidity</span>
              <span className="r">Pools</span>
              <span className="r">Trades</span>
              <span className="r">Median total</span>
              <span className="r">Unexplained, median</span>
              <span className="r">Unexplained, p90</span>
              <span className="r">C or worse</span>
            </TableRow>
            <div className="rows">
              {shown.map((t) => (
                <TableRow key={t.mint} columns={COLUMNS} minWidth={MIN_WIDTH} href={checkHref(t.mint)}>
                  <span className="stack min-w-0">
                    <span className="h3 truncate" title={t.mint}>
                      {t.name}
                    </span>
                    {t.date && <span className="cap ink2">On {day(t.date)}</span>}
                  </span>
                  <span className="sm truncate">{t.dex}</span>
                  <span className="stack r">
                    <span className="mono sm">{liquidity(t) ?? "Not recorded"}</span>
                    {t.liquidityAt !== null && <span className="cap ink2 whitespace-nowrap">at {fmtShortTime(t.liquidityAt)}</span>}
                  </span>
                  <span className="mono sm r">{fmtCount(t.pools)}</span>
                  <span className="mono sm r">{fmtCount(t.trades)}</span>
                  <span className="mono sm r font-bold">{t.total}</span>
                  <span className="mono sm r">{t.tail.median}</span>
                  <span className="mono sm r">{t.tail.p90}</span>
                  <span className="mono sm r">{t.tail.cOrWorse}</span>
                </TableRow>
              ))}
            </div>
          </div>
          <div className="head row between border-b-0 border-t border-line">
            <span className="sm ink2">
              {fmtCount(shown.length)} of {fmtCount(tokens.length)} tokens. Trades are that day&apos;s medium- and high-confidence trades; liquidity is the tracked pools&apos; reserves at their latest snapshot, UTC.
            </span>
            {more}
          </div>
        </div>
      )}

      {tokens.length > 0 && (
        <div className="stack phone-only">
          <div className="rows">
            {shown.map((t) => (
              <Link key={t.mint} href={checkHref(t.mint)} className="mrow">
                <span className="stack grow min-w-0">
                  <span className="h3 truncate">{t.name}</span>
                  {/* Each part kept whole, so a line breaks only between parts (phone sweep, 13 Dec 2026). */}
                  <span className="cap ink2">
                    {[t.dex, liquidity(t), `${fmtCount(t.pools)} ${t.pools === 1 ? "pool" : "pools"}`, `${fmtCount(t.trades)} trades${onDay(t)}`]
                      .filter((part): part is string => Boolean(part))
                      .map((part, i) => (
                        <span key={i}>
                          {i > 0 && " · "}
                          <span className="whitespace-nowrap">{part}</span>
                        </span>
                      ))}
                  </span>
                </span>
                <span className="stack r">
                  <span className="sm font-bold">{t.total}</span>
                  <span className="cap ink2 whitespace-nowrap">p90 {t.tail.p90}</span>
                </span>
              </Link>
            ))}
          </div>
          <span className="cap ink2">Median total cost, then the 90th percentile of the unexplained part. Liquidity is the tracked pools&apos; reserves at their latest snapshot.</span>
          {more}
        </div>
      )}
    </section>
  );
}
