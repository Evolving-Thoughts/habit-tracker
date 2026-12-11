<script setup lang="ts">
import {
  computed,
  nextTick,
  onBeforeUnmount,
  onDeactivated,
  onMounted,
  ref,
  useId,
  watch,
} from "vue";
import AppIcon from "./AppIcon.vue";
import CampaignChip from "./CampaignChip.vue";
import WorkLogDialog from "./WorkLogDialog.vue";
import { updateWorkLog, type WorkTarget } from "../api/work-logs.api";
import { updateTodo } from "../api/day-planner.api";
import type { TimeboxPreview } from "../composables/useTimeboxDrop";
import {
  DRAG_DISTANCE_PX,
  LIFT_VIBRATION_MS,
  TOUCH_HOLD_MS,
} from "../composables/useSortable";
import { withWorkLogSound } from "../composables/action-sounds";
import { notifyDataChanged } from "../composables/data-sync";
import { useDayClock } from "../composables/useDayClock";
import { useTimer } from "../composables/useTimer";
import { hrefOf } from "../routes";
import { useParentSession } from "../composables/useViewSession";
import type {
  Campaign,
  HistoryResponse,
  HistoryWorkLog,
} from "../types/history";
import { campaignMark } from "../utils/category-mark";
import { APP_TIME_ZONE, getCurrentDateInTimeZone } from "../utils/date";
import { dayLabel } from "../utils/history";
import { holdScroll } from "../utils/scroll-hold";
import {
  HOUR_REM,
  LOG_LINE_REM,
  axisHours,
  calendarBlocks,
  clockLabel,
  drawnEnd,
  formatDuration,
  liveBlock,
  liveLabel,
  liveStretch,
  logBlocks,
  logLabel,
  logLabelMode,
  logTimes,
  planBlocks,
  resizedEdge,
  wallTime,
  type CalendarBlock,
  type LogBlock,
  type LogLabelMode,
  type Placed,
} from "../utils/logbook";
import { blockMovedLine, snappedEnd, snappedStart } from "../utils/timebox";

type Day = HistoryResponse["days"][number];
type Edge = "start" | "end";

/**
 * One day on one hour axis (DESIGN.md › Tageskalender): appointments, timed
 * runs and Google events, the moments untimed entries were ticked off, and
 * the Logbuch's measured stretches, side by side where they overlap, with
 * a "Jetzt" line on today. Heute, the Kalender's day and each column of its
 * week use it.
 *
 * A Logbuch block opens "Abschnitt korrigieren" on a tap; its top and
 * bottom edges drag (pointer events, mouse and touch) to change start and
 * end on a 5-minute grid, never past the other edge and never into the
 * future; Escape cancels the drag. The dialog is the keyboard's way to the
 * same. A tap on empty time, or "Zeit nachtragen" in the head, adds time.
 *
 * While the stopwatch runs, its stretch stands in the Logbuch from its start
 * to now and grows, marked "läuft"; a tap opens the Fokus-Modus, and its
 * top edge drags like any other, moving the stopwatch's start (its end is
 * now). A block the stretch continues stays out of view behind it.
 *
 * A stretch under half an hour names itself on one line ("Lesen · 5 Min.");
 * one under a line's height is still drawn a line high, its campaign stripe
 * as long as it really was (DESIGN.md › Tageskalender).
 */
const props = withDefaults(
  defineProps<{
    day: Day;
    today: string;
    /** A column of the week: no head, no own hour labels, no own scrolling. */
    compact?: boolean;
    /** The hours the week's columns share; a single day finds its own. */
    hours?: { from: number; to: number };
    /** Stretches whose delete waits behind the undo toast: already out of view. */
    hiddenLogs?: ReadonlySet<number>;
    /**
     * Takes its natural height and scrolls with the page instead of in
     * itself; on open the page moves to now (Heute's Logbuch on a phone).
     */
    flow?: boolean;
    /** A quest dragged over the lane from Heute's list, where it would land. */
    dropPreview?: TimeboxPreview | null;
  }>(),
  {
    compact: false,
    hours: undefined,
    hiddenLogs: undefined,
    flow: false,
    dropPreview: null,
  },
);
const emit = defineEmits<{ removeLog: [log: HistoryWorkLog] }>();

const titleId = useId();
const isToday = computed(() => props.day.date === props.today);
/** Only what has begun can have been worked on. */
const isPastOrToday = computed(() => props.day.date <= props.today);

/* Minutes since midnight in Berlin, moved on each minute while it is today. */
const now = useDayClock((minutes) =>
  isToday.value && minutes < 1439 ? minutes + 1 : null,
);
/** No stretch reaches past now; a past day ends at midnight. */
const latest = computed(() => (isToday.value ? now.value : 24 * 60));

const timer = useTimer();
/** The campaign of the stopwatch's quest or run, as the day names it. */
function campaignOf(kind: "todo" | "occurrence", id: number): Campaign | null {
  const type = kind === "todo" ? "todo" : "habit";
  const entry = [...props.day.items, ...(props.day.planned ?? [])].find(
    (item) => item.type === type && item.id === id,
  );
  const logged = (props.day.work.logs ?? []).find((log) =>
    kind === "todo" ? log.todoId === id : log.occurrenceId === id,
  );
  return entry?.campaign ?? logged?.campaign ?? null;
}
/* The stopwatch's running stretch on this day; it grows with the clock. */
const live = computed(() => {
  const current = timer?.timer.value ?? null;
  if (!isPastOrToday.value || !current) return null;
  // Read so the stretch grows each minute.
  void now.value;
  const stretch = liveStretch(
    current,
    new Date(),
    campaignOf(current.kind, current.targetId),
  );
  if (!stretch) return null;
  const block = liveBlock(stretch, props.day.date, latest.value);
  return block && { stretch, block };
});
const logs = computed(() =>
  (props.day.work.logs ?? []).filter(
    (log) =>
      !props.hiddenLogs?.has(log.id) && log.id !== live.value?.stretch.replaces,
  ),
);
/*
 * The day's total comes from the server, which still counts a stretch whose
 * delete is held back. Until the delete went through, the head shows no
 * figure rather than one that is about to be wrong.
 */
