import Link from "next/link";
import { PRODUCT_NAME } from "@/lib/brand";
import { PageHeader } from "./PageHeader";
import { shortAddress } from "./format";

/** The non-result outcomes of `/check/[mint]` (`src/app/check/[mint]/pretrade-read.ts`). */
export type MissingRead = { kind: "not_found"; message: string | null } | { kind: "busy"; message: string | null } | { kind: "error" };

const NO_POOL = "No pool for this token was found on Solana.";

/**
 * Screen 12 when there is nothing to show. With any-token pre-trade off (`anyToken` false): the token has
 * no tracked pool (the route's 404), so only tracked tokens can be checked; or the check could not be read.
 * With it on: no pool for the token on Solana (404), or the route's own sentence when new token checks are
 * limited for now (429, 503).
 */
export function PretradeMissing({ mint, read, anyToken = false }: { mint: string; read: MissingRead; anyToken?: boolean }) {
  const title =
    read.kind === "not_found" ? (anyToken ? "No pool found" : "Not a tracked token") : read.kind === "busy" ? "Not checked yet" : "The check could not be run";
  return (
    <main className="wrap stack g6 pt10 pb16 enter max-sm:pt-2">
      <Link href="/check" className="link desk-only">
        All tokens
      </Link>
      <PageHeader label={`Pre-trade check · mint ${shortAddress(mint)}`} title={title} />
      <section className="card stack g3 items-start">
        {read.kind === "not_found" && !anyToken && (
          <>
            <p className="lg">{PRODUCT_NAME} does not track a pool for this token.</p>
            <p className="ink2">
              Only tracked tokens can be checked: the estimate comes from the trades {PRODUCT_NAME} collects in each token&apos;s pools.
            </p>
          </>
        )}
        {read.kind === "not_found" && anyToken && <p className="lg">{read.message ?? NO_POOL}</p>}
        {read.kind === "busy" && <p className="lg">{read.message ?? "Try again in a minute."}</p>}
        {read.kind === "error" && <p className="lg">Try again in a minute.</p>}
        <div className="row g4">
          <Link href="/check" className="link">
            {anyToken ? "Pick another token" : "Pick a tracked token"}
          </Link>
          <Link href="/costs" className="link">
            See every tracked token in the index
          </Link>
        </div>
      </section>
    </main>
  );
}
