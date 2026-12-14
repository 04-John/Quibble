"use client";

import { useState } from "react";
import type { AuditResponse } from "@/types/api";
import { ReceiptDialog } from "./ReceiptDialog";

/** "Get your receipt" (owner, 14 Dec 2026): opens the printed receipt. Rendered only while `receiptCard` is on. */
export function ReceiptButton({ audit, className = "btn" }: { audit: AuditResponse; className?: string }) {
  const [open, setOpen] = useState(false);
  return (
    <>
      <button type="button" className={className} onClick={() => setOpen(true)} data-receipt-button="">
        Get your receipt
      </button>
      <ReceiptDialog audit={audit} open={open} onClose={() => setOpen(false)} />
    </>
  );
}
