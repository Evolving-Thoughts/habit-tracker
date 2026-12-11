/**
 * The `Idempotency-Key` of every write (docs/idempotency.md). A write gets
 * a fresh key; one that failed keeps its key for a while, so the same write
 * sent again (the same method, path and body: the field filled back in and
 * Enter pressed after the connection came back) counts on the server as the
 * same action and is not applied twice, even if the first one did arrive.
 */

/** Shorter than the server keeps a key (a day). */
export const KEPT_FOR_MS = 60 * 60 * 1000;
const MAX_KEPT = 100;

type Kept = { key: string; at: number };

export const IDEMPOTENCY_HEADER = "Idempotency-Key";

function newKey(): string {
  return (
    globalThis.crypto?.randomUUID?.() ??
    `${Date.now().toString(36)}-${Math.random().toString(36).slice(2)}-${Math.random().toString(36).slice(2)}`
  );
}

/** A short stand-in for a body that may be large (an import file). */
function hashOf(text: string): string {
  let a = 0xdeadbeef;
  let b = 0x41c6ce57;
  for (let i = 0; i < text.length; i++) {
    const code = text.charCodeAt(i);
    a = Math.imul(a ^ code, 2654435761);
    b = Math.imul(b ^ code, 1597334677);
  }
  a =
    Math.imul(a ^ (a >>> 16), 2246822507) ^
    Math.imul(b ^ (b >>> 13), 3266489909);
  b =
    Math.imul(b ^ (b >>> 16), 2246822507) ^
    Math.imul(a ^ (a >>> 13), 3266489909);
  return `${(b >>> 0).toString(36)}${(a >>> 0).toString(36)}:${text.length}`;
}

export type WriteKeys = {
  /** The key to send with this write: the kept one after a failure, else new. */
  keyFor(method: string, path: string, body: unknown): string;
  /** The write got its answer: the next one like it is a new action. */
  settled(method: string, path: string, body: unknown): void;
  /** No answer, or a failure: the same write sent again keeps the key. */
  failed(method: string, path: string, body: unknown, key: string): void;
};

export function createWriteKeys(now: () => number = Date.now): WriteKeys {
  const kept = new Map<string, Kept>();

  /** Only a body sent as text can be told apart; others get no memory. */
  const actionOf = (method: string, path: string, body: unknown) =>
    body === undefined || body === null || typeof body === "string"
      ? `${method.toUpperCase()} ${path} ${hashOf(body ?? "")}`
      : null;

  function forget(): void {
    const oldest = now() - KEPT_FOR_MS;
    for (const [action, entry] of kept)
      if (entry.at < oldest) kept.delete(action);
  }

  return {
    keyFor(method, path, body) {
      forget();
      const action = actionOf(method, path, body);
      return (action && kept.get(action)?.key) ?? newKey();
    },
    settled(method, path, body) {
      const action = actionOf(method, path, body);
      if (action) kept.delete(action);
    },
    failed(method, path, body, key) {
      const action = actionOf(method, path, body);
      if (!action) return;
      const before = kept.get(action);
      kept.delete(action);
      // Counted from the first try: the server's day starts with it.
      kept.set(action, { key, at: before?.key === key ? before.at : now() });
      while (kept.size > MAX_KEPT) kept.delete(kept.keys().next().value!);
    },
  };
}

/** The app's one memory of failed writes. */
export const writeKeys = createWriteKeys();