const holdsBack = computed(() =>
  (props.day.work.logs ?? []).some((log) => props.hiddenLogs?.has(log.id)),
);
// Without the held-back stretches, so an entry measured only by them shows
// as done (or as its appointment) instead of vanishing until the undo ends.
const plan = computed(() =>
  planBlocks({ ...props.day, work: { ...props.day.work, logs: logs.value } }),
);
const stretches = computed(() =>
  isPastOrToday.value
    ? [
        ...logBlocks({ ...props.day.work, logs: logs.value }, props.day.date),
        ...(live.value ? [live.value.block] : []),
      ]
    : [],
);
const blocks = computed(() => calendarBlocks(plan.value, stretches.value));
const axis = computed(
  () => props.hours ?? axisHours([...plan.value, ...stretches.value]),
);
const hourMarks = computed(() =>
  Array.from(
    { length: axis.value.to - axis.value.from + 1 },
    (_, index) => axis.value.from + index,
  ),
);
/** A short block late at night is drawn past the last hour line. */
const overflow = computed(() =>
  Math.max(
    0,
    ...[...plan.value, ...stretches.value].map(
      (block) => drawnEnd(block) - axis.value.to * 60,
    ),
  ),
);
const showsNow = computed(
  () => isToday.value && now.value >= axis.value.from * 60,
);

/** Entries of the day that can take a manual work log. */
const targets = computed<WorkTarget[]>(() => {
  if (!isPastOrToday.value) return [];
  const seen = new Set<string>();
  return [...props.day.items, ...(props.day.planned ?? [])].flatMap(
    (entry) => {
      if (entry.id === null) return [];
      const kind =
        entry.type === "todo" ? ("todo" as const) : ("occurrence" as const);
      const key = `${kind}-${entry.id}`;
      if (seen.has(key)) return [];
      seen.add(key);
      return [{ kind, targetId: entry.id, title: entry.title }];
    },
  );
});

/* Saving a dragged edge, inside the view's session: it reloads the view. */
const error = ref<string | null>(null);
const announcement = ref("");
const { writeShown, isWriting } = useParentSession().childWrites(error);

/* The dialog: correct a stretch, or add time. */
type Dialog =
  | { kind: "edit"; log: HistoryWorkLog }
  | { kind: "add"; from?: string; to?: string };
/*
 * One thing at a time: an edge of a stretch dragged, an appointment's block
 * pressed (waiting for a finger's hold or a mouse's first pixels) or
 * dragged, or a dialog open; never two.
 */
const interaction = ref<
  | { kind: "drag"; drag: Drag }
  | { kind: "press"; press: BlockPress }
  | { kind: "block"; drag: BlockDrag }
  | { kind: "dialog"; dialog: Dialog }
  | null
>(null);
const dialog = computed(() =>
  interaction.value?.kind === "dialog" ? interaction.value.dialog : null,
);
let opener: HTMLElement | null = null;
function openDialog(next: Dialog, from?: EventTarget | null): void {
  if (interaction.value) return;
  opener = from instanceof HTMLElement ? from : null;
  interaction.value = { kind: "dialog", dialog: next };
}
function closeDialog(): void {
  if (interaction.value?.kind === "dialog") interaction.value = null;
}
const returnFocus = (): HTMLElement | null =>
  opener?.isConnected ? opener : root.value?.querySelector("h2") ?? null;
function removeLog(log: HistoryWorkLog): void {
  // The block leaves; the focus goes to the head of the column.
  opener = null;
  emit("removeLog", log);
}

const root = ref<HTMLElement | null>(null);
const lane = ref<HTMLElement | null>(null);
const scroller = ref<HTMLElement | null>(null);

/** Minutes one pixel of the axis stands for. */
function minutesPerPixel(): number {
  const height = lane.value?.getBoundingClientRect().height ?? 0;
  const total = (axis.value.to - axis.value.from) * 60;
  if (height > 0) return total / height;
  const rem =
    parseFloat(getComputedStyle(document.documentElement).fontSize) || 16;
  return 60 / (HOUR_REM * rem);
}

/*
 * A tap on empty time adds a stretch there: from the quarter hour tapped,
 * for half an hour, never into the future.
 */
function onLaneClick(event: MouseEvent): void {
  if (!targets.value.length || !lane.value) return;
  const target = event.target as HTMLElement | null;
  if (target?.closest("li")) return;
  const offset = event.clientY - lane.value.getBoundingClientRect().top;
  const at =
    Math.floor((axis.value.from * 60 + offset * minutesPerPixel()) / 15) * 15;
  const until = Math.min(at + 30, latest.value);
  if (at < 0 || until - at < 5) return;
  openDialog({ kind: "add", from: clockLabel(at), to: clockLabel(until) });
}

/* Resizing a Logbuch block by its edges. */
type Drag = {
  log: HistoryWorkLog;
  /** The stopwatch's running stretch: saving moves the stopwatch's start. */
  live: boolean;
  edge: Edge;
  pointerId: number;
  y: number;
  scale: number;
  original: { start: number; end: number };
  start: number;
  end: number;
  handle: HTMLElement;
};
const drag = computed(() =>
  interaction.value?.kind === "drag" ? interaction.value.drag : null,
);
/** After a save the block keeps its new place until the reload brings it. */
const settled = ref<{ id: number; start: number; end: number } | null>(null);

/**
 * Only an edge on this day can move; one on the day before or after stays.
 * The running stretch ends now: only its start moves.
 */
function movable(block: LogBlock, edge: Edge): boolean {
  if (block.live && edge === "end") return false;
  const day = (instant: string) =>
    getCurrentDateInTimeZone(APP_TIME_ZONE, new Date(instant));
  return edge === "start"
    ? day(block.log.startedAt) === props.day.date
    : day(block.log.endedAt) === props.day.date;
}

