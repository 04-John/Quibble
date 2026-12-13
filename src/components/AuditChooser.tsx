"use client";

import { useWallet } from "@solana/wallet-adapter-react";
import { useRouter } from "next/navigation";
import { useEffect, useSyncExternalStore } from "react";
import { auditTarget, readLastWallet } from "./last-wallet";
import { ReportSkeletonBody } from "./ReportSkeleton";

const noSubscribe = () => () => {};

/**
 * /audit's choice, made in the browser where the last report and the connected wallet are known: go to
 * that report, or show the start page (`children`). A report skeleton stands in until the browser has
 * decided, so the page is never blank and the start page never flashes before a redirect.
 */
export function AuditChooser({ fresh, children }: { fresh: boolean; children?: React.ReactNode }) {
  const router = useRouter();
  const { publicKey } = useWallet();
  // False on the server and in the first client render, true after: storage is read only in the browser.
  const mounted = useSyncExternalStore(noSubscribe, () => true, () => false);
  const target = mounted ? auditTarget({ fresh, last: readLastWallet(), connected: publicKey?.toBase58() ?? null }) : null;
  useEffect(() => {
    if (target) router.replace(target);
  }, [target, router]);
  const start = fresh || (mounted && target === null);
  return (
    <>
      {!start && <ReportSkeletonBody />}
      <div className={start ? undefined : "hidden"} data-audit-start="">
        {children}
      </div>
    </>
  );
}
