import { Skel } from "./Skel";

const TITLES = ["55%", "49%", "43%"];
const SUBS = ["34%", "39%"];

/** Phone list rows (`.mrow`) as a skeleton (M14, M15): avatar, two lines, one figure. */
export function SkelPhoneRows({ rows }: { rows: number }) {
  return (
    <div aria-hidden="true">
      {Array.from({ length: rows }, (_, i) => (
        <div key={i} className="mrow">
          <Skel w={36} h={36} shape="round" />
          <span className="stack grow g2">
            <Skel w={TITLES[i % 3]} />
            <Skel w={SUBS[i % 2]} h={9} />
          </span>
          <Skel w={54} />
        </div>
      ))}
    </div>
  );
}
