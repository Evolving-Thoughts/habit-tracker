<script setup lang="ts">
import { deviceChoice, oneOf } from "../composables/device-choice";
import { computed, nextTick, onDeactivated, ref, watch } from "vue";
import {
  getHabits,
  getToday,
  getTodos,
  reorderDay,
} from "../api/day-planner.api";
import { whileActive } from "../composables/useActive";
import { useListFocus } from "../composables/useListFocus";
import { useRowDialogs } from "../composables/useRowDialogs";
import { useRowActions, type RowCall } from "../composables/useRowActions";
import { useSortable } from "../composables/useSortable";
import { useDayDrop } from "../composables/useDayDrop";
import { useViewSession } from "../composables/useViewSession";
import { useTicks } from "../composables/useTicks";
import { useLogRemoval } from "../composables/useLogRemoval";
import { useMediaQuery } from "../composables/useMediaQuery";
import { timedItemKey, timerStateOf, useTimer } from "../composables/useTimer";
import {
  focusWhenReady,
  useShortcutHandlers,
} from "../composables/useShortcuts";
import AdoptionQuestion from "../components/AdoptionQuestion.vue";
import AppIcon from "../components/AppIcon.vue";
import CreateButton from "../components/CreateButton.vue";
import CreateItemDialog from "../components/CreateItemDialog.vue";
import DayBestCard from "../components/DayBestCard.vue";
import FocusCard from "../components/FocusCard.vue";
import CalendarEventRow from "../components/CalendarEventRow.vue";
import PlannerItem from "../components/PlannerItem.vue";
import QuickAddQuest from "../components/QuickAddQuest.vue";
import TodayCalendar from "../components/TodayCalendar.vue";
import TodayOtherDay from "../components/TodayOtherDay.vue";
import TodayWelcome, {
  type TodayStarter,
} from "../components/TodayWelcome.vue";
import { relationLabel } from "../utils/other-day";
import RowDialogs from "../components/RowDialogs.vue";
import ModalDialog from "../components/ModalDialog.vue";
import UndoToast from "../components/UndoToast.vue";
import CampaignCompletionDialog from "../components/CampaignCompletionDialog.vue";
import type {
  DayPlannerHabitItem,
  DayPlannerItem,
  DayPlannerResponse,
} from "../types/day-planner";
import { addDays, getCurrentDateInTimeZone } from "../utils/date";
import {
  arrangeToday,
  eventTime,
  formatDayHeading,
  formatDuration,
  formatWindow,
  isEventRow,
  nextChangeAt,
  rowEntry,
  type OrderRow,
} from "../utils/today-agenda";
import { chainLinks, nextInRoutine } from "../utils/routine-cue";
import type { OrderRef } from "../utils/day-order";
import { useEventTick } from "../composables/useEventTick";
import {
  dragData,
  DRAGGABLE,
  entryKey,
  isDragged,
  orderRef,
  plannerEntry,
  withinWindow,
  type ItemEntry,
} from "../utils/day-entry";
import { movingLine, postponePlan, stayingLines } from "../utils/postpone";
import { dropInDay, sortableRows, stepInDay } from "../utils/day-move";
import { tallyLine } from "../utils/day-tally";
import { useDayClock } from "../composables/useDayClock";
import { workLine } from "../utils/quest-hours";
import { CHALLENGE_HREF, runLine } from "../utils/month-challenge";
import { useRoute, useRouter } from "vue-router";
import { DAY_QUERY } from "../routes";
import {
  entryRow,
  rowControl,
  targetOf,
  type MenuEntry,
} from "../utils/row-actions";

/*
 * Heute stays alive while another view is shown (`<KeepAlive>` in App.vue,
 * matched by this name), so coming back from the Fokus-Modus or a tab is
 * instant: the cards, the pane and the scroll place are still there. It
 * loads again quietly when shown (`useLoader`); its clock, keys and
 * listeners rest meanwhile (`whileActive`). See docs/day-order.md › Frontend.
 */
defineOptions({ name: "TodayView" });

const page = ref<HTMLElement | null>(null);
const listFocus = useListFocus(page);

const postponeOpen = ref(false);
const creationOpen = ref(false);
/** Opened by a long press on Plus: the title is dictated at once. */
const creationDictate = ref(false);
/** Which form the create dialog opens with; a Daily starter opens "Neues Daily". */
const creationKind = ref<"todo" | "habit">("todo");
const creationMessage = ref<string | null>(null);
const catchUpOpen = ref(false);
const resolvedOpen = ref(false);
/** The answer to "in den Alltag übernehmen?" is on its way. */
const answering = ref(false);

// A dialog or the campaign question holds the refresh until it is answered.
const session = useViewSession({
  holding: () =>
    rows.holding() ||
    postponeOpen.value ||
    creationOpen.value ||
    answering.value ||
    !!ticks.campaignQuestion.value,
});
/* A card's editor, "Anderer Tag …", campaign move and delete; another day's too. */
const rows = useRowDialogs({ root: page, session, today: () => today.value });
const {
  data: planner,
  isLoading,
  errorMessage,
  reload: loadToday,
} = session.resource<DayPlannerResponse | null>(getToday, {
  initial: null,
  fallbackError: "Heute konnte nicht geladen werden.",
});

/*
 * The clock moves the focus and the "now" line along through the day: it
 * wakes when an appointment starts or ends, so its turn on the focus card
 * begins and ends on time while the page stays open.
 */
const now = useDayClock((minutes) =>
  planner.value ? nextChangeAt(planner.value, minutes) : null,
);

const timer = useTimer();
// The card the stopwatch is on heads the day as the focus card.
const agenda = computed(() =>
  planner.value
    ? arrangeToday(planner.value, now.value, timedItemKey(timer))
    : null,
);

/*
 * ‹ › in the head leaf through the days: `?tag=YYYY-MM-DD` shows another
 * day on Heute's cards (TodayOtherDay), plain `#/heute` is today. Only the
 * address holds the day, so the tab bar always leads back to today.
 */
