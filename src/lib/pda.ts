// Solana program-derived addresses, without a Solana library: SHA-256 over the seeds, the bump, the
// program id and "ProgramDerivedAddress", keeping the first result that is not an ed25519 point
// (the rule the runtime's find_program_address applies).
import { createHash } from "node:crypto";
import { base58Decode, base58Encode } from "./base58";

// BigInt literals need ES2020; the project's target is older.
const N = (x: number | string) => BigInt(x);
const P = N(2) ** N(255) - N(19);
const D = (N(-121665) * inverse(N(121666))) % P;

function mod(a: bigint): bigint {
  const r = a % P;
  return r < N(0) ? r + P : r;
}

function pow(b: bigint, e: bigint): bigint {
  let r = N(1);
  let x = mod(b);
  while (e > N(0)) {
    if (e & N(1)) r = (r * x) % P;
    x = (x * x) % P;
    e >>= N(1);
  }
  return r;
}

function inverse(a: bigint): bigint {
  return pow(a, P - N(2));
}

/** True when the 32 bytes decode to a point on the ed25519 curve (RFC 8032, 5.1.3). */
export function isOnCurve(bytes: Uint8Array): boolean {
  if (bytes.length !== 32) return false;
  const le = Uint8Array.from(bytes);
  const sign = (le[31] & 0x80) !== 0;
  le[31] &= 0x7f;
  let y = N(0);
  for (let i = 31; i >= 0; i--) y = (y << N(8)) | BigInt(le[i]);
  if (y >= P) return false;
  const y2 = mod(y * y);
  const u = mod(y2 - N(1));
  const v = mod(D * y2 + N(1));
  // x = u v^3 (u v^7)^((p − 5) / 8)
  let x = mod(u * pow(v, N(3)) * pow(mod(u * pow(v, N(7))), (P - N(5)) / N(8)));
  const vx2 = mod(v * x * x);
  if (vx2 !== u) {
    if (vx2 !== mod(-u)) return false;
    x = mod(x * pow(N(2), (P - N(1)) / N(4)));
  }
  return !(x === N(0) && sign);
}

/** `find_program_address`: the address and bump for `seeds` under `programId` (base58). */
export function findProgramAddress(seeds: Uint8Array[], programId: string): { address: string; bump: number } {
  const program = base58Decode(programId, 32);
  for (let bump = 255; bump >= 0; bump--) {
    const h = createHash("sha256");
    for (const s of seeds) h.update(s);
    h.update(Uint8Array.of(bump));
    h.update(program);
    h.update(Buffer.from("ProgramDerivedAddress"));
    const out = new Uint8Array(h.digest());
    if (!isOnCurve(out)) return { address: base58Encode(out), bump };
  }
  throw new Error("no program address found");
}
