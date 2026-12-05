// Sliding-window rate limiter (SPEC 7.6: hold the app under 300 requests a minute).

export interface RateLimiter {
  /** Resolves when one more request may be sent. */
  acquire(): Promise<void>;
}

export interface RateLimiterOptions {
  maxPerWindow: number;
  windowMs: number;
  now?: () => number;
  sleep?: (ms: number) => Promise<void>;
}

const realSleep = (ms: number) => new Promise<void>((r) => setTimeout(r, ms));

/**
 * At most `maxPerWindow` acquisitions in any `windowMs` span. Callers are
 * served in arrival order, so concurrent callers share one budget.
 */
export function createRateLimiter(opts: RateLimiterOptions): RateLimiter {
  const now = opts.now ?? Date.now;
  const sleep = opts.sleep ?? realSleep;
  const sent: number[] = []; // send times inside the current window, oldest first
  let queue: Promise<void> = Promise.resolve();

  async function waitTurn(): Promise<void> {
    for (;;) {
      const t = now();
      while (sent.length > 0 && sent[0] <= t - opts.windowMs) sent.shift();
      if (sent.length < opts.maxPerWindow) {
        sent.push(t);
        return;
      }
      await sleep(sent[0] + opts.windowMs - t + 1);
    }
  }

  return {
    acquire() {
      const turn = queue.then(waitTurn);
      queue = turn.catch(() => undefined);
      return turn;
    },
  };
}