const route = useRoute() as ReturnType<typeof useRoute> | undefined;
const today = computed(() => planner.value?.date ?? getCurrentDateInTimeZone());
const otherDay = computed(() => {
  const tag = route?.query[DAY_QUERY];
  return typeof tag === "string" &&
    /^\d{4}-\d{2}-\d{2}$/.test(tag) &&
    tag !== today.value
    ? tag
    : null;
});
const shownDate = computed(() => otherDay.value ?? today.value);
const relation = computed(() =>
  otherDay.value ? relationLabel(otherDay.value, today.value) : null,
);
function showDay(date: string): void {
  void router.replace(
    date === today.value
      ? { name: "today" }
      : { name: "today", query: { [DAY_QUERY]: date } },
  );
}
function stepDay(by: -1 | 1): void {
  showDay(addDays(shownDate.value, by));
}
const heading = computed(() =>
  otherDay.value || planner.value ? formatDayHeading(shownDate.value) : "Heute",
);
/* Counted like every view counts a day: "1 von 7 erledigt · 1 von früher". */
const progress = computed(() =>
  agenda.value ? tallyLine(agenda.value.tally, "today") : null,
);
const progressParts = computed(() => progress.value?.split(" · ") ?? []);
/* Worked time and quest hours in one line that says how they relate. */
const timeLine = computed(() =>
  planner.value
    ? workLine(planner.value.workedMinutes, planner.value.questHours)
    : null,
);
/* A figure keeps its unit: "4 Std. 20 Min." never breaks inside. */
const NO_BREAK_SPACE = String.fromCharCode(160);
const timeParts = computed(
  () =>
    timeLine.value
      ?.split(" · ")
      .map((part) =>
        part.replace(/(\d) (Std\.|Min\.)/g, `$1${NO_BREAK_SPACE}$2`),
      ) ?? [],
);
/** The week's campaign hours against the goal, as a slim bar; none without one. */
const weekGoal = computed(() => {
  const hours = planner.value?.questHours;
  if (!hours || hours.weeklyTargetMinutes === null) return null;
  return {
    minutes: hours.weekMinutes,
    target: hours.weeklyTargetMinutes,
    filled: Math.min(
      100,
      Math.round((hours.weekMinutes / hours.weeklyTargetMinutes) * 100),
    ),
  };
});
/* Wide screens: the day calendar stands beside the list. */
const wide = useMediaQuery("(min-width: 64rem)");
/*
 * Narrower, the list and the day calendar take turns: "Liste · Logbuch"
 * under the head, remembered on this device; the list comes first. A day
 * after today has no log yet, so its pane is "Termine", as the calendar
 * names itself there.
 */
type Pane = "list" | "logbook";
const PANE_KEY = "today:pane";
const PANES = computed<{ value: Pane; label: string }[]>(() => [
  { value: "list", label: "Liste" },
  {
    value: "logbook",
    label: shownDate.value > today.value ? "Termine" : "Logbuch",
  },
]);
const pane = deviceChoice<Pane>(PANE_KEY, "list", oneOf(["list", "logbook"]));
function choosePane(next: Pane): void {
  pane.value = next;
}
const showsList = computed(() => wide.value || pane.value === "list");
const showsCalendar = computed(() => wide.value || pane.value === "logbook");
const hasItems = computed(
  () =>
    (planner.value?.items.length ?? 0) > 0 ||
    (planner.value?.externalEvents.length ?? 0) > 0,
);
/*
 * A brand-new account (no quest, no daily yet) gets a short welcome on an
 * empty day instead of the calm line. Asked only while the day is empty,
 * once per load; a campaign is a quest, so the quests answer for it too.
 * Once the account holds anything it stays an ordinary account; a failed
 * question keeps the calm line.
 */
const freshAccount = ref(false);
let accountUsed = false;
watch(
  () => (planner.value && !hasItems.value ? planner.value : null),
  async (emptyDay) => {
    if (!emptyDay || accountUsed) {
      freshAccount.value = false;
      return;
    }
    try {
      const [todos, habits] = await Promise.all([getTodos(), getHabits()]);
      accountUsed = todos.length > 0 || habits.length > 0;
    } catch {
      accountUsed = true;
    }
    freshAccount.value = !accountUsed && planner.value === emptyDay;
  },
);
/* An appointment on the focus card names its time range above everything else. */
const focusSlot = computed(() =>
  agenda.value?.focusWindow ? formatWindow(agenda.value.focusWindow) : null,
);
/** With nothing left in the order: when the next appointment comes. */
const nextAppointment = computed(() => {
  const day = agenda.value;
  const entry = day?.nextAppointment;
  if (!entry) return null;
  return `${entry.time} ${entry.kind === "item" ? entry.item.title : entry.event.title}`;
});
const openAppointments = computed(() =>
  (agenda.value?.appointments ?? []).some(
    (entry) => entry.kind === "item" && entry.item.status === "pending",
  ),
);

/*
 * Ticks, skips and quick moves go through `useTicks`; its toast also holds
 * back a Logbuch delete (`useLogRemoval`).
 */
const ticks = useTicks(session.write, {
  onOtherUndo: (held) => restoreLog(held.id),
});
const { undo, undoLast, flushUndo } = ticks;
/* Closing or reloading the page sends a held delete on its way. */
whileActive(
  () => window.addEventListener("pagehide", flushUndo),
  () => window.removeEventListener("pagehide", flushUndo),
);
const { hiddenLogs, removeLog, restoreLog } = useLogRemoval(
  ticks.offerUndo,
  session.write,
);

/* Every item of today's read as a day entry: what the cards, keys and drags read. */
const entries = computed(
  () =>
    new Map(
      (planner.value?.items ?? []).map((item) => [item, plannerEntry(item)]),
    ),
);
function entryOf(item: DayPlannerItem): ItemEntry {
  return entries.value.get(item) ?? plannerEntry(item);
}
const getItemKey = (item: DayPlannerItem): string => entryKey(entryOf(item));

/*
 * A card's steps, its ring, menu and keys: `useRowActions` performs them
 * (the campaign question, the focus wrap, the status line). What only
 * Heute has goes with each card (`callOf`).
 */
const rowActions = useRowActions({
  today: () => today.value,
  session,
  ticks,
  focus: listFocus,
  dialogs: rows,
  timer,
  said: (line) => (orderMessage.value = line),
});

function isUpdating(item: DayPlannerItem): boolean {
  return rowActions.busy(getItemKey(item));
}

/** The ring: done (a campaign with open quests asks first), or open again. */
function toggleItem(item: DayPlannerItem): void {
  void rowActions.tick(callOf(item));
}

/**
 * Today's run of the running Monats-Challenge in the day's list: the open
 * one, or the one done today. It stands in the order like any other item
 * (in the evening right below the focus card, see `arrangeToday`) and says
 * in its meta line where the challenge stands.
 */
const challengeRun = computed<DayPlannerHabitItem | null>(() => {
  const challenge = planner.value?.monthChallenge;
  if (!challenge || challenge.todayRun === "none") return null;
  return (
    planner.value!.items.find(
      (item): item is DayPlannerHabitItem =>
        item.type === "habit" &&
        item.habitId === challenge.habitId &&
        (challenge.todayRun === "open"
          ? item.occurrenceId === challenge.todayOccurrenceId
          : item.status === "completed"),
    ) ?? null
  );
});