function startResize(event: PointerEvent, block: LogBlock, edge: Edge): void {
  if (event.button !== 0 || interaction.value || isWriting(writeKey(block)))
    return;
  event.preventDefault();
  event.stopPropagation();
  const handle = event.currentTarget as HTMLElement;
  handle.setPointerCapture?.(event.pointerId);
  interaction.value = {
    kind: "drag",
    drag: {
      log: block.log,
      live: block.live === true,
      edge,
      pointerId: event.pointerId,
      y: event.clientY,
      scale: minutesPerPixel(),
      original: { start: block.start, end: block.end },
      start: block.start,
      end: block.end,
      handle,
    },
  };
  error.value = null;
  window.addEventListener("keydown", onDragKey, true);
}
function moveResize(event: PointerEvent): void {
  const current = drag.value;
  if (!current || event.pointerId !== current.pointerId) return;
  const delta = (event.clientY - current.y) * current.scale;
  const from = current.original[current.edge];
  current[current.edge] = resizedEdge(
    current.edge,
    from + delta,
    current.original,
    latest.value,
  );
}
function stopDrag(): Drag | null {
  const current = drag.value;
  if (!current) return null;
  window.removeEventListener("keydown", onDragKey, true);
  if (current.handle.hasPointerCapture?.(current.pointerId))
    current.handle.releasePointerCapture(current.pointerId);
  interaction.value = null;
  return current;
}
function endResize(event: PointerEvent): void {
  if (!drag.value || event.pointerId !== drag.value.pointerId) return;
  const done = stopDrag();
  if (
    done &&
    (done.start !== done.original.start || done.end !== done.original.end)
  )
    void saveResize(done);
}
function onDragKey(event: KeyboardEvent): void {
  if (event.key !== "Escape") return;
  event.preventDefault();
  event.stopPropagation();
  stopDrag();
}
/*
 * An own appointment's block (DESIGN.md › Tageskalender): the block moves
 * its time, its bottom edge its Soll, on the quarter-hour grid; the block
 * names its times live, Escape cancels, a status line says the result. A
 * mouse moves it after a few pixels; a finger first holds it, so a swipe
 * still scrolls. The quest's editor is the keyboard's way to the same.
 */
type BlockMode = "move" | "end";
type BlockPress = {
  todoId: number;
  title: string;
  original: { start: number; end: number };
  pointerId: number;
  x: number;
  y: number;
  touch: boolean;
  timer: ReturnType<typeof setTimeout> | null;
  handle: HTMLElement;
};
type BlockDrag = {
  todoId: number;
  title: string;
  mode: BlockMode;
  pointerId: number;
  y: number;
  scale: number;
  original: { start: number; end: number };
  start: number;
  end: number;
  handle: HTMLElement;
};
const blockDrag = computed(() =>
  interaction.value?.kind === "block" ? interaction.value.drag : null,
);
/** After a save the block keeps its new place until the reload brings it. */
const settledPlan = ref<{ todoId: number; start: number; end: number } | null>(
  null,
);

/** While a finger moves a block, the page does not scroll under it. */
function holdScrollStill(event: TouchEvent): void {
  if (interaction.value?.kind === "block") event.preventDefault();
}

function liftBlock(press: BlockPress, mode: BlockMode): void {
  if (press.timer) clearTimeout(press.timer);
  interaction.value = {
    kind: "block",
    drag: {
      todoId: press.todoId,
      title: press.title,
      mode,
      pointerId: press.pointerId,
      y: press.y,
      scale: minutesPerPixel(),
      original: press.original,
      start: press.original.start,
      end: press.original.end,
      handle: press.handle,
    },
  };
  if (!press.handle.hasPointerCapture?.(press.pointerId))
    press.handle.setPointerCapture?.(press.pointerId);
  press.handle.addEventListener("touchmove", holdScrollStill, {
    passive: false,
  });
  error.value = null;
  window.addEventListener("keydown", onBlockKey, true);
}

function pressBlock(
  event: PointerEvent,
  block: Placed<CalendarBlock>,
  mode: BlockMode,
): void {
  if (
    block.kind !== "plan" ||
    block.todoId === undefined ||
    event.button !== 0 ||
    interaction.value ||
    isWriting(`todo-${block.todoId}`)
  )
    return;
  event.stopPropagation();
  const handle = event.currentTarget as HTMLElement;
  const press: BlockPress = {
    todoId: block.todoId,
    title: block.title,
    original: { start: block.start, end: block.end },
    pointerId: event.pointerId,
    x: event.clientX,
    y: event.clientY,
    touch: event.pointerType === "touch",
    timer: null,
    handle,
  };
  // The bottom edge is a handle of its own: it drags at once.
  if (mode === "end") {
    event.preventDefault();
    liftBlock(press, "end");
    return;
  }
  if (press.touch)
    press.timer = setTimeout(() => {
      if (interaction.value?.kind !== "press") return;
      navigator.vibrate?.(LIFT_VIBRATION_MS);
      liftBlock(interaction.value.press, "move");
    }, TOUCH_HOLD_MS);
  else handle.setPointerCapture?.(event.pointerId);
  interaction.value = { kind: "press", press };
}

function moveBlock(event: PointerEvent): void {
  const current = interaction.value;
  if (current?.kind === "press") {
    const { press } = current;
    if (event.pointerId !== press.pointerId) return;
    const distance = Math.hypot(event.clientX - press.x, event.clientY - press.y);
    // A finger that moves before its hold is over scrolls instead.
    if (press.touch && distance > 5) endPress();
    else if (!press.touch && distance >= DRAG_DISTANCE_PX)
      liftBlock(press, "move");
    return;
  }
  const drag = blockDrag.value;
  if (!drag || event.pointerId !== drag.pointerId) return;
  const delta = (event.clientY - drag.y) * drag.scale;
  if (drag.mode === "end") {
    drag.end = snappedEnd(drag.original.end + delta, drag.original.start);
    return;
  }
  const length = drag.original.end - drag.original.start;
  drag.start = snappedStart(drag.original.start + delta, length);
  drag.end = drag.start + length;
}

