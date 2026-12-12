import Link from "next/link";
import { AddressForm } from "./AddressForm";
import { ConnectButton } from "./ConnectButton";
import { Icon } from "./Icon";
import { PageTransition } from "./PageTransition";
import { PublicShell } from "./PublicShell";

const STEPS = [
  {
    title: "Measure against the trade before yours",
    text: "Each fill is compared with the pool's price just before it, not a one-minute average.",
  },
  {
    title: "Take out what you could not avoid",
    text: "The pool fee and the price impact of your size come out. What is left is the unexplained cost.",
  },
  {
    title: "Rank you against your peers",
    text: "Similar-sized trades in the same pool, within the same half hour.",
  },
];

/**
 * Screen 01 Home (M1 at phone width): the address form and how the number is made. The sample report
 * card, the index headline and the sample reports join once real saved audits and index figures exist
 * (hard rule 2: no placeholder figures).
 */
export function HomeLanding() {
  return (
    <PublicShell white topBar={{ landing: true }}>
      <PageTransition>
        <main className="wrap stack pb16 gap-14 pt-10 max-sm:gap-10 max-sm:pt-3">
          <section className="stack enter gap-4 max-w-[520px] max-sm:gap-5">
            <span className="tag self-start max-sm:hidden">Solana execution audit</span>
            <h1 className="display max-sm:text-[27px] max-sm:leading-[1.15] max-sm:tracking-[-0.02em]">
              See what your swaps really cost.
            </h1>
            <p className="lg ink2 max-w-[440px] max-sm:hidden">
              Paste a Solana wallet. We measure every swap against the trade just before it, take out the fee and your
              size, and show what is left.
            </p>
            <p className="ink2 sm:hidden">Paste a Solana wallet. We take out the fee and your size, and show what is left.</p>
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
        </main>
      </PageTransition>
    </PublicShell>
  );
}