/** "Monats-Challenge · Tag 2 · noch 4" for today's run; null for every other item. */
function challengeLine(item: DayPlannerItem): string | null {
  const challenge = planner.value?.monthChallenge;
  return challenge && item === challengeRun.value ? runLine(challenge) : null;
}

/** Movable to `date` without a dialog; appointments and habit limits ask. */
function quickMovable(item: DayPlannerItem, date: string): boolean {
  if (item.type === "todo") return item.timeOfDay === null;
  return withinWindow(item, date, today.value);
}

/** A card's steps, for the chips of what was carried over. */
function stepsOf(item: DayPlannerItem) {
  return rowActions.of(callOf(item));
}

const quickToday = computed(() => {
  const today = planner.value?.date;
  if (!today || !agenda.value) return [];
  return agenda.value.carriedOver.filter((item) => quickMovable(item, today));
});
const tomorrow = computed(() =>
  planner.value ? addDays(planner.value.date, 1) : "",
);

async function catchUpAll(): Promise<void> {
  const today = planner.value?.date;
  if (!today) return;
  for (const item of quickToday.value) {
    const moved = await ticks.move(targetOf(entryRow(entryOf(item))), today, {
      key: getItemKey(item),
    });
    if (!moved) return;
  }
}

/** A card asked for its editor; a daily opens with the notes of this run. */
function openEditing(item: DayPlannerItem): void {
  rowActions.edit(callOf(item));
}

/* The order of the day: the focus card is its head, the rows follow. */
const order = ref<HTMLElement | null>(null);
const orderMessage = ref("");
const sortables = computed(() =>
  agenda.value ? sortableRows(agenda.value) : [],
);
const orderRefs = computed(() =>
  (agenda.value?.dayOrder ?? []).map((row) => orderRef(rowEntry(row))),
);

/** Resolves to whether a new order was stored. */
async function moveInOrder(from: number, to: number): Promise<boolean> {
  if (!planner.value || !agenda.value || session.isWriting("order"))
    return false;
  const move = dropInDay(planner.value, agenda.value, from, to);
  if (!move) return false;
  // Shown at once; a failure takes it back to the stored order.
  const before = planner.value;
  return session.writeShown(
    () => {
      planner.value = move.planner;
      orderMessage.value = move.message;
      return () => {
        planner.value = before;
        orderMessage.value = "";
      };
    },
    () => reorderDay(move.order),
    {
      key: "order",
      fallbackError: "Die Reihenfolge konnte nicht gespeichert werden.",
      reloadOnFailure: false,
    },
  );
}

/*
 * A run right after its cue's run, or after another run of the same chain,
 * hangs under it with a line (docs/routine-cues.md › Chain line).
 */
const chained = computed(() => {
  const rows = sortables.value;
  const links = chainLinks(
    rows.map((row) =>
      !isEventRow(row) && row.type === "habit"
        ? { habitId: row.habitId, cue: row.cue ?? null }
        : null,
    ),
  );
  // Under a timed cue the ring stands after the time column.
  const timed = new Set(
    (agenda.value?.appointments ?? []).flatMap((entry) =>
      entry.kind === "item" ? [entry.item] : [],
    ),
  );
  const indents = new Map<OrderRow, "ring" | "time">();
  let head: OrderRow | undefined;
  rows.forEach((row, index) => {
    if (!links[index]) head = row;
    else
      indents.set(
        row,
        head && !isEventRow(head) && timed.has(head) ? "time" : "ring",
      );
  });
  return indents;
});
function chainClass(item: DayPlannerItem): string[] {
  const indent = chained.value.get(item);
  return indent
    ? ["today-view__chained", `today-view__chained--${indent}`]
    : [];
}

/*
 * After ticking a cue: its first open follower due today becomes the focus
 * card, stored as the head of the order like a drag would, unless the
 * stopwatch holds another open card (The Turn Rule). The toast names it
 * either way; "Rückgängig" puts the order back as it was before the tick.
 */
function routineStep(item: DayPlannerItem): Pick<RowCall, "next" | "ticked"> {
  if (item.type !== "habit" || item.status !== "pending" || !agenda.value)
    return {};
  const follower = nextInRoutine(agenda.value.sequence, item.habitId);
  if (!follower) return {};
  const key = getItemKey(follower);
  const before = orderRefs.value;
  let broughtUp: Promise<boolean> = Promise.resolve(false);
  return {
    next: follower.title,
    ticked: (done) => {
      if (done) broughtUp = bringUp(key);
      else
        void broughtUp.then((moved) => (moved ? restoreOrder(before) : false));
    },
  };
}
async function bringUp(key: string): Promise<boolean> {
  const timed = timedItemKey(timer);
  const heldElsewhere =
    timed !== null &&
    timed !== key &&
    !!planner.value?.items.some(
      (item) => item.status === "pending" && getItemKey(item) === timed,
    );
  if (heldElsewhere) return false;
  const from = sortables.value.findIndex(
    (row) => !isEventRow(row) && getItemKey(row) === key,
  );
  return from > 0 ? moveInOrder(from, 0) : false;
}
function restoreOrder(order: OrderRef[]): Promise<boolean> {
  return session.write(() => reorderDay(order), {
    key: "order",
    fallbackError: "Die Reihenfolge konnte nicht gespeichert werden.",
  });
}

/** Where one step up or down lands; calendar events are stepped over. */
function stepFrom(item: DayPlannerItem, direction: -1 | 1): number | null {
  return agenda.value ? stepInDay(agenda.value, item, direction) : null;
}

/**
 * "Nach oben" and "Nach unten" in the menu: the keyboard's way to sort.
 * An appointment counts as one step. The focus stays on the moved card's
 * menu button.
 */
async function shiftInOrder(
  item: DayPlannerItem,
  direction: -1 | 1,
): Promise<void> {
  const to = stepFrom(item, direction);
  if (to === null) return;
  await moveInOrder(sortables.value.indexOf(item), to);
  await nextTick();
  rowControl(page.value, getItemKey(item))?.focus();
}

/* The whole card drags: the focus card and every row of the order. */
useSortable(order, {
  item: DRAGGABLE,
  onMove: (from, to) => void moveInOrder(from, to),
  // A card dropped on "Auf morgen" in the head moves there, at once, an
  // appointment with its time; what may not move says why.
  dropTarget: useDayDrop({
    entryOf: (drag) =>
      sortables.value.map(rowEntry).find((entry) => isDragged(entry, drag)) ??
      null,
    today: () => today.value,
    busy: (entry) => session.busy.value || rowActions.busy(entryKey(entry)),
    ticks,
    notice: (line) => notice(line),
  }),
});

/** A short line above the list: what a drop did or why it did not. */
function notice(line: string): void {
  creationMessage.value = line;
}