function endPress(): void {
  const current = interaction.value;
  if (current?.kind !== "press") return;
  if (current.press.timer) clearTimeout(current.press.timer);
  const { handle, pointerId } = current.press;
  if (handle.hasPointerCapture?.(pointerId)) handle.releasePointerCapture(pointerId);
  interaction.value = null;
}

function stopBlock(): BlockDrag | null {
  endPress();
  const drag = blockDrag.value;
  if (!drag) return null;
  window.removeEventListener("keydown", onBlockKey, true);
  drag.handle.removeEventListener("touchmove", holdScrollStill);
  if (drag.handle.hasPointerCapture?.(drag.pointerId))
    drag.handle.releasePointerCapture(drag.pointerId);
  interaction.value = null;
  return drag;
}

function releaseBlock(event: PointerEvent): void {
  const current = interaction.value;
  if (current?.kind === "press") {
    if (event.pointerId === current.press.pointerId) endPress();
    return;
  }
  if (!blockDrag.value || event.pointerId !== blockDrag.value.pointerId) return;
  const done = stopBlock();
  if (
    done &&
    (done.start !== done.original.start || done.end !== done.original.end)
  )
    void saveBlock(done);
}

function onBlockKey(event: KeyboardEvent): void {
  if (event.key !== "Escape") return;
  event.preventDefault();
  event.stopPropagation();
  stopBlock();
}

async function saveBlock(done: BlockDrag): Promise<void> {
  const change =
    done.mode === "move"
      ? { timeOfDay: clockLabel(done.start) }
      : { plannedDurationMinutes: done.end - done.start };
  const saved = await writeShown(
    () => {
      settledPlan.value = {
        todoId: done.todoId,
        start: done.start,
        end: done.end,
      };
      return () => (settledPlan.value = null);
    },
    () => updateTodo(done.todoId, change),
    {
      key: `todo-${done.todoId}`,
      fallbackError: "Der Termin konnte nicht verschoben werden.",
      reloadOnFailure: false,
    },
  );
  if (!saved) return;
  settledPlan.value = null;
  announcement.value = blockMovedLine(done.title, done.start, done.end);
}

onBeforeUnmount(() => {
  stopDrag();
  stopBlock();
});
// Heute hidden behind another view (KeepAlive): a drag ends, a dialog closes.
onDeactivated(() => {
  stopDrag();
  stopBlock();
  closeDialog();
});

const writeKey = (block: { log: HistoryWorkLog; live?: boolean }) =>
  block.live ? "live" : `log-${block.log.id}`;

async function saveResize(done: Drag): Promise<void> {
  if (done.live) return saveLiveStart(done);
  const { log } = done;
  const startedAt =
    done.edge === "start" ? wallTime(props.day.date, done.start) : log.startedAt;
  const endedAt =
    done.edge === "end" ? wallTime(props.day.date, done.end) : log.endedAt;
  if (!startedAt || !endedAt) {
    error.value = "Diese Uhrzeit gibt es an diesem Tag nicht.";
    return;
  }
  // Shown at once; a single PATCH lands whole or not at all, so a refusal
  // only takes it back.
  const saved = await writeShown(
    () => {
      settled.value = { id: log.id, start: done.start, end: done.end };
      return () => (settled.value = null);
    },
    () => withWorkLogSound(() => updateWorkLog(log.id, { startedAt, endedAt })),
    {
      key: `log-${log.id}`,
      fallbackError: "Der Abschnitt konnte nicht geändert werden.",
      // The stopwatch on the same quest counts on from the corrected time.
      notify: notifyDataChanged,
      reloadOnFailure: false,
    },
  );
  if (!saved) return;
  // The reload has brought the new times.
  settled.value = null;
  announcement.value = `„${log.title}“ geht jetzt von ${clockLabel(done.start)} bis ${clockLabel(done.end)}.`;
}

/*
 * The running stretch started earlier or later: the stopwatch moves its
 * start (and its time) with it; its answer brings the new start.
 */
async function saveLiveStart(done: Drag): Promise<void> {
  const startedAt = wallTime(props.day.date, done.start);
  const current = live.value?.stretch;
  if (!startedAt || !current || !timer) {
    error.value = startedAt
      ? "Die Stoppuhr läuft nicht mehr."
      : "Diese Uhrzeit gibt es an diesem Tag nicht.";
    return;
  }
  const saved = await writeShown(
    () => {
      settled.value = { id: done.log.id, start: done.start, end: done.end };
      return () => (settled.value = null);
    },
    () => timer.moveStart(startedAt, current.timerId),
    {
      key: "live",
      fallbackError: "Der Start der Stoppuhr konnte nicht verschoben werden.",
      // The stopwatch's own answer tells the other views.
      notify: null,
      reloadOnFailure: false,
    },
  );
  settled.value = null;
  if (saved)
    announcement.value = `„${done.log.title}“ läuft jetzt seit ${clockLabel(done.start)}.`;
}

function openLive(): void {
  window.location.hash = hrefOf("focus");
}

/** Where a block is drawn: dragged and just saved blocks at their new times. */
function span(block: Placed<CalendarBlock>): { start: number; end: number } {
  if (block.kind !== "log") {
    if (block.todoId === undefined) return block;
    const moving = blockDrag.value;
    if (moving?.todoId === block.todoId) return moving;
    if (settledPlan.value?.todoId === block.todoId) return settledPlan.value;
    return block;
  }
  const current = drag.value;
  if (current?.log.id === block.log.id) return current;
  // The running stretch keeps growing to now from its new start.
  if (settled.value?.id === block.log.id)
    return block.live
      ? {
          start: settled.value.start,
          end: Math.max(settled.value.start, block.end),
        }
      : settled.value;
  return block;
}
function place(block: Placed<CalendarBlock>) {
  const { start, end } = span(block);
  return {
    "--top": start - axis.value.from * 60,
    "--length": end - start,
    "--column": block.column,
    "--columns": block.columns,
  };
}
const resizing = (block: Placed<CalendarBlock>) =>
  block.kind === "log"
    ? drag.value?.log.id === block.log.id
    : block.todoId !== undefined && blockDrag.value?.todoId === block.todoId;
