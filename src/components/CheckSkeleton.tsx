import { AppShell } from "./AppShell";
import { LoadingPage } from "./LoadingPage";
import { Skel } from "./Skel";
import { SkelCard } from "./SkelCard";
import { SkelHeader } from "./SkelHeader";
import { SkelList } from "./SkelList";

/** Shown while an untracked token's trades are fetched (owner, 12 Dec 2026, late night; behind anyTokenPretrade). */
export const FETCHING_TEXT = "Fetching this token's recent trades, about 10 seconds the first time";

/**
 * Screen 23 Pre-trade check, loading: the pool table, with the estimate card and a note beside it. With
 * `fetching` (a token known not to be tracked, any-token pre-trade on), one line says why it takes longer.
 */
export function CheckSkeleton({ bare = false, fetching = false }: { bare?: boolean; fetching?: boolean }) {
  const page = (
      <LoadingPage label={fetching ? FETCHING_TEXT : "Loading the pre-trade check"}>
        <SkelHeader label={fetching ? "Fetching trades" : "Checking pools"} />
        {fetching && (
          <p className="lg" role="status" data-fetching="">
            {FETCHING_TEXT}
          </p>
        )}
        <div className="split g6">
          <div className="main stack g6">
            <SkelList rows={6} figures={[90, 90, 70, 80]} />
          </div>
          <aside className="side stack g6">
            <div className="hero stack g4" aria-hidden="true">
              <Skel w="50%" />
              <Skel w={150} h={34} shape="block" />
              <Skel w="90%" />
              <Skel w="100%" h={44} shape="block" />
            </div>
            <SkelCard />
          </aside>
        </div>
      </LoadingPage>
  );
  return bare ? page : <AppShell tabs={false}>{page}</AppShell>;
}
