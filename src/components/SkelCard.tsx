import { Skel } from "./Skel";

/** A card as a skeleton: a title line, then text lines at the widths given, with a block for a chart. */
export function SkelCard({ lines = ["92%", "78%", "60%"], chart = false }: { lines?: string[]; chart?: boolean }) {
  return (
    <div className="card stack g4" aria-hidden="true">
      <Skel w="45%" h={14} />
      {chart && <Skel w="100%" h={150} shape="block" />}
      {lines.map((w, i) => (
        <Skel key={i} w={w} />
      ))}
    </div>
  );
}
