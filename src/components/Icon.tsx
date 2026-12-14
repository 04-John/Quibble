// Icons drawn in design/screens, one name each. 24-unit grid unless the screen drew them on 16 or 14.

const PATHS = {
  audit: { box: 24, w: 2, el: <><circle cx="11" cy="11" r="7" /><path d="M16.5 16.5L21 21" /></> },
  index: { box: 24, w: 2, el: <path d="M5 20v-8M12 20V5M19 20v-5" /> },
  check: { box: 24, w: 2, el: <><circle cx="12" cy="12" r="8" /><path d="M12 8v4l3 2" /></> },
  method: { box: 24, w: 2, el: <><path d="M6 4h9l4 4v12H6z" /><path d="M9 12h6M9 16h6" /></> },
  docs: { box: 24, w: 2, el: <><path d="M5 5a2 2 0 012-2h11v15H7a2 2 0 00-2 2z" /><path d="M5 20a2 2 0 002 1h11M9 7h6" /></> },
  list: { box: 24, w: 2.2, el: <path d="M5 7h14M5 12h14M5 17h9" /> },
  share: { box: 24, w: 2.2, el: <path d="M12 4v11M8 8l4-4 4 4M5 14v5h14v-5" /> },
  download: { box: 24, w: 2.2, el: <path d="M12 4v11M8 11l4 4 4-4M5 19h14" /> },
  wallet: { box: 24, w: 2.2, el: <><path d="M4 8h14a2 2 0 012 2v8a2 2 0 01-2 2H6a2 2 0 01-2-2z" /><path d="M4 8V6a2 2 0 012-2h10M16 14h.5" /></> },
  tick: { box: 24, w: 2.6, el: <path d="M20 6L9 17l-5-5" /> },
  arrow: { box: 24, w: 2.4, el: <path d="M5 12h14M13 6l6 6-6 6" /> },
  close: { box: 16, w: 1.5, el: <path d="M3.5 3.5l9 9M12.5 3.5l-9 9" /> },
  info: { box: 16, w: 1.5, el: <><circle cx="8" cy="8" r="6.5" /><path d="M8 4.5v4M8 11v.2" /></> },
  warning: { box: 16, w: 1.5, el: <><path d="M8 2.2L14.5 13.5h-13z" /><path d="M8 6.5v3.4M8 11.6v.2" /></> },
  chevron: { box: 14, w: 1.5, el: <path d="M5 2.5l4.5 4.5L5 11.5" /> },
} as const;

export type IconName = keyof typeof PATHS;

/** One icon from the drawn screens, in the current text colour. Decorative: give the control a label. */
export function Icon({ name, size = 20, className }: { name: IconName; size?: number; className?: string }) {
  const p = PATHS[name];
  return (
    <svg
      aria-hidden="true"
      width={size}
      height={size}
      viewBox={`0 0 ${p.box} ${p.box}`}
      fill="none"
      stroke="currentColor"
      strokeWidth={p.w}
      strokeLinecap="round"
      strokeLinejoin="round"
      className={className}
    >
      {p.el}
    </svg>
  );
}
