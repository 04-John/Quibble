"use client";

import Form from "next/form";
import { useRouter } from "next/navigation";
import { useId } from "react";
import { isSolanaAddress } from "./address";

/**
 * The wallet address form on screens 01 and 02. A valid address goes straight to its audit
 * (`/wallet/[address]`). Anything else submits to `/?wallet=…`, where the page shows the invalid
 * address state (02). Without JavaScript the form still works: the page checks the address and
 * redirects. `invalid` marks the input and points it at the message the caller renders as `children`.
 */
export function AddressForm({
  action = "/",
  defaultValue,
  invalid = false,
  visibleLabel = false,
  errorId,
  children,
}: {
  /** Where an address the browser could not accept is sent: the home page (02), or /audit's start page. */
  action?: "/" | "/audit";
  defaultValue?: string;
  invalid?: boolean;
  visibleLabel?: boolean;
  errorId?: string;
  children?: React.ReactNode;
}) {
  const router = useRouter();
  const inputId = useId();

  function onSubmit(e: React.FormEvent<HTMLFormElement>) {
    const text = String(new FormData(e.currentTarget).get("wallet") ?? "").trim();
    if (!isSolanaAddress(text)) return; // let the form navigate to /?wallet=… for state 02
    e.preventDefault();
    router.push(`/wallet/${text}`);
  }

  return (
    <Form action={action} onSubmit={onSubmit} className="stack g2">
      <label htmlFor={inputId} className={visibleLabel ? "label" : "sr-only"}>
        Solana wallet address
      </label>
      <div className="row g2 max-sm:flex-col max-sm:items-stretch">
        <div className="grow min-w-[240px] max-sm:min-w-0">
          <input
            key={defaultValue}
            id={inputId}
            name="wallet"
            className={`input ${invalid ? "bad" : ""} ${visibleLabel ? "" : "bg-ground"}`}
            type="text"
            placeholder="Solana wallet address"
            defaultValue={defaultValue}
            required
            autoComplete="off"
            autoCapitalize="off"
            autoCorrect="off"
            spellCheck={false}
            aria-invalid={invalid || undefined}
            aria-describedby={invalid ? errorId : undefined}
          />
        </div>
        <button type="submit" className="btn pri big max-sm:w-full">
          Audit wallet
        </button>
      </div>
      {children}
    </Form>
  );
}
