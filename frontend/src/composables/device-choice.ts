import { computed, shallowRef, type Ref } from "vue";

/**
 * Choices remembered on this device: a theme, a switch, the pane left open.
 * Each storage key has one shared ref for every caller, and a new value is
 * stored the moment it is set. Replace the value rather than mutate it.
 *
 * Storage may fail (private mode, full, switched off): reading then gives
 * the default, writing is skipped, and the choice lasts in memory until the
 * page is left. Nothing here ever throws because of storage.
 */

/** How a choice is kept as text under its key. */
export type DeviceChoiceFormat<T> = {
  /** The stored text read back; undefined when it is no valid value. */
  read: (text: string) => T | undefined;
  /** The text to store; null removes the key. */
  write: (value: T) => string | null;
};

export type DeviceChoiceOptions<T> = {
  /**
   * An older key. When nothing is stored under the choice's own key but
   * something under `from`, that text read by `read` is the value and is
   * stored under the own key at once.
   */
  migrate?: { from: string; read: (text: string) => T };
  /** Follows a change made in another tab of the app (`storage` event). */
  otherTabs?: boolean;
};

type Entry = { ref: Ref<unknown>; reread: () => void };

const entries = new Map<string, Entry>();

function store<T>(key: string, format: DeviceChoiceFormat<T>, value: T): void {
  try {
    const text = format.write(value);
    if (text === null) localStorage.removeItem(key);
    else localStorage.setItem(key, text);
  } catch {
    // Without storage the choice lasts until the page is left.
  }
}

/**
 * The stored value, or the fallback when there is none, it is not valid,
 * or storage cannot be read. A value migrated from an older key is stored.
 */
function load<T>(
  key: string,
  fallback: T,
  format: DeviceChoiceFormat<T>,
  migrate: DeviceChoiceOptions<T>["migrate"],
): T {
  try {
    const text = localStorage.getItem(key);
    if (text !== null) return format.read(text) ?? fallback;
    const old = migrate ? localStorage.getItem(migrate.from) : null;
    if (migrate && old !== null) {
      const value = migrate.read(old);
      store(key, format, value);
      return value;
    }
  } catch {
    // No storage: the fallback.
  }
  return fallback;
}

/**
 * The shared ref of a choice remembered on this device under `key`. The
 * first caller of a key sets its fallback, format and options; later
 * callers get the same ref.
 */
export function deviceChoice<T>(
  key: string,
  fallback: T,
  format: DeviceChoiceFormat<T>,
  options: DeviceChoiceOptions<T> = {},
): Ref<T> {
  const known = entries.get(key);
  if (known) return known.ref as Ref<T>;
  const state = shallowRef<T>(load(key, fallback, format, options.migrate));
  const shared = computed<T>({
    get: () => state.value,
    set: (next) => {
      state.value = next;
      store(key, format, next);
    },
  });
  const reread = (): void => {
    state.value = load(key, fallback, format, options.migrate);
  };
  entries.set(key, { ref: shared as Ref<unknown>, reread });
  if (options.otherTabs && typeof window !== "undefined")
    window.addEventListener("storage", (event) => {
      // A null key: the other tab cleared the storage.
      if (event.key === key || event.key === null) reread();
    });
  return shared;
}

/**
 * Every choice reads its key again: what is stored now, or its fallback.
 * For tests, after they changed or cleared the storage.
 */
export function resetDeviceChoices(): void {
  for (const entry of entries.values()) entry.reread();
}

/** Kept as JSON; `parse` checks what it holds. Broken JSON is no value. */
export function asJson<T>(
  parse: (value: unknown) => T | undefined,
): DeviceChoiceFormat<T> {
  return {
    read: (text) => {
      try {
        return parse(JSON.parse(text));
      } catch {
        return undefined;
      }
    },
    write: (value) => JSON.stringify(value),
  };
}

/**
 * One of a fixed set of strings, kept as the bare text. `unstored`, when
 * given, is kept as no entry at all.
 */
export function oneOf<const T extends string>(
  values: readonly T[],
  unstored?: T,
): DeviceChoiceFormat<T> {
  return {
    read: (text) => values.find((value) => value === text),
    write: (value) => (value === unstored ? null : value),
  };
}

/** A switch kept as one of two texts; null for either is no entry. */
export function asFlag(
  on: string | null,
  off: string | null,
): DeviceChoiceFormat<boolean> {
  return {
    read: (text) => (text === on ? true : text === off ? false : undefined),
    write: (value) => (value ? on : off),
  };
}

/** Any text as it is stored; null is no entry. */
export const asText: DeviceChoiceFormat<string | null> = {
  read: (text) => text,
  write: (value) => value,
};

/** A JSON list read as its strings; anything else in it is dropped. */
export function stringList(value: unknown): string[] | undefined {
  return Array.isArray(value)
    ? value.filter((entry): entry is string => typeof entry === "string")
    : undefined;
}