/* "In den Alltag übernehmen?" was answered: the day reads anew without the card. */
async function onAdoptionAnswered(message: string): Promise<void> {
  notice(message);
  await session.applied();
}
// A line about one day does not follow to the next.
watch(shownDate, () => (creationMessage.value = null));

/* A Google event ticked off in the list: only the app keeps the tick. */
const tickEvent = useEventTick(
  planner,
  session,
  (line) => (orderMessage.value = line),
);

/* Resolved items and ticked-off events share "abgeschlossen". */
const resolvedCount = computed(() =>
  agenda.value
    ? agenda.value.resolved.length + agenda.value.resolvedEvents.length
    : 0,
);

/* What is still open today can go to tomorrow in one step. */
/*
 * "Auf morgen": everything open, today's in its order and then what is
 * carried over; what cannot move is named with its reason (postpone.ts).
 */
const postponing = computed(() =>
  agenda.value
    ? postponePlan(
        [...agenda.value.sequence, ...agenda.value.carriedOver],
        tomorrow.value,
        (item) =>
          timerStateOf(timer, targetOf(entryRow(entryOf(item)))) !== null,
      )
    : { moving: [], staying: [] },
);
const postponable = computed(() => postponing.value.moving);
async function postponeAll(): Promise<void> {
  const items = postponable.value;
  postponeOpen.value = false;
  let movedCount = 0;
  for (const item of items) {
    // An often postponed quest asks first; one it keeps stays, the rest go.
    let kept = false;
    const moved = await ticks.move(
      targetOf(entryRow(entryOf(item))),
      tomorrow.value,
      {
        key: getItemKey(item),
        confirmFixed: true,
        kept: () => (kept = true),
      },
    );
    if (moved) movedCount += 1;
    else if (!kept) return;
  }
  creationMessage.value =
    movedCount === 1
      ? "1 Eintrag steht jetzt bei morgen."
      : `${movedCount} Einträge stehen jetzt bei morgen.`;
}

const creationBlocked = computed(
  () => isLoading.value || session.busy.value || rows.holding(),
);
function openCreation(
  dictate = false,
  kind: "todo" | "habit" = "todo",
  title = "",
): void {
  if (creationBlocked.value) return;
  creationMessage.value = null;
  creationDictate.value = dictate;
  creationKind.value = kind;
  creationTitle.value = title;
  creationOpen.value = true;
}

/*
 * A starter of the welcome fills in a title and nothing more: a quest the
 * quick add above (Enter adds it to today), a daily "Neues Daily".
 */
const quickAdd = ref<InstanceType<typeof QuickAddQuest> | null>(null);
const creationTitle = ref("");
function startWith(starter: TodayStarter): void {
  if (starter.kind === "todo") {
    quickAdd.value?.fill(starter.title);
    return;
  }
  openCreation(false, "habit", starter.title);
}
async function onCreated(kind: "todo" | "habit"): Promise<void> {
  creationMessage.value =
    kind === "todo"
      ? "Quest erstellt. Ohne Tag findest du sie im Questlog."
      : "Daily erstellt. Es erscheint ab seinem Startdatum an fälligen Tagen.";
  await session.applied();
  creationOpen.value = false;
}

const router = useRouter();
/**
 * A card with what only Heute has: the order of the day, the focus card's
 * way into the Fokus-Modus, the challenge's page and what follows a cue.
 */
function callOf(item: DayPlannerItem): RowCall {
  const isFocus = item === agenda.value?.focus;
  return {
    key: getItemKey(item),
    row: entryRow(entryOf(item)),
    // The Fokus-Modus has no Später or Überspringen for an appointment.
    focusMode:
      isFocus && !focusSlot.value
        ? () => void router.push({ name: "focus" })
        : undefined,
    // The challenge's own place is in the Dailies.
    openChallenge: () => void router.push(CHALLENGE_HREF.slice(1)),
    step: (direction) => {
      const by = direction === "up" ? -1 : 1;
      return stepFrom(item, by) !== null
        ? () => void shiftInOrder(item, by)
        : undefined;
    },
    ...routineStep(item),
  };
}
/** `past`: an appointment that is over but open leads with "Anderer Tag …". */
function menuOf(item: DayPlannerItem, past = false): MenuEntry[] {
  return planner.value ? rowActions.menu(callOf(item), { past }) : [];
}

/*
 * Leaving for another view ends what belongs to this one, as unmounting
 * did: an open dialog closes (its scroll lock with it), the campaign
 * question says no, a held undo goes through and old notices go.
 */
onDeactivated(() => {
  rows.close();
  postponeOpen.value = false;
  creationOpen.value = false;
  creationMessage.value = null;
  orderMessage.value = "";
  ticks.answerCampaign(false);
  flushUndo();
});

useShortcutHandlers(
  {
    "quest.new": () => {
      if (!showsList.value) choosePane("list");
      void focusWhenReady(() =>
        page.value?.querySelector<HTMLElement>('input[name="quickTitle"]'),
      );
    },
    ...rowActions.shortcuts((key) => {
      const item = planner.value?.items.find(
        (entry) => getItemKey(entry) === key,
      );
      return item ? callOf(item) : null;
    }),
  },
  {
    // The same offer as "Alles Offene auf morgen" in the head's "…".
    commands: () =>
      postponable.value.length && !session.busy.value && !rows.busy.value
        ? [
            {
              id: "today.postpone",
              label: "Offenes auf morgen verschieben",
              group: "Aktionen",
              keywords: ["Auf morgen"],
              run: () => (postponeOpen.value = true),
            },
          ]
        : [],
  },
);
</script>

