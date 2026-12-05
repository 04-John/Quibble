import { describe, expect, it } from "vitest";
import { base58Decode, base58Encode } from "@/lib/base58";

describe("base58", () => {
  const sig = "3NwC4KcQXJaVhngv4wot3RAyuQmxasngqGjQRf1k4pgbBAGqcP9N3tmWBnQ27fc32mcbP4UuKSAW9rmNuCYJmqhj";
  const wallet = "DsGJkPzFEQZuwy7JjZzPcJEyEfdC6StV7rarXG4ftRSA";

  it("round-trips a signature as 64 bytes and a public key as 32", () => {
    expect(base58Encode(base58Decode(sig, 64))).toBe(sig);
    expect(base58Encode(base58Decode(wallet, 32))).toBe(wallet);
  });

  it("keeps leading zero bytes", () => {
    const system = "11111111111111111111111111111111"; // the system program: 32 zero bytes
    const bytes = base58Decode(system, 32);
    expect([...bytes].every((b) => b === 0)).toBe(true);
    expect(base58Encode(bytes)).toBe(system);
    expect(base58Encode(base58Decode("So11111111111111111111111111111111111111112", 32))).toBe("So11111111111111111111111111111111111111112");
  });

  it("rejects bad input", () => {
    expect(() => base58Decode("0OIl")).toThrow();
    expect(() => base58Decode(wallet, 64)).toThrow(/expected 64/);
  });
});
