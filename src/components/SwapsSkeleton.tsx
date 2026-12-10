import { AppShell } from "./AppShell";
import { LoadingPage } from "./LoadingPage";
import { Skel } from "./Skel";
import { SkelHeader } from "./SkelHeader";
import { SkelList } from "./SkelList";
import { SkelPhoneRows } from "./SkelPhoneRows";

/** M15 Swaps, loading: the filter pills and the swap rows in shapes (the list card on wider screens). */
export function SwapsSkeleton() {
  return (
    <AppShell>
      <LoadingPage label="Loading the swaps">
        <SkelHeader label="Loading the swaps" />
        <div className="stack desk-only">
          <SkelList rows={6} figures={[90, 70, 60, 26]} />
        </div>
        <div className="stack gap-[18px] phone-only">
          <div className="row g2" aria-hidden="true">
            <Skel w={70} h={38} />
            <Skel w={110} h={38} />
            <Skel w={90} h={38} />
          </div>
          <SkelPhoneRows rows={7} />
        </div>
      </LoadingPage>
    </AppShell>
  );
}
