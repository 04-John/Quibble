// The Solana RPC's kind, from its host only (owner, 13 Dec 2026). Placeholder URLs; nothing real.
import { describe, expect, it } from "vitest";
import { rpcKind } from "@/lib/rpc-kind";

describe("rpcKind", () => {
  it("Solana's public mainnet-beta endpoint is public; any other host is private; nothing set is unset", () => {
    expect(rpcKind("https://api.mainnet-beta.solana.com")).toBe("public");
    expect(rpcKind("https://API.mainnet-beta.solana.com/")).toBe("public");
    expect(rpcKind("https://rpc.example-provider.test/?api-key=placeholder")).toBe("private");
    expect(rpcKind("")).toBe("unset");
    expect(rpcKind(undefined as unknown as string)).toBe(process.env.SOLANA_RPC_URL ? rpcKind(process.env.SOLANA_RPC_URL) : "unset");
    expect(rpcKind("not a url")).toBe("invalid");
  });
});
