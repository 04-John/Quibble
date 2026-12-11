import type { IndexResponse } from "@/types/api";
import { fmtCount, fmtDay, fmtSignedPct } from "./format";
import { allRow, groupItems, type IndexGroup, latestDate, totalTrades } from "./index-data";

const unix = (date: string) => Date.parse(`${date}T00:00:00Z`) / 1000;
const day = (date: string) => fmtDay(unix(date)).replace(/ \d{4}$/, "");

const GROUPS: { type: IndexGroup; title: string; note: string }[] = [
  { type: "dex", title: "By DEX", note: "Each DEX's tracked pools, medium- and high-confidence trades only." },
  { type: "tier", title: "By liquidity tier", note: "The tracked pools in three activity tiers, chosen by trades and volume, not by reserve." },
  { type: "size", title: "By trade size", note: "By the trade's size in USD, lower edge included." },
];

function GroupCard({ index, date, type, title, note, no }: { index: IndexResponse; date: string; type: IndexGroup; title: string; note: string; no: string }) {
  const items = groupItems(index, type, date);
  return (
    <section className="card stack g5" aria-label={title}>
      <div className="row between">
        <h2 className="h2">{title}</h2>
        <span className="label">{no}</span>
      </div>
      <div className="stack g4">
        {items.map((i) => (
          <div key={i.value} className="stack g2">
            <div className="row between">
              <span>
                {i.label} <span className="cap ink3">· {fmtCount(i.trades)} trades</span>
              </span>
              <span className="mono">{i.text}</span>
            </div>
            <span className="bar">
              <i style={{ width: `${i.width}%` }} />
            </span>
          </div>
        ))}
        {items.length === 0 && <p className="sm ink2">No trades in this group that day.</p>}
      </div>
      <p className="sm ink2">{note}</p>
    </section>
  );
}

/**
 * Screen 10 Execution index (M8 at phone width) from `GET /api/index` (SPEC 4.9): the latest day's
 * median unexplained cost over every tracked pool, then by DEX, liquidity tier and trade size, each
 * with the number of trades behind it. Daily medians are never combined across days.
 */
export function ExecutionIndex({ index }: { index: IndexResponse }) {
  const date = latestDate(index);
  if (!date) {
    return (
      <main className="wrap stack g6 pt16 pb16 enter">
        <h1 className="title">Execution index</h1>
        <p className="ink2">The index has no days yet. It is built once a day from the tracked pools&apos; trades.</p>
      </main>
    );
  }
  const all = allRow(index, date);
  const median = all?.medianUnexplainedPct ?? null;
  const headline = median === null ? "Not enough trades" : fmtSignedPct(median);
  const range = `${day(index.range.from)} to ${day(index.range.to)}`;
  return (
    <main className="wrap stack g10 pt16 pb16 enter max-sm:gap-4 max-sm:pt-2">
      <div className="stack g3 desk-only">
        <span className="label">Execution index · {fmtDay(unix(date))} · updated daily</span>
        <h1 className="title max-w-[760px]">What long-tail swaps on Solana cost beyond fees and size</h1>
      </div>

      <section className="split g6 end desk-only" aria-label="Headline">
        <div className="side stack g2">
          <span className="label">01 / Median unexplained cost</span>
          <span className="num-xl !text-[88px] !leading-[88px]">{headline}</span>
          <p className="ink2">
            Across {fmtCount(all?.tradeCount ?? 0)} trades in every tracked pool on {day(date)}.
          </p>
        </div>
        <div className="main card flush grid2">
          <div className="stat stack g2">
            <span className="label">02 / Trades</span>
            <span className="num-lg">{fmtCount(totalTrades(index))}</span>
            <span className="sm ink2">Analysed from {range}</span>
          </div>
          <div className="stat stack g2">
            <span className="label">03 / Days</span>
            <span className="num-lg">{fmtCount(index.rows.filter((r) => r.groupType === "all").length)}</span>
            <span className="sm ink2">Each figure is one UTC day&apos;s median</span>
          </div>
        </div>
      </section>

      <div className="stack g2 phone-only">
        <span className="label">Median unexplained cost, {day(date)}</span>
        <span className="num-xl !text-[64px] !leading-[68px]">{headline}</span>
        <p className="ink2">What long-tail swaps on Solana cost beyond fees and size.</p>
      </div>
      <div className="card stack px-4 py-1 phone-only">
        <div className="kv">
          <span>Trades on {day(date)}</span>
          <i />
          <span>{fmtCount(all?.tradeCount ?? 0)}</span>
        </div>
        <div className="kv">
          <span>Trades, {range}</span>
          <i />
          <span>{fmtCount(totalTrades(index))}</span>
        </div>
      </div>

      <div className="grid3 g6 max-sm:gap-3">
        {GROUPS.map((g, i) => (
          <GroupCard key={g.type} index={index} date={date} {...g} no={`0${i + 4} / ${day(date)}`} />
        ))}
      </div>
    </main>
  );
}
