import "server-only";

/**
 * Tiny keyed mutex (per server instance). Serializes "check then write" steps for the same key,
 * e.g. the same email in the same cohort. No external service needed.
 */
const g = globalThis as unknown as { __cfLocks?: Map<string, Promise<unknown>> };
const chains = (g.__cfLocks ??= new Map());

export async function withLock<T>(key: string, fn: () => Promise<T>): Promise<T> {
  const prev = chains.get(key) ?? Promise.resolve();
  let release!: () => void;
  const mine = new Promise<void>((r) => (release = r));
  const tail = prev.then(() => mine);
  chains.set(key, tail);
  try {
    await prev.catch(() => undefined);
    return await fn();
  } finally {
    release();
    if (chains.get(key) === tail) chains.delete(key);
  }
}
