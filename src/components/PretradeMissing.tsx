import Link from "next/link";
import { PageHeader } from "./PageHeader";
import { shortAddress } from "./format";

/**
 * Screen 12 when there is nothing to show: the token has no tracked pool (the route's 404), or the check
 * could not be read. Only tracked tokens can be checked; nothing is fetched on request.
 */
export function PretradeMissing({ mint, kind }: { mint: string; kind: "not_found" | "error" }) {
  return (
    <main className="wrap stack g6 pt10 pb16 enter max-sm:pt-2">
      <Link href="/check" className="link desk-only">
        All tokens
      </Link>
      <PageHeader label={`Pre-trade check · mint ${shortAddress(mint)}`} title={kind === "not_found" ? "Not a tracked token" : "The check could not be run"} />
      <section className="card stack g3 items-start">
        {kind === "not_found" ? (
          <>
            <p className="lg">quibble does not track a pool for this token.</p>
            <p className="ink2">
              Only tracked tokens can be checked: the estimate comes from the trades quibble collects in each token&apos;s pools.
            </p>
          </>
        ) : (
          <p className="lg">Try again in a minute.</p>
        )}
        <div className="row g4">
          <Link href="/check" className="link">
            Pick a tracked token
          </Link>
          <Link href="/costs" className="link">
            See every tracked token in the index
          </Link>
        </div>
      </section>
    </main>
  );
}
