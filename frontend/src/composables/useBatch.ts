import { readonly, ref } from "vue";

/** How far a batch got: each step went through (`done`), was kept, or failed. */
export type BatchOutcome = {
  total: number;
  done: number;
  /** A step failed and the batch stopped there; that step said why. */
  stopped: boolean;
};

/** One step's result: through, kept by the person (goes on), or failed. */
export type BatchStep = "done" | "kept" | "failed";

/**
 * A loop of single writes ("Alle heute einplanen", "Auf morgen", a group
 * on the campaign board) as one action: `running` from the first step to
 * the last, so a button cannot start it again between two writes, and the
 * outcome says how far it got. By default it stops at the first failure,
 * whose write shows the reason; `goOn` carries on with the rest.
 */
export function useBatch() {
  const running = ref(false);

  async function run<T>(
    items: readonly T[],
    step: (item: T) => Promise<BatchStep>,
    { goOn = false }: { goOn?: boolean } = {},
  ): Promise<BatchOutcome | null> {
    if (running.value) return null;
    running.value = true;
    let done = 0;
    let stopped = false;
    try {
      for (const item of items) {
        const result = await step(item);
        if (result === "done") done += 1;
        else if (result === "failed" && !goOn) {
          stopped = true;
          break;
        }
      }
    } finally {
      running.value = false;
    }
    return { total: items.length, done, stopped };
  }

  return { running: readonly(running), run };
}
