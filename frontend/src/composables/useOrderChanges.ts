import { nextTick, type Ref } from "vue";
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
 * first. Nothing starts while one of the view's writes runs. After a step
 * by key the focus stays on the moved row (`focus`: its menu button or the
 * card itself).
 */
export function useOrderChanges<S>(
  state: Ref<S | null>,
  writes: Pick<ReturnType<typeof useWrites>, "busy" | "writeShown">,
  options: Options,
) {
  /** Resolves to whether the change landed and was written. */
  async function run(
    change: (current: S) => OrderOutcome<S>,
    focus?: { key: string; on?: "menu" | "card" },
  ): Promise<boolean> {
    const current = state.value;
    if (current === null || writes.busy.value) return false;
    const outcome = change(current);
    if (!outcome) return false;
    if ("refused" in outcome) {
      options.refused?.(outcome.refused);
      return false;
    }
    // An often postponed quest asks first; kept, everything stays as it was.
    const moving = outcome.writes.find((write) => write.type === "move");
    if (
      moving &&
      mayAskBeforePostpone(moving.target, moving.date) &&
      !(await askBeforePostpone(moving.target, moving.date))
    )
      return false;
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
