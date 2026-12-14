"use client";

import type { AuditResponse } from "@/types/api";
import { Dialog } from "./Dialog";
import { ReceiptPaper } from "./Receipt";
import { receiptData, receiptXIntent } from "./receipt-data";

// The receipt's monospace (globals.css @font-face), the same files the PNG route draws with; a browser fetches
// them only when a receipt is on screen.
const RECEIPT_FONT_STACK = `"Receipt Mono", ui-monospace, monospace`;

/**
 * "Get your receipt" (owner, 14 Dec 2026; flag `receiptCard`): the receipt prints, sliding down out of a slot
 * (about 1.2 s, transform only; reduced motion shows it at once), with Download PNG (the same receipt from
 * `/r/[address]/receipt.png`) and Share on X (the owner's sentence and the /r/ link).
 */
export function ReceiptDialog({ audit, open, onClose }: { audit: AuditResponse; open: boolean; onClose: () => void }) {
  if (!open) return null;
  const data = receiptData(audit);
  return (
    <Dialog open={open} onClose={onClose} title="Your swap receipt" className="receipt-modal max-w-[640px]">
      <div className="pad stack g4">
        <div className="receipt-printer" data-receipt="">
          <span className="receipt-slot" aria-hidden="true" />
          <div className="receipt-chute">
            <div className="receipt-out">
              <ReceiptPaper data={data} logo="/logo/quibble-logo-light.svg" font={RECEIPT_FONT_STACK} fixed={false} />
            </div>
          </div>
        </div>
        <div className="receipt-actions row g2 max-sm:flex-col">
          <a className="btn pri grow justify-center max-sm:w-full" href={`/r/${audit.wallet}/receipt.png`} download>
            Download PNG
          </a>
          <a className="btn grow justify-center max-sm:w-full" href={receiptXIntent(audit.wallet)} target="_blank" rel="noopener noreferrer">
            Share on X
          </a>
        </div>
      </div>
    </Dialog>
  );
}
