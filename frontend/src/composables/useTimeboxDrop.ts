import { computed, ref, type ComputedRef, type Ref } from "vue";
import {
  dragOf,
  type DayEntry,
  type DragRef,
  type QuestEntry,
} from "../utils/day-entry";
import { eventStaysLine, forecastStaysLine } from "../utils/day-drop";
import {
  TIMEBOX_DROP,
  minuteAt,
  runTimeLine,
  snappedStart,
  timeboxHint,
  timeboxMinutes,
} from "../utils/timebox";
import type { DropPoint, DropTarget } from "./useSortable";

/**
 * Planen per Ziehen as one state (docs/timebox.md): nothing dragged; a quest
 * dragged, over the calendar at a start or not (`at` null); or dropped and
 * being saved, its preview still standing at its place until the day reads
 * anew. A new drag waits until the save is over.
 */
export type Timebox =
  | { kind: "idle" }
  | { kind: "dragging"; quest: QuestEntry; minutes: number; at: number | null }
  | { kind: "saving"; quest: QuestEntry; minutes: number; at: number };

/** What the day calendar draws while a quest is over it or being saved. */
export type TimeboxPreview = {
  title: string;
  start: number;
  end: number;
  saving: boolean;
};

/**
 * The day calendar's lane as a drop target for Heute's cards: only an open
 * quest lands there, a Daily's run and a Google event say why not. `place`
 * saves the drop (day, time, undo); `entryOf` finds the open entry a drag
 * names; nothing starts while it is `busy`.
 */
export function useTimeboxDrop(means: {
  entryOf: (drag: DragRef) => DayEntry | null;
  busy: (entry: DayEntry) => boolean;
  place: (quest: QuestEntry, start: number) => Promise<unknown>;
  notice: (line: string) => void;
  /** Minutes after midnight while the calendar shows today, else null. */
  now?: () => number | null;
}): {
  target: DropTarget;
  state: Ref<Timebox>;
  preview: ComputedRef<TimeboxPreview | null>;
  hint: ComputedRef<string | null>;
} {
  const state = ref<Timebox>({ kind: "idle" });

  const entryOf = (card: HTMLElement): DayEntry | null => {
    const drag = dragOf(card);
    return drag && means.entryOf(drag);
  };
  const questOf = (card: HTMLElement): QuestEntry | null => {
    const entry = entryOf(card);
    return entry?.kind === "quest" && entry.status === "pending" ? entry : null;
  };

  /** The quarter hour under the pointer for a block of `minutes`. */
  function startAt(lane: HTMLElement, point: DropPoint, minutes: number): number {
    const box = lane.getBoundingClientRect();
    const axis = {
      from: Number(lane.dataset.axisFrom ?? 6),
      to: Number(lane.dataset.axisTo ?? 24),
    };
    return snappedStart(minuteAt(point.y, box, axis), minutes);
  }

  const target: DropTarget = {
    selector: TIMEBOX_DROP,
    accepts: (card) => {
      const quest = questOf(card);
      return !!quest && state.value.kind !== "saving" && !means.busy(quest);
    },
    track: (card, lane, point) => {
      const current = state.value;
      if (current.kind === "saving") return;
      if (current.kind === "idle") {
        if (!lane) return;
        const quest = questOf(card);
        if (!quest) return;
        const minutes = timeboxMinutes(quest.plannedDurationMinutes);
        state.value = {
          kind: "dragging",
          quest,
          minutes,
          at: startAt(lane, point, minutes),
        };
        return;
      }
      const at = lane ? startAt(lane, point, current.minutes) : null;
      if (at !== current.at) state.value = { ...current, at };
    },
    onDrop: async (card, lane, point) => {
      const current = state.value;
      const quest = questOf(card);
      if (current.kind === "saving" || !quest || means.busy(quest)) return;
      const minutes = timeboxMinutes(quest.plannedDurationMinutes);
      const at =
        point !== null
          ? startAt(lane, point, minutes)
          : current.kind === "dragging"
            ? current.at
            : null;
      if (at === null) {
        state.value = { kind: "idle" };
        return;
      }
      state.value = { kind: "saving", quest, minutes, at };
      try {
        await means.place(quest, at);
      } finally {
        state.value = { kind: "idle" };
      }
    },
    onRefuse: (card) => {
      if (state.value.kind === "saving") return;
      state.value = { kind: "idle" };
      const entry = entryOf(card);
      if (!entry) return;
      if (entry.kind === "event") means.notice(eventStaysLine(entry.title));
      else if (entry.kind === "forecast")
        means.notice(forecastStaysLine(entry.title));
      else if (entry.kind === "run") means.notice(runTimeLine(entry.title));
    },
    onCancel: () => {
      if (state.value.kind === "dragging") state.value = { kind: "idle" };
    },
  };

  const preview = computed<TimeboxPreview | null>(() => {
    const current = state.value;
    if (current.kind === "idle" || current.at === null) return null;
    return {
      title: current.quest.title,
      start: current.at,
      end: Math.min(current.at + current.minutes, 24 * 60),
      saving: current.kind === "saving",
    };
  });
  const hint = computed(() => {
    const current = state.value;
    return current.kind === "dragging" && current.at !== null
      ? timeboxHint(current.quest.title, current.at, means.now?.() ?? null)
      : null;
  });

  return { target, state, preview, hint };
}
