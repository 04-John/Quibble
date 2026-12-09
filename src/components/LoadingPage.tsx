import { Suspense } from "react";
import { SwapBars } from "./SwapBars";

/**
 * The frame every page skeleton sits in: the two top bars keep crossing until the page arrives. The
 * skeleton inside puts a two-bar loader and a short label in its header row. The menu, logo and
 * footer around it are real, never skeletons.
 */
export function LoadingPage({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <main className="wrap stack enter gap-[18px] pt10 pb16" aria-busy="true" aria-label={label}>
      <Suspense fallback={null}>
        <SwapBars loading />
      </Suspense>
      {children}
    </main>
  );
}
