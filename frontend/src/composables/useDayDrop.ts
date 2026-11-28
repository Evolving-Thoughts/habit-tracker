import {
  dragOf,
  entryKey,
  type DayEntry,
  type DragRef,
} from "../utils/day-entry";
import { pillDrop, type PillOutcome } from "../utils/day-move";
import { entryRow, movedLine, targetOf } from "../utils/row-actions";
import { DAY_DROP, type DropTarget } from "./useSortable";
import type { useTicks } from "./useTicks";

/**
 * The day pills in Heute's head as a drop target ("Auf morgen" on today,
 * "Heute" on another day), one path for Heute and its other days: a card
 * dropped on a pill moves there by the rule of `pillDrop`, without a
 * question (an appointment keeps its time), and the line above the list
 * says where it went; what a pill does not take fades and, released there,
 * says why. `entryOf` finds the view's open entry a drag names; nothing
 * starts while it is `busy`.
 */
export function useDayDrop(means: {
  entryOf: (drag: DragRef) => DayEntry | null;
  today: () => string;
  busy: (entry: DayEntry) => boolean;
  ticks: Pick<ReturnType<typeof useTicks>, "move">;
  notice: (line: string) => void;
}): DropTarget {
  function outcome(
    card: HTMLElement,
    pill: HTMLElement,
  ): { entry: DayEntry; result: PillOutcome; date: string } | null {
    const drag = dragOf(card);
    const entry = drag && means.entryOf(drag);
    const date = pill.dataset.date ?? "";
    return entry
      ? { entry, date, result: pillDrop(entry, date, means.today()) }
      : null;
  }

  return {
    selector: DAY_DROP,
    accepts: (card, pill) => {
      const found = outcome(card, pill);
      return !!found?.result && "move" in found.result && !means.busy(found.entry);
    },
    onDrop: async (card, pill) => {
      const found = outcome(card, pill);
      if (!found?.result || !("move" in found.result) || means.busy(found.entry))
        return;
      const { move } = found.result;
      const moved = await means.ticks.move(targetOf(entryRow(move)), found.date, {
        key: entryKey(move),
        confirmFixed: true,
      });
      if (moved) means.notice(movedLine(move.title, found.date, means.today()));
    },
    onRefuse: (card, pill) => {
      const found = outcome(card, pill);
      if (found?.result && "refused" in found.result)
        means.notice(found.result.refused);
    },
  };
}
