import { describe, expect, it } from "vitest";
import { base58Decode } from "../../src/lib/base58";
import { findProgramAddress, isOnCurve } from "../../src/lib/pda";

// Addresses published by pump.fun (pump-public-docs, PUMP_SWAP_README): the PumpSwap program and its
// GlobalConfig, "PDA-derived from ["global_config"] seeds".
const PUMP_SWAP = "pAMMBay6oceH9fJKBRHGP5D4bD4sWpmSwMn52FMfXEA";
const GLOBAL_CONFIG = "ADyA8hdefvWN2dbGGWFotbzWxrAvLW83WG6QCVXvJKqw";

describe("program-derived addresses", () => {
  it("derives PumpSwap's published GlobalConfig address", () => {
    expect(findProgramAddress([Buffer.from("global_config")], PUMP_SWAP).address).toBe(GLOBAL_CONFIG);
  });

  it("a wallet key is on the curve; a program address is not", () => {
    // The Fee Program's fixed admin signer (pump_fees IDL, initialize_fee_config) is an ordinary key.
    expect(isOnCurve(base58Decode("8LWu7QM2dGR1G8nKDHthckea57bkCzXyBTAKPJUBDHo8", 32))).toBe(true);
    expect(isOnCurve(base58Decode(GLOBAL_CONFIG, 32))).toBe(false);
  });
});
