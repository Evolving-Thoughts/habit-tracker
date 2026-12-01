import { nextTick, watch, type Ref } from "vue";
import {
  reorderBacklog,
  reorderDay,
  restoreDayPlaces,
} from "../api/day-planner.api";
import { planQuest, unplanQuest } from "../api/questlog.api";
import type { MoveWrite, OrderOutcome } from "../utils/day-move";
import { rowControl } from "../utils/row-actions";
import {
  askBeforePostpone,
  mayAskBeforePostpone,
} from "./usePostponeQuestion";
import { writeMove } from "./useTicks";
import type { useWrites } from "./useWrites";

/** Sends a change's writes one after another, in the order it gives. */
export async function sendOrderWrites(
  writes: readonly MoveWrite[],
): Promise<void> {
  for (const write of writes) {
    if (write.type === "move")
      await writeMove(write.target, write.date, write.confirmFixed);
    else if (write.type === "plan") await planQuest(write.quest, write.date);
    else if (write.type === "unplan") await unplanQuest(write.todoId);
    else if (write.type === "order-day") await reorderDay(write.order);
    else if (write.type === "places") await restoreDayPlaces(write.places);
    else await reorderBacklog(write.order);
  }
}

type Options = {
  /** The view's busy key for its order. */
  key: string;
  /** The status line for the screen reader; "" once a change is taken back. */
  said: (line: string) => void;
  /** Said in sight when a change may not land, and why. */
  refused?: (line: string) => void;
  /** Where the moved row's controls are, for the focus after a step. */
  root?: Ref<HTMLElement | null>;
};

/**
 * Every change to an order the one way (`utils/day-move.ts` computes it):
 * `run` hands the change the state as shown, puts its result on screen at
 * once with its status line, sends its writes in order and takes it back on
 * failure (a change of several writes reloads too, as it may have landed in
 * part); a refused change only says why, and an often postponed quest asks
 * first, then works on the order as it is after the answer. A change made
 * while one of the view's writes runs waits for it. After a step
 * by key the focus stays on the moved row (`focus`: its menu button or the
 * card itself).
 */
export function useOrderChanges<S>(
  state: Ref<S | null>,
  writes: Pick<ReturnType<typeof useWrites>, "busy" | "writeShown">,
  options: Options,
) {
  /** Resolves once none of the view's writes runs. */
  function whenFree(): Promise<void> {
    if (!writes.busy.value) return Promise.resolve();
    return new Promise((resolve) => {
      const stop = watch(writes.busy, (busy) => {
        if (busy) return;
        stop();
        resolve();
      });
    });
  }

  /** Computes the change on the order as it is now. */
  function outcomeNow(change: (current: S) => OrderOutcome<S>) {
    const current = state.value;
    if (current === null) return null;
    const outcome = change(current);
    if (!outcome) return null;
    if ("refused" in outcome) {
      options.refused?.(outcome.refused);
      return null;
    }
    return { current, outcome };
  }

  /** The changes not finished yet, the last one at the end. */
  let queue: Promise<unknown> | null = null;

  /**
   * Resolves to whether the change landed and was written. Changes go one
   * after another: one made while a write of the view runs waits for it,
   * then works on the order that write left. With nothing in the way it
   * shows at once.
   */
  function run(
    change: (current: S) => OrderOutcome<S>,
    focus?: { key: string; on?: "menu" | "card" },
  ): Promise<boolean> {
    const next = queue
      ? queue.then(() => runNow(change, focus))
      : runNow(change, focus);
    const settled = next.catch(() => false).finally(() => {
      if (queue === settled) queue = null;
    });
    queue = settled;
    return next;
  }

  async function runNow(
    change: (current: S) => OrderOutcome<S>,
    focus?: { key: string; on?: "menu" | "card" },
  ): Promise<boolean> {
    if (writes.busy.value) await whenFree();
    const first = outcomeNow(change);
    if (!first) return false;
    // An often postponed quest asks first; kept, everything stays as it was.
    const moving = first.outcome.writes.find((write) => write.type === "move");
    let planned = first;
    if (moving && mayAskBeforePostpone(moving.target, moving.date)) {
      if (!(await askBeforePostpone(moving.target, moving.date))) return false;
      // The order may have changed while the question was open.
      await whenFree();
      const again = outcomeNow(change);
      if (!again) return false;
      planned = again;
    }
    const { current, outcome } = planned;
    const done = await writes.writeShown(
      () => {
        state.value = outcome.shown;
        options.said(outcome.line);
        return () => {
          state.value = current;
          options.said("");
        };
      },
      () => sendOrderWrites(outcome.writes),
      {
        key: options.key,
        fallbackError: outcome.fallbackError,
        reloadOnFailure: outcome.writes.length > 1,
      },
    );
    if (focus) {
      await nextTick();
      rowControl(options.root?.value, focus.key, focus.on)?.focus();
    }
    return done;
  }

  return { run };
}
