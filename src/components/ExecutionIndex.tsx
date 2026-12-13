import type { IndexResponse } from "@/types/api";
import { fmtCount, fmtDay } from "./format";
import { allRow, fmtBp, fmtShare, groupCount, groupItems, type IndexGroup, latestDate, NOT_RECORDED, type Tail, tailOf, tokenItems, totalTrades } from "./index-data";
import { TokenTable } from "./TokenTable";
import { ValidationCard } from "./ValidationCard";
import { DataCredit } from "./DataCredit";

const unix = (date: string) => Date.parse(`${date}T00:00:00Z`) / 1000;
const day = (date: string) => fmtDay(unix(date)).replace(/ \d{4}$/, "");

/** The index's title and subtitle (owner, 12 Dec 2026). */
const TITLE = "What swaps on Solana's long tail really cost";
const SUBTITLE = "Total cost per trade, and the part that fees and trade size don't explain.";

const GROUPS: { type: IndexGroup; title: string; note: string }[] = [
  { type: "dex", title: "By DEX", note: "Each DEX's tracked pools, medium- and high-confidence trades only." },
  { type: "tier", title: "By liquidity tier", note: "The tracked pools in three activity tiers, chosen by trades and volume, not by reserve." },
  { type: "size", title: "By trade size", note: "By the trade's size in USD, lower edge included." },
];

/** The unexplained part beside a median total: its median, 90th percentile and share graded C or worse. */
function TailLine({ tail }: { tail: Tail }) {
  return (
    <span className="cap ink2">
      {/* Each part kept whole, so "worse" never ends up alone on a line (phone sweep, 13 Dec 2026). */}
      <span className="whitespace-nowrap">Unexplained: median {tail.median}</span> · <span className="whitespace-nowrap">p90 {tail.p90}</span> ·{" "}
      <span className="whitespace-nowrap">{tail.cOrWorse} graded C or worse</span>
    </span>
  );
}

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
            <div className="row between g2">
              <span>
                {i.label} <span className="cap ink3">· {fmtCount(i.trades)} trades</span>
              </span>
              <span className="mono font-bold">{i.total}</span>
            </div>
            {i.trades > 0 && (
              <span className="bar">
                <i style={{ width: `${i.width}%` }} />
              </span>
            )}
            {i.tail && <TailLine tail={i.tail} />}
          </div>
        ))}
        {items.length === 0 && <p className="sm ink2">No trades in this group that day.</p>}
      </div>
      <p className="sm ink2">Median total cost per group. {note}</p>
    </section>
  );
}

/**
 * Screen 10 Execution index (M8 at phone width) from `GET /api/index` (SPEC 4.9; owner, 11 Dec 2026):
 * the latest day's median total cost in bp over every tracked pool, with the unexplained part's median,
 * 90th percentile and share graded C or worse beside it; trades, pools and the high-confidence share; then
 * by DEX, liquidity tier and trade size, and the tracked tokens, each with the trades behind it. Daily
 * medians are never combined across days. Last, the published validation counts and the way to 15.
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
  const headline = fmtBp(all?.medianTotalPct ?? null) ?? NOT_RECORDED;
  const tail = all ? tailOf(all) : null;
  const pools = all?.pools ?? null;
  const high = fmtShare(all?.highShare ?? null) ?? NOT_RECORDED;
  const range = `${day(index.range.from)} to ${day(index.range.to)}`;
  const dexes = groupCount(index, "dex", date);
  const tiers = groupCount(index, "tier", date);
  const across = `Fee, impact and anything beyond, across ${fmtCount(all?.tradeCount ?? 0)} trades in every tracked pool on ${day(date)}.`;
  return (
    <main className="wrap stack g10 pt16 pb16 enter max-sm:gap-4 max-sm:pt-2">
      <div className="stack g3 desk-only">
        <span className="label">Execution index · {fmtDay(unix(date))} · updated daily</span>
        <h1 className="title max-w-[760px]">{TITLE}</h1>
        <p className="ink2 max-w-[760px]">{SUBTITLE}</p>
      </div>

      <section className="split g6 end desk-only" aria-label="Headline">
        <div className="side stack g2">
          <span className="label">01 / Median total cost</span>
          <span className="num-xl !text-[88px] !leading-[88px]">{headline}</span>
          <p className="ink2">{across}</p>
          {tail && <TailLine tail={tail} />}
        </div>
        <div className="main card flush grid3">
          <div className="stat stack g2">
            <span className="label">02 / Trades</span>
            <span className="num-lg">{fmtCount(totalTrades(index))}</span>
            <span className="sm ink2">Analysed from {range}</span>
          </div>
          <div className="stat stack g2">
            <span className="label">03 / Pools</span>
            <span className="num-lg">{pools === null ? NOT_RECORDED : fmtCount(pools)}</span>
            <span className="sm ink2">
              With trades on {day(date)}: {dexes} DEXes, {tiers} liquidity tiers
            </span>
          </div>
          <div className="stat stack g2">
            <span className="label">04 / High confidence</span>
            <span className="num-lg">{high}</span>
            <span className="sm ink2">Of every trade collected on {day(date)}</span>
          </div>
        </div>
      </section>

      <div className="stack g2 phone-only">
        <span className="label">Median total cost, {day(date)}</span>
        <span className="num-xl !text-[64px] !leading-[68px]">{headline}</span>
        <h1 className="h2">{TITLE}</h1>
        <p className="ink2">{SUBTITLE}</p>
        <p className="sm ink2">{across}</p>
        {tail && <TailLine tail={tail} />}
      </div>
      <div className="card stack px-4 py-1 phone-only">
        <div className="kv">
          <span>Trades, {range}</span>
          <i />
          <span>{fmtCount(totalTrades(index))}</span>
        </div>
        <div className="kv">
          <span>Pools tracked</span>
          <i />
          <span>{pools === null ? NOT_RECORDED : fmtCount(pools)}</span>
        </div>
        <div className="kv">
          <span>High confidence</span>
          <i />
          <span>{high}</span>
        </div>
      </div>

      <div className="grid3 g6 max-sm:gap-3">
        {GROUPS.map((g, i) => (
          <GroupCard key={g.type} index={index} date={date} {...g} no={`0${i + 5} / ${day(date)}`} />
        ))}
      </div>
      <DataCredit />

      <TokenTable tokens={tokenItems(index, date)} date={date} />

      <ValidationCard />
    </main>
  );
}
