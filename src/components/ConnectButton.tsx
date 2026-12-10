"use client";

import { Icon } from "./Icon";
import { useConnect } from "./ConnectProvider";

/** "Connect wallet": a pill in the menus, or a round icon button in the mobile header. Opens screen 03. */
export function ConnectButton({
  variant = "pill",
  primary = false,
  label = "Connect wallet",
  className = "",
}: {
  variant?: "pill" | "icon";
  primary?: boolean;
  label?: string;
  className?: string;
}) {
  const { open } = useConnect();
  if (variant === "icon") {
    return (
      <button type="button" className={`ico bg-soft ${className}`} onClick={open} aria-label="Connect wallet">
        <Icon name="wallet" />
      </button>
    );
  }
  return (
    <button type="button" className={`btn ${primary ? "pri" : ""} ${className}`} onClick={open}>
      {label}
    </button>
  );
}
