import { ref, watch, type Ref } from "vue";
import type { Timer } from "../types/timer";
import { longStretchAt } from "../utils/hints";

/**
 * Whether the stopwatch has run long without a pause (`micro-break`,
 * docs/hints.md): one timer waits for that moment instead of polling, and
 * a pause or the end of the stopwatch takes it back.
 */
export function useLongStretch(timer: Ref<Timer | null>): Ref<boolean> {
  const reached = ref(false);
  watch(
    () => longStretchAt(timer.value),
    (at, _before, onCleanup) => {
      if (at === null) {
        reached.value = false;
        return;
      }
      const wait = at - Date.now();
      reached.value = wait <= 0;
      if (wait <= 0) return;
      const pending = setTimeout(() => (reached.value = true), wait);
      onCleanup(() => clearTimeout(pending));
    },
    { immediate: true },
  );
  return reached;
}
