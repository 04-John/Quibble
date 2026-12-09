import { Skel } from "./Skel";

/** A skeleton list row (`.skrow`): avatar, two lines, then the trailing figures, in a flush card. */
export function SkelRow({ titleWidth = "32%", figures = [90, 70, 60, 26] }: { titleWidth?: string; figures?: number[] }) {
  return (
    <div className="skrow" aria-hidden="true">
      <Skel w={36} h={36} shape="round" />
      <span className="stack grow g2">
        <Skel w={titleWidth} />
        <Skel w="22%" h={9} />
      </span>
      {figures.map((w, i) => (
        <Skel key={i} w={w} />
      ))}
    </div>
  );
}
