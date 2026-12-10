import { Skel } from "./Skel";

/**
 * A skeleton list row (`.skrow`): avatar, two lines, then the trailing figures, in a flush card. At
 * phone width only the first figure stays, as in a phone row.
 */
export function SkelRow({ titleWidth = "32%", subWidth = "22%", figures = [90, 70, 60, 26] }: { titleWidth?: string; subWidth?: string; figures?: number[] }) {
  return (
    <div className="skrow" aria-hidden="true">
      <Skel w={36} h={36} shape="round" />
      <span className="stack grow g2">
        <Skel w={titleWidth} />
        <Skel w={subWidth} h={9} />
      </span>
      {figures.map((w, i) => (
        <Skel key={i} w={w} className={i > 0 ? "max-sm:hidden" : ""} />
      ))}
    </div>
  );
}
