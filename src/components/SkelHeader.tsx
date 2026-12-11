import { Skel } from "./Skel";
import { SwapLoader } from "./SwapLoader";

/**
 * The header row of a page skeleton: the muted line and title as shapes, and the two-bar loader with a
 * short label. At phone width it is the mobile header (M14, M15): smaller shapes and the loader alone.
 */
export function SkelHeader({ label }: { label: string }) {
  return (
    <div className="row g3 flex-nowrap">
      <div className="stack grow g3 desk-only">
        <Skel w={170} />
        <Skel w={260} h={24} shape="block" />
      </div>
      <div className="stack grow g3 phone-only">
        <Skel w={130} />
        <Skel w={150} h={22} shape="block" />
      </div>
      <span className="desk-only">
        <SwapLoader label={label} />
      </span>
      <span className="phone-only">
        <SwapLoader />
      </span>
    </div>
  );
}