/** An appointment's time as drawn: live while its block is dragged. */
function planTime(block: Placed<CalendarBlock> & { kind: "plan" }): string {
  if (!resizing(block)) return block.time;
  const { start, end } = span(block);
  return `${clockLabel(start)}–${clockLabel(end)}`;
}
/** Where a quest dragged from Heute's list would land on the lane. */
const previewStyle = computed(() =>
  props.dropPreview
    ? {
        "--top": props.dropPreview.start - axis.value.from * 60,
        "--length": props.dropPreview.end - props.dropPreview.start,
      }
    : null,
);
/**
 * A one-line label adds the length only with the lane's whole width: where
 * stretches share it, the title is what tells them apart (the length is in
 * the tooltip, the label and the dialog).
 */
const showsLength = (block: Placed<CalendarBlock>) =>
  !props.compact && block.columns === 1;
/** How a Logbuch block labels itself at its drawn length; none for the plan. */
function logMode(block: Placed<CalendarBlock>): LogLabelMode | null {
  if (block.kind !== "log") return null;
  const { start, end } = span(block);
  return logLabelMode(end - start);
}
/** The live time of a block being dragged, else its stored times. */
function blockTimes(block: Placed<CalendarBlock> & { kind: "log" }): string {
  if (block.live && !resizing(block))
    return `seit ${logTimes(block.log).slice(0, 5)}`;
  if (block.live) return `seit ${clockLabel(span(block).start)}`;
  if (!resizing(block)) return logTimes(block.log);
  const { start, end } = span(block);
  return `${clockLabel(start)}–${clockLabel(end)}`;
}
const stripe = (log: HistoryWorkLog) =>
  campaignMark(log.campaign) ?? "var(--color-mark-none)";

/* Opens on now, on today, or on the first entry, else on the morning. */
async function scrollToStart(): Promise<void> {
  await nextTick();
  const element = scroller.value;
  if (!element || props.compact) return;
  const first = Math.min(
    ...[...plan.value, ...stretches.value].map((block) => block.start),
  );
  const target = isToday.value
    ? now.value - 90
    : Number.isFinite(first)
      ? first - 30
      : 8 * 60;
  const offset = Math.max(
    0,
    (target - axis.value.from * 60) / minutesPerPixel(),
  );
  if (props.flow) scrollPageTo(offset);
  else element.scrollTop = offset;
}

/*
 * In the page's flow the page itself moves, and only when the moment asked
 * for would lie below the first screen; it is held there while the rest of
 * the view settles, like a section a link points to.
 */
function scrollPageTo(offset: number): void {
  const at = () =>
    (lane.value?.getBoundingClientRect().top ?? 0) + window.scrollY + offset;
  if (at() < window.innerHeight * 0.5) return;
  holdScroll(at);
  window.scrollTo({ top: at(), behavior: "instant" });
}
onMounted(scrollToStart);
watch(
  () => props.day.date,
  () => {
    stopDrag();
    stopBlock();
    closeDialog();
    error.value = null;
    void scrollToStart();
  },
);
</script>

