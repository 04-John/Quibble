import { describe, expect, it } from "vitest";
import { clientKey } from "@/lib/client-key";

const h = (o: Record<string, string>) => new Headers(o);

describe("clientKey", () => {
  it("is the same for the same address and different for another", () => {
    expect(clientKey(h({ "x-real-ip": "203.0.113.7" }), "s")).toBe(clientKey(h({ "x-real-ip": "203.0.113.7" }), "s"));
    expect(clientKey(h({ "x-real-ip": "203.0.113.7" }), "s")).not.toBe(clientKey(h({ "x-real-ip": "203.0.113.8" }), "s"));
  });

  it("uses the first x-forwarded-for address when x-real-ip is absent", () => {
    expect(clientKey(h({ "x-forwarded-for": "203.0.113.7, 10.0.0.1" }), "s")).toBe(clientKey(h({ "x-real-ip": "203.0.113.7" }), "s"));
  });

  it("never contains the address, and depends on the secret", () => {
    const k = clientKey(h({ "x-real-ip": "203.0.113.7" }), "s");
    expect(k).not.toContain("203.0.113.7");
    expect(k).toMatch(/^[0-9a-f]{32}$/);
    expect(clientKey(h({ "x-real-ip": "203.0.113.7" }), "other")).not.toBe(k);
  });
});
