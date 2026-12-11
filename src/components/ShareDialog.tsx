"use client";

import Link from "next/link";
import { useEffect, useRef, useState, useSyncExternalStore } from "react";
import type { AuditResponse } from "@/types/api";
import { Dialog } from "./Dialog";
import { Icon } from "./Icon";
import { ShareCard } from "./ShareCard";

/**
 * 08 Share report (M7 at phone width, where the dialog is a sheet): the report card, the link with
 * Copy link (reads "Copied"), Open the shared view (09). Download as an image appears once its route
 * exists (`imageHref`); the Blink row stays out while its feature flag is off.
 */
export function ShareDialog({
  audit,
  open,
  onClose,
  imageHref,
}: {
  audit: AuditResponse;
  open: boolean;
  onClose: () => void;
  imageHref?: string;
}) {
  const sharedPath = `/r/${audit.wallet}`;
  const origin = useSyncExternalStore(
    () => () => {},
    () => window.location.origin,
    () => "",
  );
  const [copied, setCopied] = useState(false);
  const input = useRef<HTMLInputElement>(null);
  useEffect(() => {
    if (!copied) return;
    const t = setTimeout(() => setCopied(false), 2000);
    return () => clearTimeout(t);
  }, [copied]);

  const url = `${origin}${sharedPath}`;
  const copy = async () => {
    try {
      await navigator.clipboard.writeText(url);
      setCopied(true);
    } catch {
      // No clipboard permission: select the link so it can be copied by hand.
      input.current?.select();
    }
  };
  const copyLabel = copied ? "Copied" : "Copy link";

  return (
    <Dialog open={open} onClose={onClose} title="Share this report" wide>
      <div className="pad stack g4">
        <ShareCard audit={audit} />
        <div className="stack g2 desk-only">
          <label className="label" htmlFor="share-url">
            Link to this report
          </label>
          <div className="row g2 flex-nowrap">
            <input ref={input} id="share-url" className="input grow h-11 text-[13px]" type="text" value={url} readOnly onFocus={(e) => e.currentTarget.select()} />
            <button type="button" className="btn pri" onClick={copy} aria-live="polite">
              {copyLabel}
            </button>
          </div>
        </div>
        <div className="stack g2 phone-only">
          <button type="button" className="btn pri m full" onClick={copy} aria-live="polite">
            {copyLabel}
          </button>
          {imageHref && (
            <a className="btn m full" href={imageHref} download>
              Save as an image
            </a>
          )}
          <Link className="btn m full" href={sharedPath}>
            Open the shared view
          </Link>
          <button type="button" className="btn quiet m full" onClick={onClose}>
            Close
          </button>
        </div>
      </div>
      <div className="rows desk-only border-t border-line">
        <Link className="opt" href={sharedPath}>
          <span className="grow stack">
            <span className="h3">Open the shared view</span>
            <span className="cap ink2">What someone sees when they open your link</span>
          </span>
          <Icon name="chevron" size={14} />
        </Link>
        {imageHref && (
          <a className="opt" href={imageHref} download>
            <span className="grow stack">
              <span className="h3">Download as an image</span>
              <span className="cap ink2">The card above, 1200 by 630</span>
            </span>
            <Icon name="download" size={14} />
          </a>
        )}
      </div>
      <p className="pad sm ink3 border-t border-line max-sm:border-0 max-sm:pt-0 max-sm:text-center max-sm:text-[12px]">
        A wallet address is public. Anyone with the link can see this report.
      </p>
    </Dialog>
  );
}