<template>
  <main ref="page" class="today-view" :class="{ 'today-view--split': wide }">
    <div class="today-view__list">
      <header class="today-view__header">
        <div class="today-view__title">
          <p v-if="relation" class="today-view__relation">{{ relation }}</p>
          <h1>{{ heading }}</h1>
          <!-- Breaks only between its parts: "1 von 7 erledigt" · "1 von früher". -->
          <p v-if="progress && !otherDay" class="today-view__progress">
            <template v-for="(part, index) in progressParts" :key="part"
              >{{ index ? " " : ""
              }}<span class="today-view__progress-part">{{
                index < progressParts.length - 1 ? `${part} ·` : part
              }}</span></template
            >
          </p>
          <p v-if="timeLine && !otherDay" class="today-view__time">
            <!-- Each part breaks as a whole, no figure torn apart. -->
            <template v-for="(part, index) in timeParts" :key="part"
              >{{ index ? " " : ""
              }}<span class="today-view__time-part">{{
                index < timeParts.length - 1 ? `${part} ·` : part
              }}</span></template
            >
          </p>
          <!-- The week against its goal at a glance; behind is a number, not a warning. -->
          <span
            v-if="weekGoal && !otherDay"
            class="today-view__week-bar"
            role="progressbar"
            aria-label="Kampagnen-Stunden diese Woche gegen das Wochenziel"
            :aria-valuenow="weekGoal.minutes"
            aria-valuemin="0"
            :aria-valuemax="weekGoal.target"
            :aria-valuetext="`${formatDuration(weekGoal.minutes)} von ${formatDuration(weekGoal.target)}`"
          >
            <span :style="{ width: `${weekGoal.filled}%` }" />
          </span>
        </div>
        <div class="today-view__controls">
          <!--
            Beside the day calendar the plus button would cover the rows' ▶:
            there "Neue Quest" opens the same dialog from the head instead,
            as a pill on the ground: "Starten" stays the one primary action.
          -->
          <button
            v-if="wide"
            class="btn btn--ground today-view__create"
            type="button"
            :disabled="creationBlocked"
            @click="openCreation()"
          >
            <AppIcon name="plus" />Neue Quest
          </button>
          <!--
            Leaf through the days: ‹ › stand last, in the same place on every
            day, so a finger or the mouse stays put while leafing. Before
            them one pill: on today "Auf morgen" (moves everything open
            after asking), on another day "Heute" (leads back). A card
            dragged onto the pill moves to that day (DAY_DROP).
          -->
          <div class="today-view__days" role="group" aria-label="Tage">
            <button
              v-if="otherDay"
              class="btn today-view__back day-drop"
              type="button"
              data-day-drop
              :data-date="today"
              @click="showDay(today)"
            >
              Heute
            </button>
            <button
              v-else-if="tomorrow && postponable.length"
              class="btn today-view__back day-drop"
              type="button"
              data-day-drop
              :data-date="tomorrow"
              aria-label="Offenes auf morgen verschieben"
              :disabled="isLoading || rows.busy.value || session.busy.value"
              @click="postponeOpen = true"
            >
              Auf morgen
            </button>
            <button
              class="btn btn--icon"
              type="button"
              aria-label="Voriger Tag"
              @click="stepDay(-1)"
            >
              <AppIcon name="chevron-left" />
            </button>
            <button
              class="btn btn--icon"
              type="button"
              aria-label="Nächster Tag"
              @click="stepDay(1)"
            >
              <AppIcon name="chevron" />
            </button>
          </div>
        </div>
      </header>

      <!-- Narrower than the split: the list or the day calendar, by choice. -->
      <div
        v-if="!wide"
        class="segmented today-view__panes"
        role="radiogroup"
        aria-label="Ansicht"
      >
        <label v-for="option in PANES" :key="option.value">
          <input
            type="radio"
            name="todayPane"
            :value="option.value"
            :checked="pane === option.value"
            @change="choosePane(option.value)"
          />
          {{ option.label }}
        </label>
      </div>

      <CreateItemDialog
        v-if="creationOpen"
        :kind="creationKind"
        :dictate="creationDictate"
        :title="creationTitle"
        @close="creationOpen = false"
        @created="onCreated"
      />
      <p v-if="creationMessage" class="today-view__notice" role="status">
        {{ creationMessage }}
      </p>

      <RowDialogs :dialogs="rows" />

      <ModalDialog
        v-if="postponeOpen"
        title="Offenes auf morgen verschieben"
        focus-selector="[data-postpone-confirm]"
        :return-focus="() => null"
        @close="postponeOpen = false"
      >
        <p class="postpone__lead">
          {{ movingLine(postponing.moving) }}
        </p>
        <p
          v-for="line in stayingLines(postponing.staying)"
          :key="line"
          class="postpone__stay"
        >
          {{ line }}
        </p>
        <div class="postpone__actions">
          <button
            class="btn btn--primary"
            type="button"
            data-postpone-confirm
            data-primary
            @click="postponeAll"
          >
            Auf morgen verschieben
          </button>
          <button class="btn" type="button" @click="postponeOpen = false">
            Abbrechen
          </button>
        </div>
      </ModalDialog>

      <TodayOtherDay
        v-if="otherDay"
        v-show="showsList"
        :date="otherDay"
        :today="today"
        :dialogs="rows"
        :held="rows.holding() || creationOpen"
        @notice="notice"
      />

      <div v-else-if="errorMessage" class="alert today-view__error">
        <p role="alert">{{ errorMessage }}</p>
        <button
          class="btn btn--ground"
          type="button"
          :disabled="isLoading || session.busy.value"
          @click="loadToday()"
        >
          <AppIcon name="refresh" />Erneut versuchen
        </button>
      </div>

      <div v-if="!otherDay" v-show="showsList" class="today-view__day">
        <QuickAddQuest
          v-if="planner"
          ref="quickAdd"
          :date="planner.date"
          :order="orderRefs"
          @created="session.applied()"
        />

        <!-- A closed challenge on a Daily made for it asks once, calmly, until answered. -->
        <AdoptionQuestion
          v-if="planner?.challengeQuestion && !isLoading"
          :key="planner.challengeQuestion.id"
          card
          :question="planner.challengeQuestion"
          :disabled="session.busy.value"
          @busy="answering = $event"
          @answered="onAdoptionAnswered"
        />

        <div
          v-if="isLoading"
          class="today-view__loading"
          role="status"
          aria-label="Tagesplan wird geladen"
        >
          <span class="today-view__bone today-view__bone--focus" />
          <span class="today-view__bone" />
          <span class="today-view__bone" />
        </div>

        <!-- A brand-new account learns the words first; any other empty day stays calm. -->
        <TodayWelcome
          v-else-if="!hasItems && !errorMessage && freshAccount"
          :action="!wide"
          :disabled="creationBlocked"
          @start="startWith"
          @create="openCreation()"
        />
        <section
          v-else-if="!hasItems && !errorMessage"
          class="today-view__empty"
        >
          <h2>Für heute ist nichts geplant.</h2>
          <p>
            Genieße den freien Raum oder schreib oben auf, was heute ansteht.
          </p>
        </section>

        <template v-else-if="agenda && hasItems">
          <div ref="order" class="order">
            <FocusCard
              v-if="agenda.focus"
              :data-focus-key="getItemKey(agenda.focus)"
              v-bind="dragData(entryOf(agenda.focus), today)"
              :item="agenda.focus"
              :time-range="focusSlot"
              :busy="isUpdating(agenda.focus)"
              :menu="menuOf(agenda.focus)"
              :challenge-line="challengeLine(agenda.focus)"
              @edit="openEditing(agenda.focus)"
              @toggle="toggleItem(agenda.focus)"
            />
            <!-- Nothing is up: only appointments are left, none running, and the day was never sorted. They wait in the list below. -->
            <section v-else-if="openAppointments" class="today-view__empty">
              <h2>In der Reihenfolge ist nichts mehr offen.</h2>
              <p>
                {{
                  nextAppointment
                    ? `Nächster Termin: ${nextAppointment}.`
                    : "Was noch offen ist, steht unten bei seiner Uhrzeit."
                }}
              </p>
            </section>
            <!-- A carried-over challenge run that moved up in the evening is still open. -->
            <section
              v-else-if="!agenda.carriedOver.length && !agenda.eveningChallenge"
              class="today-view__empty"
            >
              <h2>Alles für heute erledigt.</h2>
              <p>Der Rest des Tages gehört dir.</p>
            </section>

            <!--
              The rest of the day in one order. Appointments stand in it with
              their time and drag like any other card; one that is over but
              still open asks quietly. A Google event drags too, but only
              among the cards without a time: its time stays, so it never
              passes another appointment. On a phone only the next two rows carry
              their Warum, so the day stays short.
            -->
            <template
              v-for="(entry, index) in agenda.list"
              :key="
                entry.kind === 'event'
                  ? entryKey(entry.slot)
                  : getItemKey(entry.item)
              "
            >
              <PlannerItem
                level-hint
                v-if="entry.kind === 'item'"
                class="today-view__appointment"
                :class="{ 'today-view__appointment--past': entry.past }"
                :data-focus-key="getItemKey(entry.item)"
                v-bind="dragData(entryOf(entry.item), today)"
                sortable
                :item="entryOf(entry.item)"
                :time="entry.time"
                :is-updating="isUpdating(entry.item)"
                :menu="menuOf(entry.item, entry.past)"
                :past="entry.past"
                :challenge="challengeLine(entry.item)"
                why-wide-only
                @toggle="toggleItem(entry.item)"
                @edit="openEditing(entry.item)"
              />
              <CalendarEventRow
                v-else-if="entry.kind === 'event'"
                draggable
                checkable
                class="today-view__event"
                v-bind="dragData(entry.slot, today)"
                :time="entry.time"
                :title="entry.event.title"
                :past="entry.past"
                :busy="session.isWriting(`event-${entry.event.id}`)"
                @toggle="tickEvent(entry.event, true)"
              />
              <PlannerItem
                level-hint
                v-else
                :class="chainClass(entry.item)"
                :data-focus-key="getItemKey(entry.item)"
                v-bind="dragData(entryOf(entry.item), today)"
                :item="entryOf(entry.item)"
                :is-updating="isUpdating(entry.item)"
                :menu="menuOf(entry.item)"
                :challenge="challengeLine(entry.item)"
                :why-wide-only="index >= 2"
                sortable
                @toggle="toggleItem(entry.item)"
                @edit="openEditing(entry.item)"
              />
            </template>
          </div>

          <section
            v-if="agenda.carriedOver.length"
            class="catch-up"
            aria-label="Einträge von früher"
          >
            <button
              class="catch-up__toggle"
              type="button"
              :aria-expanded="catchUpOpen"
              aria-controls="catch-up-list"
              @click="catchUpOpen = !catchUpOpen"
            >
              <span>
                {{
                  agenda.carriedOver.length === 1
                    ? "1 Eintrag von früher"
                    : `${agenda.carriedOver.length} Einträge von früher`
                }}
              </span>
              <span class="catch-up__hint">Nachholen</span>
              <AppIcon name="chevron" />
            </button>
            <div v-if="catchUpOpen" id="catch-up-list" class="catch-up__body">
              <button
                v-if="quickToday.length > 1"
                class="catch-up__all"
                type="button"
                :disabled="session.busy.value"
                @click="catchUpAll"
              >
                Alle {{ quickToday.length }} heute einplanen
              </button>
              <PlannerItem
                level-hint
                v-for="item in agenda.carriedOver"
                :key="getItemKey(item)"
                class="catch-up__row"
                :data-focus-key="getItemKey(item)"
                :item="entryOf(item)"
                :is-updating="isUpdating(item)"
                :challenge="challengeLine(item)"
                show-date
                compact
                why-wide-only
                @toggle="toggleItem(item)"
                @edit="openEditing(item)"
              >
                <button
                  v-if="planner && quickMovable(item, planner.date)"
                  class="catch-up__chip"
                  type="button"
                  :disabled="isUpdating(item)"
                  :aria-label="`${item.title} heute einplanen`"
                  @click="stepsOf(item).move?.(planner.date)"
                >
                  Heute
                </button>
                <button
                  v-if="quickMovable(item, tomorrow)"
                  class="catch-up__chip"
                  type="button"
                  :disabled="isUpdating(item)"
                  :aria-label="`${item.title} auf morgen`"
                  @click="stepsOf(item).move?.(tomorrow)"
                >
                  Morgen
                </button>
                <button
                  v-if="item.type === 'todo' || !!item.moveUntil"
                  class="catch-up__chip"
                  type="button"
                  data-move-button
                  :disabled="isUpdating(item)"
                  :aria-label="`${item.title} auf einen anderen Tag`"
                  @click="stepsOf(item).pickDay?.()"
                >
                  Anderer Tag
                </button>
                <button
                  v-if="item.type === 'habit'"
                  class="catch-up__chip"
                  type="button"
                  :disabled="isUpdating(item)"
                  :aria-label="`${item.title} überspringen`"
                  @click="stepsOf(item).skip?.()"
                >
                  Überspringen
                </button>
              </PlannerItem>
            </div>
          </section>

          <section v-if="resolvedCount" class="resolved">
            <button
              class="resolved__toggle"
              type="button"
              :aria-expanded="resolvedOpen"
              aria-controls="resolved-list"
              @click="resolvedOpen = !resolvedOpen"
            >
              {{ resolvedCount }} abgeschlossen
              <AppIcon name="chevron" />
            </button>
            <div v-if="resolvedOpen" id="resolved-list" class="resolved__list">
              <PlannerItem
                level-hint
                v-for="item in agenda.resolved"
                :key="getItemKey(item)"
                :data-focus-key="getItemKey(item)"
                :item="entryOf(item)"
                :is-updating="isUpdating(item)"
                :challenge="challengeLine(item)"
                @toggle="toggleItem(item)"
                @edit="openEditing(item)"
              />
              <CalendarEventRow
                v-for="event in agenda.resolvedEvents"
                :key="`event-${event.id}`"
                checkable
                done
                :time="eventTime(event)"
                :title="event.title"
                :busy="session.isWriting(`event-${event.id}`)"
                @toggle="tickEvent(event, false)"
              />
            </div>
          </section>
        </template>

        <!-- In the evening, at the end of the day's list: the day's best. -->
        <DayBestCard v-if="planner && !isLoading" :date="planner.date" />
      </div>
    </div>

    <!--
      Today on one hour axis: on wide screens beside the list, in view while
      it scrolls; narrower as the "Logbuch" pane, scrolling with the page.
    -->
    <TodayCalendar
      v-if="showsCalendar && (planner || otherDay)"
      class="today-view__calendar"
      :date="shownDate"
      :hidden-logs="hiddenLogs"
      :flow="!wide"
      @remove-log="removeLog"
    />
    <div
      v-else-if="showsCalendar && isLoading"
      class="today-view__calendar-loading"
      role="status"
      aria-label="Kalender des Tages wird geladen"
    />

    <!-- Stays mounted, so a move that empties the day is still announced. -->
    <p class="visually-hidden" role="status">{{ orderMessage }}</p>
    <!--
      After the content in reading order; fixed in place, it looks the same.
      Beside the day calendar "Neue Quest" in the head takes its place.
    -->
    <CreateButton
      v-if="!wide"
      label="Eintrag erstellen"
      :disabled="creationBlocked"
      @click="openCreation()"
      @dictate="openCreation(true)"
    />
    <CampaignCompletionDialog
      v-if="ticks.campaignQuestion.value"
      :title="ticks.campaignQuestion.value.title"
      :open="ticks.campaignQuestion.value.open"
      @confirm="ticks.answerCampaign(true)"
      @cancel="ticks.answerCampaign(false)"
    />
    <UndoToast
      class="today-view__toast"
      :label="undo?.label ?? null"
      @undo="undoLast"
    />
  </main>
