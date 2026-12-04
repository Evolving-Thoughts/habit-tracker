import {
  computed,
  inject,
  provide,
  ref,
  shallowRef,
  watch,
  type ComputedRef,
  type InjectionKey,
} from "vue";
import * as api from "../api/hints.api";
import type { HintId, HintsResponse } from "../types/hints";
import { chooseHint } from "../utils/hints";
import { listenDataChanged } from "./data-sync";

/**
 * What the app knows of the signed-in person's hints (docs/hints.md). Until
 * the first read answers, and after it failed, no hint shows: they are an
 * offer, never worth an error on a screen. Einstellungen says it.
 */
export type HintsState =
  | { kind: "loading" }
  | { kind: "unavailable" }
  | {
      kind: "ready";
      enabled: boolean;
      acknowledged: ReadonlySet<HintId>;
      /** Hints with a write on its way ("Verstanden", "Wieder zeigen"). */
      writing: ReadonlySet<HintId>;
    };

export type HintsApi = Pick<
  typeof api,
  "getHints" | "saveHintsEnabled" | "acknowledgeHint" | "allowHintAgain"
>;

/**
 * One store per signed-in person (`HintsProvider`, keyed by the user): it
 * reads once, again after every data change (also from another device,
 * through live sync), and applies only the newest answer: a read that
 * started before a write never lands after it.
 */
export function createHintsStore(client: HintsApi = api) {
  const state = shallowRef<HintsState>({ kind: "loading" });
  /** Counts writes: a read only applies if none happened while it ran. */
  let revision = 0;
  const writing = new Set<HintId>();

  function apply(answer: HintsResponse): void {
    state.value = {
      kind: "ready",
      enabled: answer.enabled,
      acknowledged: new Set(answer.acknowledged),
      writing: new Set(writing),
    };
  }

  async function load(): Promise<void> {
    const at = revision;
    try {
      const answer = await client.getHints();
      if (at === revision) apply(answer);
    } catch {
      if (state.value.kind === "loading") state.value = { kind: "unavailable" };
    }
  }

  async function write(
    id: HintId | null,
    send: () => Promise<HintsResponse>,
  ): Promise<void> {
    revision += 1;
    if (id) writing.add(id);
    if (state.value.kind === "ready")
      state.value = { ...state.value, writing: new Set(writing) };
    try {
      const answer = await send();
      if (id) writing.delete(id);
      apply(answer);
    } catch (cause) {
      if (id) writing.delete(id);
      if (state.value.kind === "ready")
        state.value = { ...state.value, writing: new Set(writing) };
      throw cause;
    }
  }

  /** May this hint show now? */
  function available(id: HintId): boolean {
    const current = state.value;
    return (
      current.kind === "ready" &&
      current.enabled &&
      !current.acknowledged.has(id)
    );
  }

  return {
    state,
    load,
    available,
    acknowledge: (id: HintId) => write(id, () => client.acknowledgeHint(id)),
    allowAgain: (id: HintId) => write(id, () => client.allowHintAgain(id)),
    setEnabled: (enabled: boolean) =>
      write(null, () => client.saveHintsEnabled(enabled)),
    /** Reads now and after every data change; returns the way to stop. */
    start(): () => void {
      void load();
      return listenDataChanged(() => void load());
    },
  };
}

export type HintsStore = ReturnType<typeof createHintsStore>;

export const HINTS_STORE: InjectionKey<HintsStore> = Symbol("hints");

/** The signed-in person's hints; null outside the app (a lone component). */
export function useHintsStore(): HintsStore | null {
  return inject(HINTS_STORE, null);
}

/**
 * One screen's hint: places say when their moment came (`trigger`), the
 * screen shows at most one (`chooseHint`). A shown hint keeps its place
 * while the screen is open; once one was tapped away here, the screen stays
 * quiet, so "Verstanden" never brings the next hint up in its place.
 */
export type HintScreen = {
  shown: ComputedRef<HintId | null>;
  trigger: (id: HintId) => void;
  /** After "Verstanden" on the shown hint. */
  spend: () => void;
  store: HintsStore | null;
};

const SCREEN: InjectionKey<HintScreen> = Symbol("hint-screen");

function createHintScreen(store: HintsStore | null): HintScreen {
  const triggered = ref(new Set<HintId>());
  const current = ref<HintId | null>(null);
  const spent = ref(false);
  const shown = computed(() =>
    store
      ? chooseHint({
          triggered: triggered.value,
          available: store.available,
          current: current.value,
          spent: spent.value,
        })
      : null,
  );
  watch(shown, (id) => {
    if (id) current.value = id;
  });
  return {
    shown,
    store,
    trigger(id) {
      if (triggered.value.has(id)) return;
      triggered.value = new Set([...triggered.value, id]);
    },
    spend() {
      spent.value = true;
    },
  };
}

/** A screen of its own (a view, a dialog): its places share one hint. */
export function provideHintScreen(): HintScreen {
  const screen = createHintScreen(useHintsStore());
  provide(SCREEN, screen);
  return screen;
}

/** The screen a place belongs to; without one around, a screen of its own. */
export function useHintScreen(): HintScreen {
  return inject(SCREEN, null) ?? provideHintScreen();
}
