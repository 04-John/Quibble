import Decimal from "decimal.js";
// Display formats (DESIGN.md, Voice): percentages to two decimals; USD to the cent below $100 and to
// the dollar above; addresses as the first four and last four characters. Formatting only: the
// figures arrive already computed by the engine.

/** Two decimals, with zero always "0.00", never "-0.00" (owner, 10 Dec 2026). */
export function fixed2(value: string): string {
  return value === "-0.00" ? "0.00" : value;
}

/** 1.2345 -> "1.23%"; -0.0027 -> "0.00%". Percent units in, as everywhere in the engine. */
export function fmtPct(pct: number): string {
  return `${fixed2(pct.toFixed(2))}%`;
}

/** Signed, as in a swap row: 1.28 -> "+1.28%", -0.02 -> "−0.02%" (true minus sign), zero "0.00%". */
export function fmtSignedPct(pct: number): string {
  const text = fmtPct(Math.abs(pct));
  if (text === "0.00%") return text;
  return `${pct > 0 ? "+" : "\u2212"}${text}`;
}

/** 0.5304 -> "$0.53"; 1234.5 -> "$1,235". Negative values keep their sign before the dollar sign. */
export function fmtUsd(usd: number): string {
  const abs = Math.abs(usd);
  const digits = abs < 100 ? 2 : 0;
  const text = abs.toLocaleString("en-US", { minimumFractionDigits: digits, maximumFractionDigits: digits });
  return `${usd < 0 ? "-" : ""}$${text}`;
}

/** A base58 address or signature as "7xKp…9fQz". */
export function shortAddress(address: string): string {
  return address.length <= 10 ? address : `${address.slice(0, 4)}…${address.slice(-4)}`;
}

const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];

/** UNIX seconds -> "3 Nov 2026", in UTC so every visitor sees the same day. */
export function fmtDay(unix: number): string {
  const d = new Date(unix * 1000);
  return `${d.getUTCDate()} ${MONTHS[d.getUTCMonth()]} ${d.getUTCFullYear()}`;
}

/** UNIX seconds -> "3 Dec 2026, 08:14 UTC". */
export function fmtDayTime(unix: number): string {
  const d = new Date(unix * 1000);
  const hh = String(d.getUTCHours()).padStart(2, "0");
  const mm = String(d.getUTCMinutes()).padStart(2, "0");
  return `${fmtDay(unix)}, ${hh}:${mm} UTC`;
}

/** UNIX seconds -> "24 Nov 16:03" (UTC), for a row of swaps inside one 30-day window. */
export function fmtShortTime(unix: number): string {
  const d = new Date(unix * 1000);
  const hh = String(d.getUTCHours()).padStart(2, "0");
  const mm = String(d.getUTCMinutes()).padStart(2, "0");
  return `${d.getUTCDate()} ${MONTHS[d.getUTCMonth()]} ${hh}:${mm}`;
}

/** A peer rank (share of peers who did better, percent units) as a whole number out of 100: 27.78 -> "28". */
export function fmtRank(rank: number): string {
  return String(Math.round(rank));
}

/** Seconds as "00:42" or "1:05:00" past an hour. */
export function fmtClock(seconds: number): string {
  const s = Math.max(0, Math.ceil(seconds));
  const mm = String(Math.floor((s % 3600) / 60)).padStart(2, "0");
  const ss = String(s % 60).padStart(2, "0");
  return s >= 3600 ? `${Math.floor(s / 3600)}:${mm}:${ss}` : `${mm}:${ss}`;
}

/** A count with thousands separators: 113182 -> "113,182". */
export function fmtCount(n: number): string {
  return n.toLocaleString("en-US");
}

/** A round USD edge, compact: 1000000 -> "$1M", 100000 -> "$100k", 250 -> "$250". */
export function fmtUsdShort(usd: number): string {
  if (usd >= 1_000_000) return `$${usd / 1_000_000}M`;
  if (usd >= 1_000) return `$${usd / 1_000}k`;
  return `$${usd}`;
}

/** A USD amount with a true minus sign, never "-$0.00": -0.12 -> "−$0.12", 0.004 -> "$0.00". */
export function fmtUsdSigned(usd: number): string {
  return usd < 0 && fmtUsd(-usd) !== "$0.00" ? `−${fmtUsd(-usd)}` : fmtUsd(Math.abs(usd) < 0.005 ? 0 : usd);
}

/** Percent units in, basis points out: 0.237 -> "23.7 bp"; never "−0.0 bp"; a true minus sign. Null when not recorded. */
export function fmtBp(pct: number | null): string | null {
  if (pct === null) return null;
  const text = new Decimal(pct).times(100).toFixed(1);
  if (text === "-0.0") return "0.0 bp";
  return text.startsWith("-") ? `−${text.slice(1)} bp` : `${text} bp`;
}