</template>

<style scoped>
.today-view {
  width: min(100% - 2rem, var(--page-width));
  margin: 0 auto;
  /* Below the last row, room for the plus button: its actions stay reachable. */
  padding: var(--space-5) 0 var(--fab-clearance);
}

.today-view__header {
  display: flex;
  gap: var(--space-3);
  align-items: flex-start;
  justify-content: space-between;
  margin-bottom: var(--space-5);
}

/*
 * The date keeps its longest word whole ("Donnerstag,"); where the day
 * buttons leave too little room beside it, they move below it instead of
 * running over it.
 */
.today-view__header {
  flex-wrap: wrap;
}

.today-view__title {
  flex: 1 1 0;
  min-width: min-content;
}

/* Another day says how far from today it is, above its date: a label, not a tap. */
.today-view__relation {
  margin: 0 0 var(--space-1);
  color: var(--color-ink-muted);
  font-size: 0.875rem;
  font-weight: 800;
  letter-spacing: 0.02em;
}

/* Day buttons, the "…" and, beside the calendar, "Neue Quest". */
.today-view__controls {
  display: flex;
  flex: none;
  flex-wrap: wrap;
  gap: var(--space-3);
  align-items: center;
  justify-content: flex-end;
}

.today-view__days {
  display: flex;
  flex: none;
  gap: var(--space-1);
  align-items: center;
}

