import { base58Decode } from "@/lib/base58";

/**
 * True when `text` is a Solana address: base58 that decodes to exactly 32 bytes (screen 02 says
 * "32 to 44 letters and numbers, with no dashes or spaces"). Surrounding spaces are ignored.
 */
export function isSolanaAddress(text: string): boolean {
  const t = text.trim();
  if (t.length < 32 || t.length > 44) return false;
  try {
    base58Decode(t, 32);
    return true;
  } catch {
    return false;
  }
}
