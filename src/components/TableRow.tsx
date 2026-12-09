import Link from "next/link";

/**
 * A table row inside a flush card (`.tr`): a CSS grid with the columns given, 50px tall (36px for the
 * header row), divided by a 1px line. Links rows go somewhere; `dim` fades a low-confidence row (never
 * hide it), `selected` washes it yellow. Wrap rows in `.scroll` so wide tables scroll inside their card.
 */
export function TableRow({
  columns,
  minWidth,
  href,
  head = false,
  dim = false,
  selected = false,
  label,
  className = "",
  children,
}: {
  columns: string;
  minWidth?: number;
  href?: string;
  head?: boolean;
  dim?: boolean;
  selected?: boolean;
  label?: string;
  className?: string;
  children: React.ReactNode;
}) {
  const cls = `tr ${head ? "th ink2" : ""} ${dim ? "dim" : ""} ${selected ? "sel" : ""} ${className}`;
  const style = { gridTemplateColumns: columns, minWidth };
  if (href) {
    return (
      <Link className={cls} style={style} href={href} aria-label={label}>
        {children}
      </Link>
    );
  }
  return (
    <div className={cls} style={style}>
      {children}
    </div>
  );
}
