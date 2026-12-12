import { AppShell } from "./AppShell";
import { LoadingPage } from "./LoadingPage";
import { Skel } from "./Skel";
import { SkelCard } from "./SkelCard";
import { SkelHeader } from "./SkelHeader";
import { SkelList } from "./SkelList";

/** Screen 23 Pre-trade check, loading: the pool table, with the estimate card and a note beside it. */
export function CheckSkeleton({ bare = false }: { bare?: boolean }) {
  const page = (
      <LoadingPage label="Loading the pre-trade check">
        <SkelHeader label="Checking pools" />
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