.today-view__days .btn {
  background: var(--color-surface);
}

.today-view__title h1 {
  margin: 0;
  font-size: clamp(1.75rem, 7vw, 2.25rem);
  font-weight: 800;
  line-height: 1.1;
  letter-spacing: -0.02em;
  text-wrap: balance;
}

.today-view__progress {
  margin: var(--space-1) 0 0;
  color: var(--color-ink-muted);
  font-weight: 600;
  font-variant-numeric: tabular-nums;
}

/* Each part stays whole; a line breaks only between parts. */
.today-view__progress-part,
.today-view__time-part {
  display: inline-block;
  max-width: 100%;
}

.today-view__time {
  margin: var(--space-1) 0 0;
  color: var(--color-ink-muted);
  font-size: 0.875rem;
  font-weight: 600;
  font-variant-numeric: tabular-nums;
}

/*
 * A phone keeps the head short: the day's count and the time as two quiet
 * lines of the same size, the count first in ink, so the list starts higher
 * up and neither line breaks in the middle of a sense.
 */
@media (max-width: 39.99rem) {
  .today-view__header {
    margin-bottom: var(--space-4);
  }

  .today-view__title h1 {
    margin-bottom: var(--space-1);
  }

  /*
   * The day buttons take the top row, beside the relation ("Morgen",
   * "Gestern") on another day, and the date runs below at full width: so
   * ‹ › stand in the same place on every day, whatever the weekday's
   * length, and no date ever has to share its line with them.
   */
  .today-view__header {
    display: grid;
    grid-template-columns: minmax(0, 1fr) auto;
    column-gap: var(--space-3);
    row-gap: 0;
    align-items: center;
  }

  .today-view__title {
    display: contents;
  }

  .today-view__controls {
    grid-row: 1;
    grid-column: 2;
    margin-bottom: var(--space-2);
  }

  .today-view__relation {
    grid-row: 1;
    grid-column: 1;
    margin: 0 0 var(--space-2);
  }

  .today-view__title > :not(.today-view__relation) {
    grid-column: 1 / -1;
  }

  .today-view__progress,
  .today-view__time {
    font-size: 0.875rem;
  }

  .today-view__progress + .today-view__time {
    margin-top: 0;
  }

  .today-view__progress {
    color: var(--color-ink);
    font-weight: 700;
  }
}

/* The flat ink bar of every progress: track in deep apricot, never coloured. */
.today-view__week-bar {
  display: block;
  width: min(100%, 16rem);
  height: 0.375rem;
  margin-top: var(--space-2);
  overflow: hidden;
  border-radius: var(--radius-pill);
  background: var(--color-ground-deep);
}

.today-view__week-bar > span {
  display: block;
  height: 100%;
  border-radius: inherit;
  background: var(--color-ink);
  transition: width 240ms var(--ease-out);
}

.today-view__notice,
.today-view__error {
  margin: 0 0 var(--space-4);
}

.today-view__notice {
  padding: var(--space-3) var(--space-4);
  border-radius: var(--radius-control);
  background: var(--color-surface);
}

/* The focus card and the rows after it are one sortable order. */
.order {
  display: grid;
  gap: var(--space-2);
  margin-bottom: var(--space-5);
}

.order > .focus {
  margin-bottom: var(--space-1);
}

/*
 * A run hanging in a chain: indented, with a 2px line in strong line ink
 * reaching up from under the cue's ring (the row's padding plus half a tap;
 * after a time column, that column too). A shape beside the words, never
 * colour alone.
 */
