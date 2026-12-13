import { redirect } from "next/navigation";
import { Suspense } from "react";
import { isSolanaAddress } from "@/components/address";
import { AppShell } from "@/components/AppShell";
import { AuditChooser } from "@/components/AuditChooser";
import { AuditStart } from "@/components/AuditStart";
import { ReportSkeleton } from "@/components/ReportSkeleton";

type Props = { searchParams: Promise<Record<string, string | string[] | undefined>> };
const one = (v: string | string[] | undefined) => (Array.isArray(v) ? v[0] : v);

async function Entry({ searchParams }: Props) {
  const q = await searchParams;
  const text = one(q.wallet)?.trim() ?? "";
  // The form's no-JavaScript path: a valid address goes to its report, anything else is shown as rejected.
  if (text !== "" && isSolanaAddress(text)) redirect(`/wallet/${text}`);
  const invalid = text === "" ? null : text;
  return (
    <AuditChooser fresh={invalid !== null || one(q.new) !== undefined}>
      <AuditStart invalid={invalid} />
    </AuditChooser>
  );
}

/**
 * `/audit` (owner, 13 Dec 2026): the menu's "Audit". The last wallet report this browser opened, else the
 * connected wallet's report, else the in-app start page; `?new=1` always shows the start page. It never
 * starts an audit itself: a report opens the normal way, at `/wallet/[address]`.
 */
export default function AuditPage(props: Props) {
  return (
    <Suspense fallback={<ReportSkeleton />}>
      <AppShell>
        <Entry searchParams={props.searchParams} />
      </AppShell>
    </Suspense>
  );
}
