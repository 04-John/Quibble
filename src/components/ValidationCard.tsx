import Link from "next/link";
import { validationCounts } from "./validation-data";

/**
 * Screen 10's "How these numbers were checked" (M8 at phone width): the published Phase 5 counts, with
 * any failing property named, and the way to screen 15.
 */
export function ValidationCard() {
  const n = validationCounts();
  return (
    <section className="card row between g6 max-sm:flex-col max-sm:items-stretch max-sm:gap-4" aria-label="How these numbers were checked">
      <div className="stack g2 max-w-[360px]">
        <h2 className="h2">How these numbers were checked</h2>
        <p className="ink2">Every figure comes from public trades anyone can open.</p>
      </div>
      <div className="stack g1">
        <span className="num-md">{n.hand}</span>
        <span className="sm ink2">Hand-calculated swaps reproduced</span>
      </div>
      <div className="stack g1">
        <span className="num-md">{n.properties}</span>
        <span className="sm ink2">Property checks passing</span>
        {n.failing.length > 0 && <span className="sm font-semibold">Fails: {n.failing.join("; ")}</span>}
      </div>
      <Link href="/method/validation" className="btn max-sm:w-full">
        See the validation
      </Link>
    </section>
  );
}
