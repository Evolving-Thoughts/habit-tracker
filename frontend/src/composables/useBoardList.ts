import { watchEffect, type Ref } from "vue";
import { DRAGGABLE } from "../utils/day-entry";
import { boardDrop, type BoardDrop } from "../utils/day-move";
import { useSortable, type DropTarget } from "./useSortable";

/** What a list of the board is: a day's open entries, the Questlog column, or a list cards only leave. */
export type BoardPlace = { date: string } | "questlog" | "source";

/**
 * A list of day cards that sorts by dragging, for every board list (the
 * Plan's days, its Questlog column and what was left behind, Heute's other
 * days): the whole card drags, the list names what it is on the element
 * (`data-date`, `data-questlog`, read back by `boardDrop` wherever a card
 * lands), and a drop reaches `onDrop` as a `BoardDrop` while nothing is
 * `busy`. A list that is a `source` takes no cards and keeps its order.
 */
export function useBoardList(
  list: Ref<HTMLElement | null>,
  options: {
    place: () => BoardPlace;
    busy: () => boolean;
    onDrop: (drop: BoardDrop) => void;
    /** Lists with the same group trade cards. */
    group?: string;
    /** Whether the list takes cards now, beside `busy` (a folded column does not). */
    takes?: () => boolean;
    dropTarget?: DropTarget;
  },
): void {
  watchEffect(() => {
    const element = list.value;
    if (!element) return;
    const place = options.place();
    if (typeof place === "object") element.dataset.date = place.date;
    else delete element.dataset.date;
    if (place === "questlog") element.dataset.questlog = "";
    else delete element.dataset.questlog;
  });
  const source = () => options.place() === "source";
  useSortable(list, {
    item: DRAGGABLE,
    group: options.group,
    accepts: () =>
      !source() && !options.busy() && (options.takes?.() ?? true),
    sort: !source(),
    dropTarget: options.dropTarget,
    onMove: (_from, _to, { item, list: target, index }) => {
      const drop = boardDrop(item, target, index);
      if (drop && !options.busy()) options.onDrop(drop);
    },
  });
}
