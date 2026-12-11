import { computed, ref, type Ref } from "vue";

/**
 * Where saving a whole value (a week of day rows) stands. One save at a
 * time: a change made while one is on its way waits as `queued` and goes
 * next, so an older answer never lands over a newer change. A failure keeps
 * what was not saved, for „Erneut versuchen“; it is never cleared by a load.
 */
export type SaveState<T> =
  | { kind: "idle" }
  | { kind: "saving"; sending: T; queued: T | null }
  | { kind: "saved" }
  | { kind: "failed"; message: string; unsaved: T };

export type SerialSave<T> = {
  state: Ref<SaveState<T>>;
  /** Saving, or a change waits for it. */
  pending: Readonly<Ref<boolean>>;
  save: (value: T) => void;
  retry: () => void;
};

/**
 * Sends `value` with `send`; `onSaved` gets the answer of the last save
 * only, once nothing waits behind it.
 */
export function useSerialSave<T, R>(
  send: (value: T) => Promise<R>,
  onSaved: (result: R) => void,
  fallbackError = "Die Änderung konnte nicht gespeichert werden.",
): SerialSave<T> {
  const state = ref<SaveState<T>>({ kind: "idle" }) as Ref<SaveState<T>>;

  async function run(value: T): Promise<void> {
    state.value = { kind: "saving", sending: value, queued: null };
    let result: R;
    try {
      result = await send(value);
    } catch (cause) {
      const current = state.value;
      const queued = current.kind === "saving" ? current.queued : null;
      if (queued !== null) return run(queued);
      state.value = {
        kind: "failed",
        message: cause instanceof Error ? cause.message : fallbackError,
        unsaved: value,
      };
      return;
    }
    const current = state.value;
    if (current.kind === "saving" && current.queued !== null)
      return run(current.queued);
    state.value = { kind: "saved" };
    onSaved(result);
  }

  function save(value: T): void {
    const current = state.value;
    if (current.kind === "saving") {
      state.value = { ...current, queued: value };
      return;
    }
    void run(value);
  }

  function retry(): void {
    const current = state.value;
    if (current.kind === "failed") void run(current.unsaved);
  }

  return {
    state,
    pending: computed(() => state.value.kind === "saving"),
    save,
    retry,
  };
}