<template>
  <section
    ref="root"
    class="day-calendar"
    :class="{
      'day-calendar--compact': compact,
      'day-calendar--flow': flow,
      'day-calendar--today': isToday,
    }"
    :aria-labelledby="compact ? undefined : titleId"
    :aria-label="compact ? dayLabel(day.date) : undefined"
    :style="{
      '--hour': `${HOUR_REM}rem`,
      '--log-line': `${LOG_LINE_REM}rem`,
      '--from': axis.from,
      '--hours': axis.to - axis.from,
      '--overflow': overflow,
    }"
  >
    <header v-if="!compact" class="day-calendar__head">
      <h2 :id="titleId" class="day-calendar__title" tabindex="-1">
        <template v-if="isPastOrToday">
          Logbuch
          <span v-if="day.work.minutes && !holdsBack" class="count">{{
            formatDuration(day.work.minutes)
          }}</span>
        </template>
        <template v-else>Termine</template>
      </h2>
      <button
        v-if="targets.length"
        type="button"
        class="btn btn--quiet day-calendar__add"
        @click="openDialog({ kind: 'add' }, $event.currentTarget)"
      >
        <AppIcon name="plus" />Zeit nachtragen
      </button>
    </header>
    <p v-if="error" class="form-error day-calendar__error" role="alert">
      {{ error }}
    </p>
    <div ref="scroller" class="day-calendar__scroller">
      <div class="day-calendar__axis">
        <div v-if="!compact" class="day-calendar__hours" aria-hidden="true">
          <span
            v-for="hour in hourMarks"
            :key="hour"
            :style="{ '--at': hour - axis.from }"
            >{{ String(hour).padStart(2, "0") }}:00</span
          >
          <span
            v-if="showsNow"
            class="day-calendar__now-time"
            :style="{ '--minute-at': now - axis.from * 60 }"
            >{{ clockLabel(now) }}</span
          >
        </div>
        <div
          ref="lane"
          class="day-calendar__lane"
          :class="{ 'day-calendar__lane--addable': targets.length }"
          data-timebox-lane
          :data-axis-from="axis.from"
          :data-axis-to="axis.to"
          @click="onLaneClick"
        >
          <ol class="day-calendar__blocks" aria-label="Zeitachse">
            <li
              v-for="block in blocks"
              :key="block.key"
              class="day-calendar__slot"
              :class="{
                'day-calendar__slot--log': block.kind === 'log',
                'day-calendar__slot--line': logMode(block) === 'line',
                'day-calendar__slot--chip': logMode(block) === 'chip',
                'day-calendar__slot--mark':
                  block.kind === 'plan' && block.source === 'done',
                'day-calendar__slot--resizing': resizing(block),
              }"
              :style="place(block)"
            >
              <template v-if="block.kind === 'plan'">
                <!-- A record of a moment, not a control: the dot of the history rows. -->
                <!-- Read as one phrase: "Titel, erledigt um 15:59". -->
                <div v-if="block.source === 'done'" class="done-mark">
                  <span class="done-mark__dot" aria-hidden="true"
                    ><AppIcon name="check"
                  /></span>
                  <span class="day-calendar__title-text" aria-hidden="true">{{
                    block.title
                  }}</span>
                  <span class="visually-hidden"
                    >{{ block.title }}, erledigt um {{ block.time }}</span
                  >
                </div>
                <!-- An own quest's block drags by pointer; its editor is the keyboard's way. -->
                <div
                  v-else
                  class="plan-block"
                  :class="{
                    'plan-block--event': block.source === 'event',
                    'plan-block--movable': block.todoId !== undefined,
                  }"
                  :data-no-swipe="block.todoId !== undefined ? '' : undefined"
                  @pointerdown="pressBlock($event, block, 'move')"
                  @pointermove="moveBlock"
                  @pointerup="releaseBlock"
                  @pointercancel="stopBlock"
                  @lostpointercapture="releaseBlock"
                >
                  <strong class="day-calendar__title-text">{{
                    block.title
                  }}</strong>
                  <span class="day-calendar__meta"
                    >{{ planTime(block)
                    }}<template v-if="block.source === 'event'">
                      · Google</template
                    ></span
                  >
                </div>
                <span
                  v-if="block.source !== 'done' && block.todoId !== undefined"
                  class="log-handle log-handle--end plan-handle"
                  data-no-swipe
                  aria-hidden="true"
                  @pointerdown="pressBlock($event, block, 'end')"
                  @pointermove="moveBlock"
                  @pointerup="releaseBlock"
                  @pointercancel="stopBlock"
                />
              </template>
              <template v-else>
                <button
                  type="button"
                  class="log-block"
                  :class="{ 'log-block--live': block.live }"
                  :style="{ '--campaign-mark': stripe(block.log) }"
                  :title="
                    block.live ? liveLabel(block.log) : logLabel(block.log)
                  "
                  :aria-label="
                    block.live
                      ? `${liveLabel(block.log)}, Fokus-Modus öffnen`
                      : `${logLabel(block.log)}, korrigieren`
                  "
                  @click="
                    block.live
                      ? openLive()
                      : openDialog(
                          { kind: 'edit', log: block.log },
                          $event.currentTarget,
                        )
                  "
                >
                  <template v-if="logMode(block) === 'full'">
                    <strong class="day-calendar__title-text">{{
                      block.log.title
                    }}</strong>
                    <span class="day-calendar__meta">{{
                      blockTimes(block)
                    }}</span>
                    <span v-if="block.live" class="log-block__running"
                      ><i aria-hidden="true" />läuft</span
                    >
                    <CampaignChip
                      v-if="block.log.campaign && !compact"
                      class="log-block__chip"
                      :campaign="block.log.campaign"
                    />
                  </template>
                  <!-- Short: one line at the usual size, "Lesen · 5 Min.". -->
                  <span v-else class="log-block__line">
                    <i
                      v-if="block.live"
                      class="log-block__dot"
                      aria-hidden="true"
                    />
                    <strong class="day-calendar__title-text">{{
                      block.log.title
                    }}</strong
                    ><template v-if="block.live && !resizing(block)"
                      ><span
                        v-if="showsLength(block)"
                        class="log-block__running"
                        >läuft</span
                      ></template
                    ><template v-else-if="showsLength(block) || resizing(block)"
                      >{{ " " }}<span class="day-calendar__meta"
                        >· {{
                          resizing(block)
                            ? blockTimes(block)
                            : formatDuration(block.log.minutes)
                        }}</span
                      ></template
                    >
                  </span>
                </button>
                <!-- Pointer only; the dialog is the keyboard's way to the same. -->
                <span
                  v-if="movable(block, 'start')"
                  class="log-handle log-handle--start"
                  data-no-swipe
                  aria-hidden="true"
                  @pointerdown="startResize($event, block, 'start')"
                  @pointermove="moveResize"
                  @pointerup="endResize"
                  @pointercancel="stopDrag"
                />
                <span
                  v-if="movable(block, 'end')"
                  class="log-handle log-handle--end"
                  data-no-swipe
                  aria-hidden="true"
                  @pointerdown="startResize($event, block, 'end')"
                  @pointermove="moveResize"
                  @pointerup="endResize"
                  @pointercancel="stopDrag"
                />
              </template>
            </li>
          </ol>
          <!-- Where a quest dragged from the list would land: dashed, not yet there. -->
          <div
            v-if="dropPreview && previewStyle"
            class="drop-preview"
            :class="{ 'drop-preview--saving': dropPreview.saving }"
            :style="previewStyle"
            aria-hidden="true"
          >
            <strong class="day-calendar__title-text">{{
              dropPreview.title
            }}</strong>
            <span class="day-calendar__meta"
              >{{ clockLabel(dropPreview.start) }}–{{
                clockLabel(dropPreview.end)
              }}</span
            >
          </div>
          <div
            v-if="showsNow"
            class="day-calendar__now"
            :style="{ '--minute-at': now - axis.from * 60 }"
            aria-hidden="true"
          />
        </div>
      </div>
    </div>
    <p class="visually-hidden" role="status">{{ announcement }}</p>
    <WorkLogDialog
      v-if="dialog"
      :date="day.date"
      :log="dialog.kind === 'edit' ? dialog.log : null"
      :targets="targets"
      :from="dialog.kind === 'add' ? dialog.from : undefined"
      :to="dialog.kind === 'add' ? dialog.to : undefined"
      :return-focus="returnFocus"
      @remove="removeLog"
      @close="closeDialog"
    />
  </section>
</template>

<style scoped>
.day-calendar {
  --minute: calc(var(--hour) / 60);

  display: flex;
  flex-direction: column;
  min-height: 0;
}

