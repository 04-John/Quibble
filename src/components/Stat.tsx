/** One figure of a flush stat strip (`.stat`): its label, the figure, and what the figure counts. */
export function Stat({ label, children, note }: { label: string; children: React.ReactNode; note: string }) {
  return (
    <div className="stat stack g2 max-sm:border-l-0 max-sm:border-t max-sm:border-line max-sm:first:border-t-0">
      <span className="label">{label}</span>
      <span className="num-lg">{children}</span>
      <span className="sm ink2">{note}</span>
    </div>
  );
}
