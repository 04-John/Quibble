import type { Metadata } from "next";
import Link from "next/link";
import { PageTransition } from "@/components/PageTransition";
import { PublicShell } from "@/components/PublicShell";

export const metadata: Metadata = { title: "Page not found" };

/** Screen 19 Page not found, responsive (the mobile not-found state). */
export default function NotFound() {
  return (
    <PublicShell>
      <PageTransition>
        <main className="wrap stack g8 pt16 pb16 enter max-sm:pt-3">
          <section className="card dots stack g5 items-start px-10 py-[72px] max-sm:px-5 max-sm:py-12">
            <span className="num-xl ink3">404</span>
            <div className="stack g2 max-w-[520px]">
              <h1 className="h1">There is nothing at this address</h1>
              <p className="lg ink2">The link may be mistyped, or the report it pointed to was never created.</p>
            </div>
            <div className="row g2 max-sm:flex-col max-sm:items-stretch max-sm:self-stretch">
              <Link className="btn pri" href="/">
                Audit a wallet
              </Link>
              <Link className="btn" href="/index">
                Open the index
              </Link>
              <Link className="btn quiet" href="/check">
                Check a trade
              </Link>
            </div>
          </section>
        </main>
      </PageTransition>
    </PublicShell>
  );
}
