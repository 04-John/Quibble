import { AppShell } from "./AppShell";
import { LoadingPage } from "./LoadingPage";
import { Skel } from "./Skel";
import { SkelCard } from "./SkelCard";
import { SkelHeader } from "./SkelHeader";
import { SkelHero } from "./SkelHero";
import { SkelList } from "./SkelList";
import { SkelPhoneRows } from "./SkelPhoneRows";

/**
 * Screen 20 Wallet report, loading (M14 at phone width): the report's layout in shapes, so nothing
 * jumps when it arrives. The audit itself keeps screen 04, with its live count; this is for page loads.
 */
export function ReportSkeleton() {
  return (
    <AppShell>
      <ReportSkeletonBody />
    </AppShell>
  );
}

/** The report skeleton without the app shell, for a page that already has one (/audit while it decides). */
export function ReportSkeletonBody() {
  return (
    <LoadingPage label="Loading the wallet report">
      <SkelHeader label="Loading the report" />
      <div className="stack gap-[18px] desk-only">
        <SkelHero />
        <div className="grid3 g5">
          <SkelCard />
          <SkelCard />
          <SkelCard />
        </div>
        <SkelList rows={6} figures={[90, 70, 60, 26]} />
      </div>
      <div className="stack gap-[18px] phone-only">
        <section className="hero stack gap-[18px]" aria-hidden="true">
          <Skel w={120} />
          <Skel w={170} h={34} shape="block" />
          <Skel w="100%" h={28} />
          <div className="row between flex-nowrap">
            {[0, 1, 2, 3].map((i) => (
              <Skel key={i} w={52} h={52} shape="round" />
            ))}
          </div>
        </section>
        <div className="row g3 flex-nowrap items-stretch" aria-hidden="true">
          <div className="card stack grow g3">
            <Skel w="60%" h={16} />
            <Skel w="90%" />
          </div>
          <div className="card stack grow g3">
            <Skel w="50%" h={16} />
            <Skel w="90%" />
          </div>
        </div>
        <SkelPhoneRows rows={3} />
      </div>
    </LoadingPage>
  );
}
