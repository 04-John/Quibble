import Link from "next/link";
import type { Metadata } from "next";
import { AppShell } from "@/components/AppShell";
import { Confidence } from "@/components/Confidence";
import { CostBar } from "@/components/CostBar";
import { Grade } from "@/components/Grade";
import { dexName } from "@/components/dex-names";
import { fmtCount, fmtDay, fmtPct, fmtUsd, fmtUsdShort } from "@/components/format";
import { methodData } from "@/components/method-data";
import { CANDLE_MAX_FEE_PCT, HIGH_MAX_AGE_SECONDS, MIN_RECENT_TRADES, RECENT_WINDOW_SECONDS } from "@/engine/confidence";
import { GRADE_BANDS } from "@/engine/grade";
import { MIN_FIT_TRADES, WIDE_WINDOW_SECONDS } from "@/engine/impact";
import { MIN_PEERS, PEER_WINDOW_SECONDS, WIDE_PEER_WINDOW_SECONDS } from "@/engine/peers";
import { MAX_AGE_SECONDS, OVERSIZE_FACTOR, WINDOW_SECONDS } from "@/engine/reference";

export const metadata: Metadata = { title: "Method" };

// Screen 14 Method (M12 at phone width), wording from SPEC 4. Rule figures come from the engine's own
// constants and data figures from the repo's records (method-data.ts), so none is typed here.

const SECTIONS = [
  ["ref", "Reference price"],
  ["parts", "The three parts"],
  ["peers", "Peer rank"],
  ["conf", "Confidence"],
  ["grade", "Grades"],
  ["pools", "Pools"],
  ["limits", "Limits"],
] as const;

const num = (i: number) => String(i + 1).padStart(2, "0");
const hours = (s: number) => s / 3600;
const minutes = (s: number) => s / 60;
const dayOf = (iso: string) => fmtDay(Math.floor(Date.parse(iso) / 1000));
// "23.0 trades per unique trader in 24 hours (pool record 2026-…)" -> without the record's timestamp.
const plainReason = (r: string) => {
  const t = r.replace(/\s*\(pool record [^)]*\)$/, "");
  return t.charAt(0).toUpperCase() + t.slice(1);
};

function Section({ i, children }: { i: number; children: React.ReactNode }) {
  const [id, title] = SECTIONS[i];
  return (
    <section id={id} className="stack g4 scroll-mt-6">
      <span className="num-md ink3">{num(i)}</span>
      <h2 className="h1">{title}</h2>
      {children}
    </section>
  );
}

