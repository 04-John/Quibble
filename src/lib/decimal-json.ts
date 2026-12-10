import Decimal from "decimal.js";
import { D } from "../engine/decimal";

/**
 * Decimals in a value made JSON-safe and exact (continuation jobs, owner, 10 Dec 2026): each one
 * becomes `{ $d: "<its exact string>" }`, everything else is kept. `decodeDecimals` reverses it with
 * the engine's Decimal configuration. Decimal's own toJSON would give a bare string, losing the type.
 */
export function encodeDecimals(value: unknown): unknown {
  if (value instanceof D || value instanceof Decimal) return { $d: value.toString() };
  if (Array.isArray(value)) return value.map(encodeDecimals);
  if (value && typeof value === "object") return Object.fromEntries(Object.entries(value).map(([k, v]) => [k, encodeDecimals(v)]));
  return value;
}

/** The inverse of `encodeDecimals`: every `{ $d }` marker (an object with that one key) becomes the engine's Decimal. */
export function decodeDecimals(value: unknown): unknown {
  if (Array.isArray(value)) return value.map(decodeDecimals);
  if (value && typeof value === "object") {
    const keys = Object.keys(value);
    if (keys.length === 1 && keys[0] === "$d" && typeof (value as { $d: unknown }).$d === "string") return new D((value as { $d: string }).$d);
    return Object.fromEntries(Object.entries(value).map(([k, v]) => [k, decodeDecimals(v)]));
  }
  return value;
}
