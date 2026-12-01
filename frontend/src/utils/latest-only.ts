/**
 * Saves one at a time, and only the latest: a value given while a save
 * runs waits, and a newer value for the same key replaces it, so an older
 * value can never land after a newer one. Values of different keys (two
 * weeks, two challenges) each keep their latest. The promise settles once
 * nothing is left to send. `send` reports its own failures; one that
 * throws ends the run, and the values still waiting stay for the next call.
 */
export function latestOnly<T>(send: (value: T, key: string) => Promise<void>) {
  const waiting = new Map<string, T>();
  let running: Promise<void> | null = null;

  async function drain(): Promise<void> {
    try {
      for (let next = waiting.entries().next(); !next.done; ) {
        const [key, value] = next.value;
        waiting.delete(key);
        await send(value, key);
        next = waiting.entries().next();
      }
    } finally {
      running = null;
    }
  }

  return function save(value: T, key = ""): Promise<void> {
    waiting.delete(key);
    waiting.set(key, value);
    running ??= drain();
    return running;
  };
}
