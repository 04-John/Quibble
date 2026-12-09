import { describe, expect, it } from "vitest";
import { withDeadline } from "../../src/lib/deadline";

describe("withDeadline", () => {
  it("passes a result that arrives in time through", async () => {
    await expect(withDeadline(Promise.resolve(7), Date.now() + 1000, () => new Error("late"))).resolves.toBe(7);
  });

  it("ends a wait on a promise that never settles", async () => {
    const never = new Promise<number>(() => undefined);
    const start = Date.now();
    await expect(withDeadline(never, start + 50, () => new Error("late"))).rejects.toThrow("late");
    expect(Date.now() - start).toBeGreaterThanOrEqual(45);
  });

  it("rejects at once when the deadline has passed", async () => {
    await expect(withDeadline(new Promise<number>(() => undefined), Date.now() - 1, () => new Error("late"))).rejects.toThrow("late");
  });

  it("passes the promise's own failure through", async () => {
    await expect(withDeadline(Promise.reject(new Error("boom")), Date.now() + 1000, () => new Error("late"))).rejects.toThrow("boom");
  });
});
