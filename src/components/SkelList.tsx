import { Skel } from "./Skel";
import { SkelRow } from "./SkelRow";

const TITLES = ["34%", "31%", "28%"];
const SUBS = ["20%", "24%"];

/** A list card as a skeleton: a head row with its title and filter, then `rows` rows with `figures`. */
export function SkelList({ rows, figures }: { rows: number; figures: number[] }) {
  return (
    <section className="card flush" aria-hidden="true">
      <div className="head row between">
        <Skel w={160} h={14} />
        <Skel w={200} h={30} className="max-sm:hidden" />
      </div>
      {Array.from({ length: rows }, (_, i) => (
        <SkelRow key={i} titleWidth={TITLES[i % 3]} subWidth={SUBS[i % 2]} figures={figures} />
      ))}
    </section>
  );
}
