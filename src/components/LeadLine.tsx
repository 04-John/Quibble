/**
 * A page's first line: the plain-language answer to the page's question, before the details
 * (owner, 12 Dec 2026, night). Used on the wallet report, the swap page and the pre-trade check.
 */
export function LeadLine({ children, className = "" }: { children: React.ReactNode; className?: string }) {
  return (
    <p className={`text-[20px] font-semibold leading-[1.35] tracking-[-0.01em] max-w-[860px] max-sm:text-[17px] ${className}`} data-lead="">
      {children}
    </p>
  );
}
