import Link from "next/link";
import { PRODUCT_NAME } from "@/lib/brand";
import { AddressForm } from "./AddressForm";
import { ConnectButton } from "./ConnectButton";
import { Icon } from "./Icon";
import { PublicShell } from "./PublicShell";
import { SampleHeroSkeleton } from "./SampleHeroCard";
import { SampleReportButton } from "./SampleReportButton";

/** Home hero copy (owner, 12 Dec 2026, night). The name comes from its one constant. */
export const HOME_HEADLINE = "Every swap comes with a receipt you never get.";
export const HOME_SUBLINE = `Paste a Solana wallet. ${PRODUCT_NAME} shows what each swap really cost: the fee, the price impact, and the extra you paid that neither explains.`;

const STEPS = [
  {
    title: "Measure against the trade before yours",
    text: "Each fill is compared with the pool's price just before it, not a one-minute average.",
  },
  {
    title: "Take out what you could not avoid",
    text: "The pool fee and the price impact of your size come out. What is left is the extra cost.",
  },
  {
    title: "Rank you against your peers",
    text: "Similar-sized trades in the same pool, within the same half hour.",
  },
];

/**
 * Screen 01 Home (M1 at phone width): the address form beside the "Costlier swaps" sample's hero card,
 * how the number is made, the index band and the three sample reports (owner, 12 Dec 2026). Every figure
 * comes from a saved audit or the index; a block that cannot be read is left out, never filled in. The
 * blocks come in as `hero` and `after` (`HomeByQuery` passes the live reads); the static shell shown while
 * the query is read has the hero card's skeleton and nothing after.
 */
export function HomeLanding({ hero = <SampleHeroSkeleton />, after = null }: { hero?: React.ReactNode; after?: React.ReactNode }) {
  return (
    <PublicShell white topBar={{ landing: true, actions: <SampleReportButton /> }}>
      <main className="wrap stack pb16 gap-14 pt-10 max-sm:gap-10 max-sm:pt-3">
        <section className="row items-center gap-x-12 gap-y-8 max-sm:gap-y-6">
          <div className="stack enter gap-4 grow basis-[440px] max-w-[520px] max-sm:gap-5">
            <span className="tag self-start max-sm:hidden">Solana execution audit</span>
            <h1 className="display max-sm:text-[27px] max-sm:leading-[1.15] max-sm:tracking-[-0.02em]">
              {HOME_HEADLINE}
            </h1>
            <p className="lg ink2 max-w-[460px] max-sm:text-[15px]">{HOME_SUBLINE}</p>
            <div className="stack gap-4 pt-1 max-sm:gap-2.5 max-sm:pt-0">
              <AddressForm />
              <ConnectButton className="full phone-only" />
              <div className="row g3 max-sm:justify-center">
                <span className="cap ink2">Read-only. Nothing is signed.</span>
                <Link className="link min-h-0 text-[12px] max-sm:hidden" href="/costs">
                  See the index
                </Link>
              </div>
            </div>
          </div>
          <div className="stack grow basis-[340px] items-end">
            {hero}
          </div>
        </section>

        <section id="how" className="stack g6 scroll-mt-20">
          <div className="stack g2">
            <span className="label">How it works</span>
            <h2 className="title">How the number is made</h2>
          </div>
          <div className="grid3 g5 rows">
            {STEPS.map((step, i) => (
              <div key={step.title} className="card stack g3 bg-ground">
                <span className="avatar k size-7 text-[12px]">{i + 1}</span>
                <h3 className="h2">{step.title}</h3>
                <p className="sm ink2">{step.text}</p>
              </div>
            ))}
          </div>
          <Link className="link self-start" href="/method">
            Read the full method
            <Icon name="arrow" size={14} />
          </Link>
        </section>

        {after}
      </main>
    </PublicShell>
  );
}
