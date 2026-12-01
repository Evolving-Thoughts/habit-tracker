import {
  onMounted,
  onUnmounted,
  ref,
  watch,
  type Ref,
  type WatchSource,
} from "vue";
import { ConnectionError } from "../api/http";
import { onDataChanged } from "./data-sync";
import { onShownAgain } from "./useActive";

/**
 * Loads view data with the rules every view needs: only the latest request
 * may write its result, a background refresh keeps the page visible, and
 * the view refreshes after data changes elsewhere; one heard while it is busy
 * (a dialog open, a write running) is kept and loads once it is free, so a
 * save in a dialog shows as soon as the dialog closes. A newer
 * request or leaving the view aborts the running one. A kept-alive view
 * (Heute) refreshes quietly each time it is shown again, since it heard
 * nothing while hidden. Without a connection, a view that already shows data
 * keeps it without an error of its own: the app's ConnectionNotice says it
 * once and reloads every view when the connection is back.
 */
export function useLoader<T>(
  load: (signal: AbortSignal) => Promise<T>,
  options: {
    initial: T;
    fallbackError: string;
    /** Return false while editing/saving to skip a background refresh. */
    refreshOnChange?: () => boolean;
    /** What the request depends on: a change loads again with the page state. */
    params?: WatchSource[];
    /** Drops the old result while a new page load runs. */
    resetOnLoad?: boolean;
  },
) {
  const data = ref(options.initial) as Ref<T>;
  const isLoading = ref(true);
  const hasLoaded = ref(false);
  const errorMessage = ref<string | null>(null);
  let generation = 0;
  let abort: AbortController | undefined;
  /** A change came while the view was busy: load once it is free. */
  let missed = false;

  async function reload(showPageLoading = true): Promise<void> {
    missed = false;
    const current = ++generation;
    abort?.abort();
    abort = new AbortController();
    if (showPageLoading) {
      isLoading.value = true;
      if (options.resetOnLoad) data.value = options.initial;
    }
    errorMessage.value = null;
    try {
      const result = await load(abort.signal);
      if (current !== generation) return;
      data.value = result;
      hasLoaded.value = true;
    } catch (error: unknown) {
      if (current !== generation) return;
      if (error instanceof ConnectionError && hasLoaded.value) return;
      errorMessage.value =
        error instanceof Error ? error.message : options.fallbackError;
    } finally {
      if (current === generation) isLoading.value = false;
    }
  }

  onMounted(() => reload());
  onUnmounted(() => {
    generation += 1;
    abort?.abort();
  });
  if (options.params) watch(options.params, () => void reload());
  const refreshOnChange = options.refreshOnChange;
  if (refreshOnChange) {
    onDataChanged(() => {
      if (refreshOnChange()) void reload(false);
      else missed = true;
    });
    // The view's own write reloads anyway (and clears `missed`); a dialog's
    // save elsewhere is heard here once the dialog has closed. Watched from
    // mount on: the guard may read state the view declares after its loader.
    onMounted(() =>
      watch(refreshOnChange, (free) => {
        if (free && missed) void reload(false);
      }),
    );
  }
  onShownAgain(() => {
    if (!refreshOnChange || refreshOnChange()) void reload(false);
  });

  return { data, isLoading, hasLoaded, errorMessage, reload };
}