.day-calendar__head {
  display: flex;
  flex-wrap: wrap;
  gap: var(--space-1) var(--space-2);
  align-items: center;
  justify-content: space-between;
  margin-bottom: var(--space-2);
}

.day-calendar__title {
  margin: 0;
  font-size: 1.125rem;
  font-weight: 800;
}

/* Quiet, like the other side ways of the day. */
.day-calendar__add {
  margin-right: calc(var(--space-3) * -1);
}

.day-calendar__error {
  margin: 0 0 var(--space-2);
}

/* A single day scrolls in its own column; the week scrolls all of them. */
.day-calendar__scroller {
  flex: 1 1 auto;
  min-height: 0;
  overflow-y: auto;
  overscroll-behavior: contain;
  border-radius: var(--radius-card);
  background: var(--color-surface-faint);
}

.day-calendar--compact .day-calendar__scroller {
  overflow: visible;
  border-radius: 0;
  background: transparent;
}

/* In the page's flow: its natural height, no scroll area inside the page. */
.day-calendar--flow .day-calendar__scroller {
  overflow: clip;
}

.day-calendar__axis {
  position: relative;
  display: grid;
  grid-template-columns: 2.75rem minmax(0, 1fr);
  gap: var(--space-2);
  height: calc(var(--hours) * var(--hour));
  /* Room for the first label above the first line and blocks drawn past the last. */
  margin: var(--space-3) var(--space-2)
    calc(var(--space-3) + var(--overflow) * var(--minute)) 0;
}

.day-calendar--compact .day-calendar__axis {
  grid-template-columns: minmax(0, 1fr);
  margin: 0;
}

.day-calendar__hours {
  position: relative;
}

.day-calendar__hours > span {
  position: absolute;
  top: calc(var(--at) * var(--hour));
  right: 0;
  color: var(--color-ink-soft);
  font-size: 0.75rem;
  font-weight: 700;
  font-variant-numeric: tabular-nums;
  line-height: 1;
  transform: translateY(-50%);
}

/* The time on the "Jetzt" line, in ink over the hour it passes. */
.day-calendar__hours > .day-calendar__now-time {
  top: calc(var(--minute-at) * var(--minute));
  padding: 0.125rem 0;
  background: var(--color-ground);
  color: var(--color-ink);
  font-weight: 800;
}

.day-calendar__lane {
  position: relative;
  border-top: 1px solid var(--color-line);
  background: repeating-linear-gradient(
    to bottom,
    transparent 0 calc(var(--hour) - 1px),
    var(--color-line) calc(var(--hour) - 1px) var(--hour)
  );
}

.day-calendar__lane--addable {
  cursor: copy;
}

.day-calendar__blocks {
  position: absolute;
  inset: 0;
  margin: 0;
  padding: 0;
  list-style: none;
}

/* The "Jetzt" line: ink, never orange; a dot where it starts. */
.day-calendar__now {
  position: absolute;
  z-index: 2;
  top: calc(var(--minute-at) * var(--minute));
  right: 0;
  left: 0;
  height: 2px;
  margin-top: -1px;
  border-radius: 2px;
  background: var(--color-ink);
  pointer-events: none;
}

.day-calendar__now::before {
  position: absolute;
  top: 50%;
  left: -0.25rem;
  width: 0.5rem;
  height: 0.5rem;
  border-radius: 50%;
  background: var(--color-ink);
  content: "";
  transform: translateY(-50%);
}

/* Never smaller than a tap target, so a short stretch can still be reached. */
.day-calendar__slot {
  position: absolute;
  top: calc(var(--top) * var(--minute));
  left: calc(var(--column) / var(--columns) * 100%);
  width: calc(100% / var(--columns));
  height: max(calc(var(--tap) + 2px), calc(var(--length) * var(--minute)));
  padding: 1px;
  cursor: default;
}

/*
 * A stretch is drawn as long as it was, but never lower than one line of
 * its label: a shorter one keeps its real length in its stripe.
 */
.day-calendar__slot--log {
  height: max(var(--log-line), calc(var(--length) * var(--minute)));
  padding: 0 1px;
}

.day-calendar__slot--log .log-block {
  padding-block: 0;
}

.day-calendar__slot--log .log-handle {
  height: min(25%, 0.625rem);
}

/* One line high, too low for two edges: start on the left, end on the right. */
.day-calendar__slot--chip .log-handle {
  top: 50%;
  width: 22%;
  height: var(--tap);
  transform: translateY(-50%);
}

.day-calendar__slot--chip .log-handle--start {
  right: auto;
}

.day-calendar__slot--chip .log-handle--end {
  left: auto;
}

/*
 * The middle of such a block takes a tap a finger high; on a touch screen
 * every block does, its edges' handles stay on top. The block looks the
 * same; only where it can be touched grows.
 */
.day-calendar__slot--chip .log-block::after {
  position: absolute;
  top: 50%;
  height: var(--tap);
  content: "";
  inset-inline: 24%;
  transform: translateY(-50%);
}

@media (pointer: coarse) {
  .day-calendar__slot--log .log-block::after {
    position: absolute;
    top: 50%;
    height: max(100%, var(--tap));
    content: "";
    inset-inline: 24%;
    transform: translateY(-50%);
  }
}

/* A completion is a moment, not a stretch: a slim mark, nothing to tap. */
.day-calendar__slot--mark {
  height: calc(1.5rem + 2px);
}

.day-calendar__slot--resizing {
  z-index: 3;
}

.done-mark {
  display: flex;
  gap: 0.375rem;
  align-items: center;
  height: 100%;
  overflow: hidden;
  padding: 0 0.375rem 0 0.25rem;
  border-radius: var(--radius-pill);
  background: var(--color-surface-flat);
  color: var(--color-ink-muted);
}

/* The filled dot of the history rows: a state, never orange. */
.done-mark__dot {
  display: grid;
  flex: none;
  width: 1rem;
  height: 1rem;
  place-items: center;
  border-radius: 50%;
  background: var(--color-ink-muted);
  color: var(--color-surface);
}

