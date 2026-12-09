// A limit on how many async tasks run at once, and a lock that runs tasks one at a time.

/** Returns `run(fn)`: at most `n` of the functions passed to it run at once; the rest wait their turn. */
export function concurrency(n: number): <T>(fn: () => Promise<T>) => Promise<T> {
  let active = 0;
  const waiting: (() => void)[] = [];
  return async <T>(fn: () => Promise<T>): Promise<T> => {
    if (active >= n) await new Promise<void>((resolve) => waiting.push(resolve));
    active++;
    try {
      return await fn();
    } finally {
      active--;
      waiting.shift()?.();
    }
  };
}

/** Runs `fn` over every item, at most `n` at a time, and waits for all. */
export async function eachLimited<T>(items: T[], n: number, fn: (x: T) => Promise<void>): Promise<void> {
  const run = concurrency(n);
  await Promise.all(items.map((x) => run(() => fn(x))));
}

/** Returns `lock(fn)`: the functions passed to it run one after another, in the order given. */
export function serial(): <T>(fn: () => Promise<T>) => Promise<T> {
  return concurrency(1);
}
