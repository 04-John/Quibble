// A wait with a hard end. Node's AbortSignal.timeout timer does not keep the process alive, so a
// request that hangs with no live socket can leave a promise that never settles: the audit then
// stalls, and a script exits silently. This timer is a normal one.

/**
 * Settles as `p` does, or rejects with `onLate()` at `atMs` (epoch milliseconds), whichever comes
 * first. `p` itself is not cancelled: it runs on, and its result is ignored.
 */
export function withDeadline<T>(p: Promise<T>, atMs: number, onLate: () => Error): Promise<T> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  const late = new Promise<never>((_, reject) => {
    timer = setTimeout(() => reject(onLate()), Math.max(0, atMs - Date.now()));
  });
  return Promise.race([p, late]).finally(() => clearTimeout(timer));
}