export default function MethodPage() {
  const { coverage, pools, example } = methodData();
  const window6 = hours(WINDOW_SECONDS);
  const window24 = hours(WIDE_WINDOW_SECONDS);
  const above = example.side === "buy" ? "above" : "below";

  return (
    <AppShell>
      <main className="wrap stack g10 pt24 pb16 enter max-sm:gap-6 max-sm:pt-3">
        <div className="stack pagehead phone-only">
          <span className="label">How it works</span>
          <span className="h2">Method</span>
        </div>

        <section className="stack g4 max-w-[720px] max-sm:gap-2">
          <span className="label desk-only">Method</span>
          <h1 className="title max-sm:font-sans max-sm:text-base max-sm:tracking-normal">How every number is made</h1>
          <p className="lg ink2 max-sm:text-[14.5px]">
            Each swap is measured against the pool&apos;s price just before it. The pool fee and the expected price
            impact of the trade&apos;s size are taken out. What remains is the unexplained cost.
          </p>
        </section>

        <div className="stack g4 phone-only">
          <div className="card bg-ground cap leading-5">total = fee + expected impact + unexplained</div>
          <div className="stack">
            <div className="step">
              <b>1</b>
              <span className="grow">
                <span className="h3">Reference price</span>
                <br />
                <span className="sm ink2">The last trade in the same pool before yours, under {MAX_AGE_SECONDS} seconds old.</span>
              </span>
            </div>
            <div className="step">
              <b>2</b>
              <span className="grow">
                <span className="h3">Take out fee and impact</span>
                <br />
                <span className="sm ink2">The pool&apos;s fee, and what a trade of your size normally moves that pool.</span>
              </span>
            </div>
            <div className="step">
              <b>3</b>
              <span className="grow">
                <span className="h3">Rank against peers</span>
                <br />
                <span className="sm ink2">
                  Same pool, same side, within {minutes(PEER_WINDOW_SECONDS)} minutes, half to double your size.
                </span>
              </span>
            </div>
            <div className="step">
              <b>4</b>
              <span className="grow">
                <span className="h3">Say how sure we are</span>
                <br />
                <span className="sm ink2">A swap with no reliable reference is shown as &ldquo;Not judged&rdquo;.</span>
              </span>
            </div>
          </div>
        </div>

        <div className="split g10">
          <nav className="side stack desk-only sticky top-6 self-start" style={{ flex: "0 1 220px" }} aria-label="On this page">
            <span className="label pb-2">On this page</span>
            {SECTIONS.map(([id, title], i) => (
              <a key={id} className="kv" href={`#${id}`}>
                <span>{title}</span>
                <i />
                <span>{num(i)}</span>
              </a>
            ))}
            <Link href="/method/validation" className="btn full mt-4">
              See the validation
            </Link>
          </nav>

          <div className="main stack g10 max-w-[760px] max-sm:gap-8">
            <Section i={0}>
              <p className="ink2">
                The reference is the most recent trade in the same pool from an earlier block, no more than{" "}
                {MAX_AGE_SECONDS} seconds old, with the pool fee taken out: a buy fills above the pool&apos;s price and a
                sell below it. A trade more than {OVERSIZE_FACTOR} times the pool&apos;s usual size is passed over, as it
                moved the price itself. If no trade qualifies, the close of the last one-second candle is used, again no
                more than {MAX_AGE_SECONDS} seconds old. We never use the candle that contains your own trade. With no
                recent price at all, the swap is shown as &ldquo;Not judged: no recent price&rdquo;.
              </p>
            </Section>
            <hr className="hair" />

            <Section i={1}>
              <div className="card bg-ground sm">
                total cost = (fill price − reference price) ÷ reference price
                <br />
                total cost = pool fee + expected impact + unexplained
              </div>
              <div className="stack">
                <div className="kv">
                  <span>
                    <span className="sw k-fee" />
                    Pool fee
                  </span>
                  <i />
                  <span>Read from the pool record, its name or the chain</span>
                </div>
                <div className="kv">
                  <span>
                    <span className="sw k-imp" />
                    Expected impact
                  </span>
                  <i />
                  <span>Fitted from the pool&apos;s last {window6} hours</span>
                </div>
                <div className="kv">
                  <span className="text-ink">
                    <span className="sw k-un" />
                    Unexplained
                  </span>
                  <i />
                  <span>What remains</span>
                </div>
              </div>
              <p className="ink2">
                Expected impact comes from a straight line of cost against size, fitted to the pool&apos;s own trades in
                the {window6} hours before the swap. It uses the median of the trades&apos; slopes, so a few unusual
                trades do not bend it, and it is never negative. It needs at least {MIN_FIT_TRADES} usable trades; with
                fewer, the line is fitted over {window24} hours, and failing that a simple two-token pool is estimated
                from its reserves. Each of these is marked on the swap.
              </p>
              <div className="card stack g3">
                <span className="label">Worked example · hand-checked swap {example.id}</span>
                <CostBar feePct={example.parts.fee} impactPct={example.parts.impact} unexplainedPct={example.parts.unexplained} size="list" />
                <p className="ink2">
                  A {fmtUsd(example.sizeUsd)} {example.side} in the {example.poolName} pool filled {example.total}%{" "}
                  {above} the reference. The pool fee is {example.feeIsLowerBound ? "at least " : ""}
                  {example.fee}%{example.feeIsLowerBound ? ", as this pool's fee can rise with trading," : ""} and a trade
                  of that size normally moves this pool {example.impact}%. The unexplained cost is {example.total} −{" "}
                  {example.fee} − {example.impact} = {example.unexplained}%.
                </p>
                <span className="row g3">
                  <Grade grade={example.grade as "A" | "B" | "C" | "D" | "F"} />
                  <Confidence level={example.confidence as "high" | "medium" | "low"} />
                  {example.feeIsLowerBound && <span className="cap ink2">The fee is a lower bound</span>}
                </span>
                <a className="sm font-semibold underline" href={`https://solscan.io/tx/${example.txHash}`} target="_blank" rel="noopener">
                  See the transaction on Solscan
                </a>
              </div>
            </Section>
            <hr className="hair" />

            <Section i={2}>
              <p className="ink2">
                Your swap is compared with other trades in the same pool, on the same side, within{" "}
                {minutes(PEER_WINDOW_SECONDS)} minutes before or after, between half and double your size. The rank is
                the share of those peers who paid less. At least {MIN_PEERS} peers are needed; with fewer, the window
                widens to {hours(WIDE_PEER_WINDOW_SECONDS)} hours either side, and if there are still too few the swap
                shows no rank. A wallet&apos;s rank is the median of its swaps&apos; ranks.
              </p>
            </Section>
            <hr className="hair" />

            <Section i={3}>
              <div className="card flush">
                <div className="tr grid-cols-[120px_1fr] py-3 max-sm:grid-cols-1 max-sm:gap-1">
                  <Confidence level="high" label="High" />
                  <span className="ink2">
                    Reference from a trade no more than {HIGH_MAX_AGE_SECONDS} seconds old, and impact fitted from{" "}
                    {MIN_FIT_TRADES} or more trades in {window6} hours. Counted in totals.
                  </span>
                </div>
                <div className="tr grid-cols-[120px_1fr] py-3 max-sm:grid-cols-1 max-sm:gap-1">
                  <Confidence level="medium" label="Medium" />
                  <span className="ink2">
                    Reference up to {MAX_AGE_SECONDS} seconds old or from a one-second candle; impact fitted over{" "}
                    {window24} hours or estimated from reserves; a fee that is only a lower bound; or a block whose trade
                    order could not be read. Counted in totals, and marked.
                  </span>
                </div>
                <div className="tr grid-cols-[120px_1fr] py-3 max-sm:grid-cols-1 max-sm:gap-1">
                  <Confidence level="low" label="Low" />
                  <span className="ink2">
                    No recent price; a minute candle; a one-second candle in a pool with a fee above{" "}
                    {fmtPct(CANDLE_MAX_FEE_PCT.toNumber())}; an unknown pool fee; no impact estimate; or fewer than{" "}
                    {MIN_RECENT_TRADES} trades in the pool in the {minutes(RECENT_WINDOW_SECONDS)} minutes before. Shown
                    as &ldquo;Not judged&rdquo; with the reason, and left out of totals and grades.
                  </span>
                </div>
              </div>
              <p className="ink2">
                How often a trade can be judged: on {dayOf(coverage.day)}, all {fmtCount(coverage.trades)} trades stored
                in the {coverage.pools} tracked pools were judged this way, from stored trades alone.{" "}
                {fmtPct(coverage.judgedPct)} could be judged, high or medium. Most of the rest had no earlier trade within{" "}
                {MAX_AGE_SECONDS} seconds; an audit fetches a one-second candle for those, which this count leaves out.
              </p>
              <div className="card flush scroll">
                <div className="tr th ink2 grid-cols-[1fr_1.4fr_0.7fr_1fr_0.9fr] min-w-[460px]">
                  <span>Tier</span>
                  <span>24-hour volume</span>
                  <span className="r">Pools</span>
                  <span className="r">Trades</span>
                  <span className="r">Judged</span>
                </div>
                {coverage.tiers.map((t) => (
                  <div key={t.tier} className="tr grid-cols-[1fr_1.4fr_0.7fr_1fr_0.9fr] min-w-[460px]">
                    <span className="h3">Tier {t.tier}</span>
                    <span className="ink2">
                      {t.volMax === null ? `${fmtUsdShort(t.volMin)} and over` : `${fmtUsdShort(t.volMin)} to ${fmtUsdShort(t.volMax)}`}
                    </span>
                    <span className="r mono">{t.pools}</span>
                    <span className="r mono">{fmtCount(t.trades)}</span>
                    <span className="r mono font-semibold">{fmtPct(t.judgedPct)}</span>
                  </div>
                ))}
              </div>
            </Section>
            <hr className="hair" />

            <Section i={4}>
              <p className="ink2">
                A grade is set on the unexplained cost only, so a large trade in a thin pool is not marked down for costs
                it could not avoid. A negative unexplained cost is an A. A routed swap is graded on its legs&apos;
                unexplained cost together, divided by what went in, and only when every leg is judged.
              </p>
              <div className="row g5 max-sm:gap-3">
                {GRADE_BANDS.map((b, i) => (
                  <span key={b.grade} className="row g2 max-sm:gap-1">
                    <Grade grade={b.grade} />
                    <span className="mono sm">
                      {b.upTo ? `≤ ${fmtPct(b.upTo.toNumber())}` : `above ${fmtPct(GRADE_BANDS[i - 1].upTo!.toNumber())}`}
                    </span>
                  </span>
                ))}
              </div>
              <p className="sm ink2">These bands are provisional and will be checked against the collected trades.</p>
            </Section>
            <hr className="hair" />

            <Section i={5}>
              <p className="ink2">
                Peer groups, impact fits and the index use {pools.total} pools whose trades are collected every{" "}
                {pools.rules.pollMinutes} minutes. They were chosen on {dayOf(pools.chosenAt)} from CoinGecko&apos;s
                list of Solana pools, in three tiers by 24-hour trading volume. A pool had to be at least{" "}
                {pools.rules.minAgeDays} days old, trade at least {fmtCount(pools.rules.minTx24h)} times a day, and sit
                on a DEX whose pool fee can be read ({pools.rules.feePathDexes.map(dexName).join(", ")}); no DEX fills
                more than {Math.round(pools.rules.dexShare * 100)}% of a tier. {pools.additions.pools} more
                were added on {dayOf(pools.additions.approved_at)}.
              </p>
              <p className="ink2">
                The index leads with what trades cost in total. The unexplained part is close to zero at the median by
                design, because expected impact is fitted to each pool&apos;s typical trade, so the index shows how far
                the costly tail reaches instead: the 90th percentile of unexplained cost and the share of trades graded C
                or worse.
              </p>
              <div className="row g2">
                {pools.byDex.map(([dex, n]) => (
                  <span key={dex} className="tag">
                    {dexName(dex)} · {n}
                  </span>
                ))}
              </div>
              <div className="card stack g3">
                <span className="h3">Left out when the list was chosen</span>
                <div className="stack">
                  {pools.excluded.map(([reason, n]) => (
                    <div key={reason} className="kv">
                      <span>{reason.charAt(0).toUpperCase() + reason.slice(1)}</span>
                      <i />
                      <span>{fmtCount(n)}</span>
                    </div>
                  ))}
                </div>
                <span className="sm ink2">
                  The imitation pairs and the pools with implausible trading among them:
                </span>
                <div className="stack">
                  {pools.quality.map((q) => (
                    <div key={q.name + q.dex} className="kv">
                      <span>
                        {q.name} · {dexName(q.dex)}
                      </span>
                      <i />
                      <span className="text-right">{plainReason(q.reason)}</span>
                    </div>
                  ))}
                </div>
              </div>
            </Section>
            <hr className="hair" />

<<<<<<< HEAD
            <Section i={6}>
              <ul className="stack g2 ink2 list-disc pl-5">
                <li>A prior trade&apos;s price stands in for the pool&apos;s mid price. It is close to it, not the same.</li>
                <li>
                  The fitted impact line assumes cost grows in proportion to size, which simplifies pools with concentrated
                  liquidity.
                </li>
                <li>A routed swap is judged leg by leg. Whether the route itself was the best one is not judged.</li>
                <li>
                  Priority fees and tips are network fees, outside the unexplained cost. A swap&apos;s evidence page shows
                  them on their own.
                </li>
              </ul>
            </Section>
            <Link href="/method/validation" className="btn self-start phone-only">
              See the validation
            </Link>
=======
              <Section i={5}>
                <p className="ink2">
                  Peer groups, impact fits and the index use {pools.total} pools whose trades are collected every{" "}
                  {pools.rules.pollMinutes} minutes. They were chosen on {dayOf(pools.chosenAt)} from CoinGecko&apos;s
                  list of Solana pools, in three tiers by 24-hour trading volume. A pool had to be at least{" "}
                  {pools.rules.minAgeDays} days old, trade at least {fmtCount(pools.rules.minTx24h)} times a day, and sit
                  on a DEX whose pool fee can be read ({pools.rules.feePathDexes.map(dexName).join(", ")}); no DEX fills
                  more than {Math.round(pools.rules.dexShare * 100)}% of a tier. {pools.additions.pools} more
                  were added on {dayOf(pools.additions.approved_at)}.
                </p>
                <p className="ink2">
                  The index leads with what trades cost in total. The unexplained part is close to zero at the median by
                  design, because expected impact is fitted to each pool&apos;s typical trade, so the index shows how far
                  the costly tail reaches instead: the 90th percentile of unexplained cost and the share of trades graded C
                  or worse.
                </p>
                <div className="row g2">
                  {pools.byDex.map(([dex, n]) => (
                    <span key={dex} className="tag">
                      {dexName(dex)} · {n}
                    </span>
                  ))}
                </div>
                <div className="card stack g3">
                  <span className="h3">Left out when the list was chosen</span>
                  <div className="stack">
                    {pools.excluded.map(([reason, n]) => (
                      <div key={reason} className="kv">
                        <span>{reason.charAt(0).toUpperCase() + reason.slice(1)}</span>
                        <i />
                        <span>{fmtCount(n)}</span>
                      </div>
                    ))}
                  </div>
                  <span className="sm ink2">
                    The imitation pairs and the pools with implausible trading among them:
                  </span>
                  <div className="stack">
                    {pools.quality.map((q) => (
                      <div key={q.name + q.dex} className="kv">
                        <span>
                          {q.name} · {dexName(q.dex)}
                        </span>
                        <i />
                        <span className="text-right">{plainReason(q.reason)}</span>
                      </div>
                    ))}
                  </div>
                </div>
              </Section>
              <hr className="hair" />

              <Section i={6}>
                <ul className="stack g2 ink2 list-disc pl-5">
                  <li>A prior trade&apos;s price stands in for the pool&apos;s mid price. It is close to it, not the same.</li>
                  <li>
                    The fitted impact line assumes cost grows in proportion to size, which simplifies pools with concentrated
                    liquidity.
                  </li>
                  <li>A routed swap is judged leg by leg. Whether the route itself was the best one is not judged.</li>
                  <li>
                    Priority fees and tips are network fees, outside the unexplained cost. This version does not show
                    them.
                  </li>
                </ul>
              </Section>
              <Link href="/method/validation" className="btn self-start phone-only">
                See the validation
              </Link>
            </div>
>>>>>>> origin/lane-a
          </div>
        </div>
      </main>
    </AppShell>
  );
}
