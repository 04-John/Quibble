import { AppShell } from "./AppShell";
import { LoadingPage } from "./LoadingPage";
import { Skel } from "./Skel";
import { SkelCard } from "./SkelCard";
import { SkelHeader } from "./SkelHeader";
import { SkelList } from "./SkelList";

/**
 * Screen 21 Swap evidence, loading: the cost split card and peer table, with the verdict and next step
 * beside them. `bare` leaves out the app shell, for a page that is already inside it.
 */
export function SwapSkeleton({ bare = false }: { bare?: boolean }) {
  const page = (
    <LoadingPage label="Loading the swap evidence">
      <SkelHeader label="Loading this swap" />
      <div className="split g6">
        <div className="main stack g6">
          <div className="card stack g5" aria-hidden="true">
            <Skel w="40%" h={14} />
            <Skel w="100%" h={20} />
            <Skel w="88%" />
            <Skel w="80%" />
            <Skel w="72%" />
          </div>
          <SkelList rows={5} figures={[80, 70, 60]} />
        </div>
        <aside className="side stack g6">
          <div className="hero stack g4" aria-hidden="true">
            <Skel w="40%" />
            <Skel w="96%" />
            <Skel w="90%" />
            <Skel w="70%" />
          </div>
          <SkelCard lines={["92%", "78%"]} />
        </aside>
      </div>
    </LoadingPage>
  );
  return bare ? page : <AppShell tabs={false}>{page}</AppShell>;
}