.done-mark__dot :deep(svg) {
  width: 0.6875rem;
  height: 0.6875rem;
  stroke-width: 3.5;
}

.plan-block,
.log-block {
  display: flex;
  flex-direction: column;
  gap: 0.125rem;
  align-items: flex-start;
  width: 100%;
  height: 100%;
  overflow: hidden;
  padding: 0.25rem 0.375rem 0.25rem 0.625rem;
  border-radius: 0.625rem;
  color: var(--color-ink);
  text-align: left;
}

/* Planned, not measured: the half-white of appointments elsewhere. */
.plan-block {
  background: var(--color-surface-flat);
  box-shadow: inset 0 0 0 1px var(--color-line);
}

/* Read-only events of a Google calendar: the same block without its edge. */
.plan-block--event {
  box-shadow: none;
}

/* An own quest's appointment moves by dragging; a finger holds it first. */
.plan-block--movable {
  cursor: grab;
  -webkit-user-select: none;
  user-select: none;
}

.day-calendar__slot--resizing .plan-block {
  background: var(--color-surface);
  box-shadow:
    inset 0 0 0 1px var(--color-line),
    var(--shadow-card);
  cursor: grabbing;
}

/*
 * A quest dragged from Heute's list over the lane: a dashed block in the
 * action colour where it would land, with its times. A drop target, not
 * yet a plan; while it is saved it stays, quieter.
 */
.drop-preview {
  position: absolute;
  z-index: 3;
  top: calc(var(--top) * var(--minute));
  right: 0;
  left: 0;
  display: flex;
  flex-direction: column;
  gap: 0.125rem;
  min-height: var(--tap);
  height: calc(var(--length) * var(--minute));
  overflow: hidden;
  padding: 0.25rem 0.375rem 0.25rem 0.625rem;
  border: 2px dashed var(--color-action);
  border-radius: 0.625rem;
  background: var(--color-action-tint);
  color: var(--color-ink);
  pointer-events: none;
}

.drop-preview--saving {
  border-style: solid;
  opacity: 0.7;
}

/*
 * The 5px campaign stripe runs down the block's edge, which its corners
 * round; drawn as a background, a short block can shape it differently.
 */
.log-block {
  border: 0;
  background:
    linear-gradient(var(--campaign-mark), var(--campaign-mark))
      var(--stripe-at, 0 0) / var(--stripe-size, 0.3125rem 100%) no-repeat,
    var(--color-surface);
  font: inherit;
  cursor: pointer;
  transition: transform 420ms var(--spring);
}

.log-block:active {
  transform: var(--press);
  transition-duration: 90ms;
}

.day-calendar__slot--resizing .log-block {
  box-shadow: var(--shadow-card);
  transform: none;
}

/*
 * Drawn a line high, a stretch keeps its real length in a small gauge
 * instead of the edge, clear of the rounded corner: 4px wide, as high as its
 * minutes on the axis (1px for a stretch of seconds).
 */
.day-calendar__slot--chip .log-block {
  --stripe-at: 0.1875rem 0.1875rem;
  --stripe-size: 0.25rem
    clamp(1px, calc(var(--length) * var(--minute)), calc(100% - 0.375rem));
}

.log-block__chip {
  flex: none;
}

/*
 * The running stretch: the pulsing ink dot and "läuft" of a running row
 * (ItemRow), so it reads as the stopwatch, not as a finished log.
 */
.log-block__running {
  display: inline-flex;
  flex: none;
  gap: 0.375rem;
  align-items: center;
  color: var(--color-ink);
  font-size: 0.75rem;
  font-weight: 800;
  line-height: 1.2;
}

.log-block__running i,
.log-block__dot {
  flex: none;
  width: 0.5rem;
  height: 0.5rem;
  border-radius: 50%;
  background: var(--color-ink);
  animation: log-block-pulse 1.6s var(--ease-out) infinite alternate;
}

.log-block__dot {
  align-self: center;
}

@keyframes log-block-pulse {
  to {
    opacity: 0.35;
  }
}

@media (prefers-reduced-motion: reduce) {
  .log-block__running i,
  .log-block__dot {
    animation: none;
  }
}

/* Short: title and length on one line, centred, the title giving way first. */
.day-calendar__slot--line .log-block,
.day-calendar__slot--chip .log-block {
  justify-content: center;
}

.log-block__line {
  display: flex;
  gap: 0.25rem;
  align-items: baseline;
  max-width: 100%;
  min-width: 0;
}

.log-block__line > .day-calendar__meta {
  flex: none;
}

/* The edges of a stretch drag; a thin bar shows where on hover. */
.log-handle {
  position: absolute;
  z-index: 1;
  right: 1px;
  left: 1px;
  height: 0.625rem;
  cursor: ns-resize;
  touch-action: none;
}

.log-handle--start {
  top: 0;
}

.log-handle--end {
  bottom: 0;
}

.log-handle::after {
  position: absolute;
  left: 50%;
  width: 1.5rem;
  height: 0.1875rem;
  border-radius: var(--radius-pill);
  background: var(--color-ink-soft);
  content: "";
  opacity: 0;
  transform: translateX(-50%);
  transition: opacity 160ms var(--ease-out);
}

.log-handle--start::after {
  top: 0.1875rem;
}

.log-handle--end::after {
  bottom: 0.1875rem;
}

@media (hover: hover) {
  .day-calendar__slot:hover .log-handle::after {
    opacity: 1;
  }
}

.day-calendar__slot--resizing .log-handle::after {
  opacity: 1;
}

.day-calendar__title-text {
  max-width: 100%;
  overflow: hidden;
  font-size: 0.8125rem;
  font-weight: 700;
  line-height: 1.2;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.day-calendar__meta {
  max-width: 100%;
  overflow: hidden;
  color: var(--color-ink-muted);
  font-size: 0.75rem;
  font-weight: 700;
  font-variant-numeric: tabular-nums;
  line-height: 1.2;
  text-overflow: ellipsis;
  white-space: nowrap;
}
</style>
