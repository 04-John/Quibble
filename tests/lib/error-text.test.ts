import { describe, expect, it } from "vitest";
import { errorText } from "@/lib/error-text";

describe("errorText", () => {
  it("gives a plain error's message", () => {
    expect(errorText(new Error("boom"))).toBe("boom");
  });

  it("leads with the innermost cause, so a long wrapper cannot truncate the reason away", () => {
    const inner = Object.assign(new Error("Connection terminated unexpectedly"), { code: "ECONNRESET" });
    const outer = new Error(`Failed query: select ${"x".repeat(500)}`, { cause: inner });
    const text = errorText(outer, 80);
    expect(text.startsWith("ECONNRESET: Connection terminated unexpectedly <- Failed query: select")).toBe(true);
    expect(text).toHaveLength(80);
  });

  it("accepts a thrown non-error", () => {
    expect(errorText("plain")).toBe("plain");
  });
});
