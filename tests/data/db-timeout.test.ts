import { describe, expect, it } from "vitest";
import { DbTimeoutError, withDbTimeout } from "@/data/db";

describe("withDbTimeout", () => {
  it("rejects a call that never finishes", async () => {
    const started = Date.now();
    await expect(withDbTimeout("hang", () => new Promise<never>(() => undefined), 50)).rejects.toBeInstanceOf(DbTimeoutError);
    expect(Date.now() - started).toBeLessThan(1000);
  });

  it("passes through a result and an error", async () => {
    await expect(withDbTimeout("ok", async () => 7, 1000)).resolves.toBe(7);
    await expect(withDbTimeout("fails", async () => Promise.reject(new Error("boom")), 1000)).rejects.toThrow("boom");
  });
});