/* On a phone a shallow indent keeps the card wide enough for its meta line. */
.today-view__chained {
  --chain-line: var(--space-3);
  position: relative;
  margin-left: calc(var(--chain-line) + var(--space-2));
}
@media (min-width: 40rem) {
  .today-view__chained {
    --chain-line: calc(var(--space-1) + 0.3125rem + var(--tap) / 2);
  }
  .today-view__chained--time {
    --chain-line: calc(var(--space-1) + 2.75rem + var(--tap) / 2);
  }
}
.today-view__chained::before {
  position: absolute;
  top: calc(var(--space-2) * -1);
  bottom: 0;
  left: calc(var(--space-2) * -1 - 1px);
  width: 2px;
  border-radius: 1px;
  background: var(--color-line-strong);
  content: "";
}
/* Under the focus card the gap is wider by its own margin; the line still reaches it. */
.order > .focus + .today-view__chained::before {
  top: calc((var(--space-2) + var(--space-1)) * -1);
}

.postpone__stay {
  margin: 0 0 var(--space-3);
  color: var(--color-ink-muted);
}

.postpone__lead {
  margin: 0 0 var(--space-4);
  color: var(--color-ink-muted);
}

.postpone__actions {
  display: flex;
  flex-wrap: wrap;
  gap: var(--space-2);
}

/* Carried over from earlier days: a panel in deep apricot, not a warning. */
.catch-up {
  margin-top: var(--space-5);
  border-radius: var(--radius-card);
  background: var(--color-ground-deep);
}

.catch-up__toggle {
  display: flex;
  gap: var(--space-3);
  align-items: center;
  width: 100%;
  min-height: var(--tap-large);
  padding: var(--space-2) var(--space-4) var(--space-2) var(--space-5);
  border: 0;
  border-radius: var(--radius-card);
  background: transparent;
  color: var(--color-ink);
  font-weight: 700;
  text-align: left;
  cursor: pointer;
}

.catch-up__hint {
  margin-left: auto;
  color: var(--color-action-strong);
}

.catch-up__toggle :deep(svg),
.resolved__toggle :deep(svg) {
  width: 1.25rem;
  height: 1.25rem;
  transition: transform 200ms var(--ease-out);
}

.catch-up__toggle[aria-expanded="true"] :deep(svg),
.resolved__toggle[aria-expanded="true"] :deep(svg) {
  transform: rotate(90deg);
}

.catch-up__body {
  display: grid;
  padding: 0 var(--space-1) var(--space-2);
}

.catch-up__all {
  justify-self: start;
  min-height: var(--tap);
  margin: 0 0 var(--space-2) var(--space-4);
  padding: 0 var(--space-4);
  border: 0;
  border-radius: var(--radius-pill);
  background: var(--color-action);
  color: var(--color-on-action);
  font-weight: 800;
  cursor: pointer;
}

.catch-up__all:disabled {
  background: var(--color-ink-soft);
  cursor: progress;
}

/* Carried-over items lie flat on the panel, divided by hairlines. */
.catch-up__body :deep(.catch-up__row) {
  border-radius: 0;
  background: transparent;
}

.catch-up__body :deep(.catch-up__row + .catch-up__row) {
  border-top: 1px solid var(--color-line);
}

.catch-up__chip {
  min-height: var(--tap);
  padding: 0 var(--space-3);
  border: 0;
  border-radius: var(--radius-pill);
  background: var(--color-surface);
  color: var(--color-action-strong);
  font-weight: 700;
  cursor: pointer;
  transition: transform 420ms var(--spring);
}

.catch-up__chip:active:not(:disabled) {
  transform: var(--press);
  transition-duration: 90ms;
}

.catch-up__chip:disabled {
  color: var(--color-ink-soft);
  cursor: progress;
}

.resolved {
  margin-top: var(--space-6);
}

.resolved__list {
  display: grid;
  gap: var(--space-2);
}

/* An appointment that is over and still open: a little quieter, never a warning. */
.today-view__appointment--past {
  opacity: 0.8;
}

.resolved__toggle {
  display: inline-flex;
  gap: var(--space-2);
  align-items: center;
  min-height: var(--tap);
  margin-bottom: var(--space-2);
  padding: 0 var(--space-3);
  border: 0;
  border-radius: var(--radius-pill);
  background: transparent;
  color: var(--color-ink-muted);
  font-weight: 700;
  cursor: pointer;
}

.today-view__empty {
  padding: var(--space-6) var(--space-5);
  border-radius: var(--radius-card);
  background: var(--color-surface);
  text-align: center;
}

.today-view__empty h2 {
  margin: 0;
  font-size: 1.25rem;
  font-weight: 800;
}

.today-view__empty p {
  margin: var(--space-2) 0 0;
  color: var(--color-ink-muted);
}

.today-view__loading {
  display: grid;
  gap: var(--space-2);
}

.today-view__bone {
  height: 4.5rem;
  border-radius: var(--radius-card);
  background: var(--color-surface-flat);
  animation: today-pulse 1.4s ease-in-out infinite alternate;
}

.today-view__bone--focus {
  height: 13rem;
}

@keyframes today-pulse {
  to {
    opacity: 0.5;
  }
}

/* "Liste · Logbuch" under the head; on a phone in two even halves. */
.today-view__panes {
  margin-bottom: var(--space-4);
}

@media (max-width: 39.99rem) {
  .today-view__panes {
    display: grid;
    grid-template-columns: 1fr 1fr;
  }
}

/* The day calendar as a pane: its natural height, scrolling with the page. */
.today-view__calendar-loading {
  min-height: 24rem;
  border-radius: var(--radius-card);
  background: var(--color-surface-flat);
  animation: today-pulse 1.4s ease-in-out infinite alternate;
}

@media (min-width: 56rem) {
  .today-view {
    padding-top: var(--space-6);
  }
}

/*
 * Wide screens use the whole window: the list takes what the day calendar
 * leaves, and the calendar stays in view at the height of the window.
 */
@media (min-width: 64rem) {
  .today-view--split {
    --calendar-width: clamp(22rem, 30vw, 32rem);

    display: grid;
    grid-template-columns: minmax(0, 1fr) var(--calendar-width);
    gap: var(--space-6);
    align-items: start;
    width: calc(100% - 2 * var(--space-6));
  }

  .today-view__calendar {
    position: sticky;
    top: calc(3.5rem + var(--space-4));
    height: calc(100dvh - 3.5rem - var(--space-6));
  }

  /* No plus button floats here: "Neue Quest" sits in the head. */
  .today-view--split {
    padding-bottom: var(--space-6);
  }

  /*
   * The head wraps before the title gets cramped: the controls move as one
   * group to their own line, the title keeps at least 16rem.
   */
  .today-view--split .today-view__header {
    flex-wrap: wrap;
  }

  .today-view--split .today-view__title {
    flex: 1 1 16rem;
  }
}

@media (max-width: 32rem) {
  .today-view {
    padding-top: var(--space-4);
  }
}
</style>
