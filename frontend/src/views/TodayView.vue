<script setup lang="ts">
import { deviceChoice, oneOf } from "../composables/device-choice";
import { computed, onActivated, onDeactivated, ref, watch } from "vue";
import {
  getHabits,
  getToday,
  getTodos,
  restoreDayPlaces,
  updateTodo,
} from "../api/day-planner.api";
import { useRowDialogs } from "../composables/useRowDialogs";
import { useRowHost, type RowCall } from "../composables/useRowHost";
import { useSortable } from "../composables/useSortable";
import { useSwipePages } from "../composables/useSwipePages";
import { useDayDrop } from "../composables/useDayDrop";
import { useTimeboxDrop } from "../composables/useTimeboxDrop";
import type { HeldOther } from "../composables/useTicks";
import { clockLabel } from "../utils/logbook";
import {
  timeboxAnnouncement,
  timeboxDoneLine,
  timeboxMinutes,
} from "../utils/timebox";
import { useViewSession } from "../composables/useViewSession";
import { useTicks } from "../composables/useTicks";
import { useLogRemoval } from "../composables/useLogRemoval";
import { useMediaQuery } from "../composables/useMediaQuery";
import { timedItemKey, timerStateOf, useTimer } from "../composables/useTimer";
import { focusWhenReady } from "../composables/useShortcuts";
import AdoptionQuestion from "../components/AdoptionQuestion.vue";
import CampaignDateQuestion from "../components/CampaignDateQuestion.vue";
import { campaignTodayLabel } from "../utils/campaign-target";
import AppIcon from "../components/AppIcon.vue";
import CreateButton from "../components/CreateButton.vue";
import CreateItemDialog from "../components/CreateItemDialog.vue";
import DayBestCard from "../components/DayBestCard.vue";
import FocusCard from "../components/FocusCard.vue";
import DayRows, { type DayRowsHost } from "../components/DayRows.vue";
import QuickAddQuest from "../components/QuickAddQuest.vue";
import TodayCalendar from "../components/TodayCalendar.vue";
import TodayHints from "../components/TodayHints.vue";
import TodayOtherDay from "../components/TodayOtherDay.vue";
import NotificationAsk from "../components/NotificationAsk.vue";
import TodayWelcome, {
  type TodayStarter,
} from "../components/TodayWelcome.vue";
import { relationLabel } from "../utils/other-day";
import RowDialogs from "../components/RowDialogs.vue";
import ModalDialog from "../components/ModalDialog.vue";
import type { TodoResponse } from "../types/todo";
import {
  addDays,
  getCurrentDateInTimeZone,
  getCurrentTimeInTimeZone,
} from "../utils/date";
import { minutesOfTime } from "../utils/day-plan";
import {
  arrangeToday,
  formatDayHeading,
  formatDuration,
  formatWindow,
  nextChangeAt,
  sortableRows,
} from "../utils/today-agenda";
import { useEventTick } from "../composables/useEventTick";
import {
  dragData,
  DRAGGABLE,
  entryKey,
  isDragged,
  isItem,
  isOpenItem,
  orderRef,
  todayRead,
  withinWindow,
  type EventEntry,
  type ItemEntry,
  type QuestEntry,
  type RunEntry,
  type TodayRead,
} from "../utils/day-entry";
import {
  batchLine,
  movingLine,
  postponePlan,
  stayingLines,
} from "../utils/postpone";
import {
  bringUpUndone,
  orderKeys,
  routineFollowUp,
  startedOnTop,
  todayDrop,
  todayStep,
  type DayPlace,
  type TodayDay,
} from "../utils/day-move";
import { useOrderChanges } from "../composables/useOrderChanges";
import { useBatch, type BatchStep } from "../composables/useBatch";
import { tallyLine } from "../utils/day-tally";
import { useDayClock } from "../composables/useDayClock";
import { workLine } from "../utils/quest-hours";
import { CHALLENGE_HREF, runLine } from "../utils/month-challenge";
import { useRoute, useRouter } from "vue-router";
import { DAY_QUERY, NEW_QUERY, NEW_QUEST } from "../routes";
import {
  entryRow,
  targetOf,
  whereLabel,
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

const postponeOpen = ref(false);
const creationOpen = ref(false);
/** Opened by a long press on Plus: the title is dictated at once. */
const creationDictate = ref(false);
/** Which form the create dialog opens with; a Daily starter opens "Neues Daily". */
const creationKind = ref<"todo" | "habit">("todo");
const creationMessage = ref<string | null>(null);
const catchUpOpen = ref(false);
const resolvedOpen = ref(false);

// A dialog or the campaign question holds the refresh until it is answered;
// the adoption card holds it itself while its answer runs.
const session = useViewSession({
  holding: () =>
    rows.holding() ||
    postponeOpen.value ||
    creationOpen.value ||
    ticks.asking.value ||
    batch.running.value,
});
/* A card's editor, "Anderer Tag …", campaign move and delete; another day's too. */
const rows = useRowDialogs({ root: page, session, today: () => today.value });
const {
  data: read,
  isLoading,
  errorMessage,
  reload: loadToday,
} = session.resource<TodayRead | null>(() => getToday().then(todayRead), {
  initial: null,
  fallbackError: "Heute konnte nicht geladen werden.",
});
const { writeError } = session;

/*
 * The clock moves the focus and the "now" line along through the day: it
 * wakes when an appointment starts or ends, so its turn on the focus card
 * begins and ends on time while the page stays open.
 */
const now = useDayClock((minutes) =>
  read.value ? nextChangeAt(read.value, minutes) : null,
);

const timer = useTimer();
const agenda = computed(() =>
  read.value
    ? arrangeToday(read.value, now.value, timedItemKey(timer))
    : null,
);

/*
 * ‹ › in the head leaf through the days: `?tag=YYYY-MM-DD` shows another
 * day on Heute's cards (TodayOtherDay), plain `#/heute` is today. Only the
 * address holds the day, so the tab bar always leads back to today.
 */
const route = useRoute() as ReturnType<typeof useRoute> | undefined;
const router = useRouter();
const today = computed(() => read.value?.date ?? getCurrentDateInTimeZone());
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
/* On the phone a swipe leafs through the days as ‹ › do. */
const { surface: swipeSurface } = useSwipePages(page, {
  page: (direction) => () => stepDay(direction === "next" ? 1 : -1),
});
const heading = computed(() =>
  otherDay.value || read.value ? formatDayHeading(shownDate.value) : "Heute",
);
/* Counted like every view counts a day: "1 von 7 erledigt · 1 von früher". */
const progress = computed(() =>
  agenda.value ? tallyLine(agenda.value.tally, "today") : null,
);
const progressParts = computed(() => progress.value?.split(" · ") ?? []);
/* Worked time and quest hours in one line that says how they relate. */
const timeLine = computed(() =>
  read.value
    ? workLine(
        read.value.workedMinutes,
        read.value.questHours,
        read.value.workGoal ?? null,
      )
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
  const hours = read.value?.questHours;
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
/*
 * Wide screens, and a phone held sideways (landscape and low, yet wide
 * enough for both): the day calendar stands beside the list. Keep in step
 * with the `today-view--split` rules below.
 */
const wide = useMediaQuery(
  "(min-width: 64rem), (orientation: landscape) and (max-height: 30rem) and (min-width: 40rem)",
);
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
const hasItems = computed(() => (read.value?.entries.length ?? 0) > 0);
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
  () => (read.value && !hasItems.value ? read.value : null),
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
    freshAccount.value = !accountUsed && read.value === emptyDay;
  },
);
/* An appointment on the focus card names its time range above everything else. */
const focusSlot = computed(() =>
  agenda.value?.focusWindow ? formatWindow(agenda.value.focusWindow) : null,
);
/** With nothing left in the order: when the next appointment comes. */
const nextAppointment = computed(() => {
  const next = agenda.value?.nextAppointment;
  return next ? `${next.time} ${next.entry.title}` : null;
});
const openAppointments = computed(() =>
  (agenda.value?.appointments ?? []).some(({ entry }) => isOpenItem(entry)),
);

/*
 * Ticks, skips and quick moves go through `useTicks`; its toast also holds
 * back a Logbuch delete (`useLogRemoval`).
 */
const ticks = useTicks(session.write, {
  onOtherUndo: (held) => {
    if (held.kind === "log") restoreLog(held.id);
    if (held.kind === "timebox") void undoTimebox(held);
  },
});
const { hiddenLogs, removeLog, restoreLog } = useLogRemoval(
  ticks.offerUndo,
  session.write,
);

/*
 * A card's steps, its ring, menu and keys (`useRowHost`: the campaign
 * question, the focus wrap, the status line). What only Heute has goes
 * with each card (`callOf`); N and "Auf morgen" in the command menu are
 * Heute's own keys.
 */
function focusQuickAdd(): void {
  if (!showsList.value) choosePane("list");
  void focusWhenReady(() =>
    page.value?.querySelector<HTMLElement>('input[name="quickTitle"]'),
  );
}
/*
 * `?neu=quest` (a widget or app shortcut, docs/widgets.md) puts the cursor
 * into „Quest hinzufügen“ once; the address loses the query again, so
 * going back does not ask a second time.
 */
watch(
  () => route?.query[NEW_QUERY],
  (asked) => {
    if (asked !== NEW_QUEST) return;
    focusQuickAdd();
    const { [NEW_QUERY]: _asked, ...rest } = route!.query;
    void router.replace({ query: rest });
  },
  { immediate: true },
);
const host = useRowHost<ItemEntry>({
  root: page,
  today: () => today.value,
  session,
  ticks,
  dialogs: rows,
  rows: () => read.value?.entries.filter(isItem) ?? [],
  call: (item) => callOf(item),
  said: (line) => (orderMessage.value = line),
  keys: {
    handlers: {
      "quest.new": focusQuickAdd,
    },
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
});

function isUpdating(item: ItemEntry): boolean {
  return host.busy(entryKey(item));
}

/** The ring: done (a campaign with open quests asks first), or open again. */
function toggleItem(item: ItemEntry): void {
  void host.tick(item);
}

/**
 * Today's run of the running Monats-Challenge in the day's list: the open
 * one, or the one done today. It stands in the order like any other item
 * (in the evening right below the focus card, see `arrangeToday`) and says
 * in its meta line where the challenge stands.
 */
const challengeRun = computed<RunEntry | null>(() => {
  const challenge = read.value?.monthChallenge;
  if (!challenge || challenge.todayRun === "none") return null;
  return (
    read.value!.entries.find(
      (entry): entry is RunEntry =>
        entry.kind === "run" &&
        entry.habitId === challenge.habitId &&
        (challenge.todayRun === "open"
          ? entry.occurrenceId === challenge.todayOccurrenceId
          : entry.status === "completed"),
    ) ?? null
  );
});

/** "Monats-Challenge · Tag 2 · noch 4" for today's run; null for every other item. */
function challengeLine(item: ItemEntry): string | null {
  const challenge = read.value?.monthChallenge;
  return challenge && item === challengeRun.value ? runLine(challenge) : null;
}

/** Movable to `date` without a dialog; appointments and habit limits ask. */
function quickMovable(item: ItemEntry, date: string): boolean {
  if (item.kind === "quest") return item.timeOfDay === null;
  return withinWindow(item, date, today.value);
}

/** A card's steps, for the chips of what was carried over. */
function stepsOf(item: ItemEntry) {
  return host.of(item);
}

const quickToday = computed(() => {
  const today = read.value?.date;
  if (!today || !agenda.value) return [];
  return agenda.value.carriedOver.filter((item) => quickMovable(item, today));
});
const tomorrow = computed(() =>
  read.value ? addDays(read.value.date, 1) : "",
);

/*
 * "Alle heute einplanen" and "Auf morgen" move card after card as one
 * batch: shut while it runs, and a stop on the way says how far it got.
 */
const batch = useBatch();
function moveStep(item: ItemEntry, date: string, confirmFixed = false) {
  let kept = false;
  return ticks
    .move(targetOf(entryRow(item)), date, {
      key: entryKey(item),
      confirmFixed,
      kept: () => (kept = true),
    })
    .then((moved): BatchStep => (moved ? "done" : kept ? "kept" : "failed"));
}

async function catchUpAll(): Promise<void> {
  const today = read.value?.date;
  if (!today) return;
  const outcome = await batch.run(quickToday.value, (item) =>
    moveStep(item, today),
  );
  if (outcome?.stopped) creationMessage.value = batchLine(outcome, "heute");
}

/** A card asked for its editor; a daily opens with the notes of this run. */
function openEditing(item: ItemEntry): void {
  host.edit(item);
}

/* The order of the day: the focus card is its head, the rows follow. */
const order = ref<HTMLElement | null>(null);
const orderMessage = ref("");
const sortables = computed(() =>
  agenda.value ? sortableRows(agenda.value) : [],
);
const orderRefs = computed(() =>
  (agenda.value?.dayOrder ?? []).map(orderRef),
);

/*
 * After ticking a cue the toast names its follower, and the follower comes
 * up as the focus card unless the stopwatch holds another (`routineFollowUp`).
 * "Rückgängig" takes back only that step (`bringUpUndone`): a day sorted
 * during the toast keeps its order.
 */
function routineStep(item: ItemEntry): Pick<RowCall, "next" | "ticked"> {
  const day = read.value && todayDay(read.value);
  if (item.kind !== "run" || item.status !== "pending" || !day) return {};
  const { next } = routineFollowUp(day, item);
  if (!next) return {};
  let before: DayPlace[] = [];
  let brought: string[] = [];
  let broughtUp: Promise<boolean> = Promise.resolve(false);
  return {
    next: next.title,
    ticked: (done) => {
      if (done)
        broughtUp = orderChanges
          .run((current) => {
            const shown = todayDay(current);
            if (!shown) return null;
            const followUp = routineFollowUp(shown, item);
            before = followUp.before;
            return followUp.bringUp;
          })
          .then((moved) => {
            const shown = read.value && todayDay(read.value);
            if (moved && shown) brought = orderKeys(shown);
            return moved;
          });
      else
        void broughtUp.then(
          (moved) =>
            moved &&
            orderChanges.run((current) => {
              const shown = todayDay(current);
              return shown && bringUpUndone(shown, before, brought);
            }),
        );
    },
  };
}

/*
 * Every change of the day's order (a drag, "Nach oben" / "Nach unten")
 * shows at once and is then written (`useOrderChanges`); Heute's own
 * rules come with its day (`todayDrop`, `todayStep`).
 */
const orderChanges = useOrderChanges(read, session, {
  key: "order",
  said: (line) => (orderMessage.value = line),
  root: page,
});
function todayDay(current: TodayRead): TodayDay | null {
  return agenda.value && { read: current, agenda: agenda.value };
}

/*
 * A stopwatch started here (this device's own press, so `busy`) brings its
 * card up as the focus card once (`startedOnTop`); pausing, resuming or a
 * stopwatch read from another device moves nothing, and the card can be
 * sorted down like any other.
 */
let onScreen = true;
onActivated(() => (onScreen = true));
onDeactivated(() => (onScreen = false));
watch(
  () => timedItemKey(timer),
  (key, previous) => {
    if (!key || key === previous || !onScreen || !timer?.busy.value) return;
    void orderChanges.run((current) => {
      const day = todayDay(current);
      return day && startedOnTop(day, key);
    });
  },
  { flush: "sync" },
);
/** "Nach oben" / "Nach unten" in the menu; the focus stays on its menu button. */
function stepOf(item: ItemEntry, direction: "up" | "down") {
  const day = read.value && todayDay(read.value);
  if (!day || !todayStep(day, item, direction)) return undefined;
  return () =>
    void orderChanges.run(
      (current) => {
        const shown = todayDay(current);
        return shown && todayStep(shown, item, direction);
      },
      { key: entryKey(item) },
    );
}

/*
 * Planen per Ziehen (docs/timebox.md): a card dropped on the day calendar
 * beside the list gets the day and the quarter hour it lands on, its Soll
 * stays its length; it becomes an appointment, sorted by its time among the
 * others. The toast takes it back.
 */
const timebox = useTimeboxDrop({
  entryOf: (drag) =>
    sortables.value.find((entry) => isDragged(entry, drag)) ?? null,
  busy: (entry) => session.busy.value || host.busy(entryKey(entry)),
  place: placeQuest,
  notice: (line) => notice(line),
  now: () =>
    shownDate.value === getCurrentDateInTimeZone()
      ? minutesOfTime(getCurrentTimeInTimeZone())
      : null,
});
async function placeQuest(quest: QuestEntry, start: number): Promise<void> {
  const before = {
    date: quest.date,
    timeOfDay: quest.timeOfDay,
    dayPosition: quest.dayPosition ?? null,
  };
  const placed = await session.write(
    () =>
      updateTodo(quest.todoId, {
        scheduledDate: today.value,
        timeOfDay: clockLabel(start),
        timeboxed: true,
      }),
    {
      key: entryKey(quest),
      fallbackError: `„${quest.title}“ konnte nicht eingeplant werden.`,
    },
  );
  if (!placed) return;
  orderMessage.value = timeboxAnnouncement(
    quest.title,
    start,
    timeboxMinutes(quest.plannedDurationMinutes),
  );
  ticks.offerUndo(
    { kind: "timebox", todoId: quest.todoId, before },
    timeboxDoneLine(quest.title, start),
  );
}
/** "Rückgängig": its day and time as they were, and its place in the order. */
async function undoTimebox(
  held: Extract<HeldOther, { kind: "timebox" }>,
): Promise<void> {
  const { todoId, before } = held;
  await session.write(
    async () => {
      await updateTodo(todoId, {
        scheduledDate: before.date,
        timeOfDay: before.timeOfDay,
      });
      if (before.date)
        await restoreDayPlaces([
          { type: "todo", id: todoId, dayPosition: before.dayPosition },
        ]);
    },
    {
      key: `todo-${todoId}`,
      fallbackError: "Das Einplanen ließ sich nicht zurücknehmen.",
    },
  );
}

/* The whole card drags: the focus card and every row of the order. */
useSortable(order, {
  item: DRAGGABLE,
  onMove: (from, to) =>
    void orderChanges.run((current) => {
      const day = todayDay(current);
      return day && todayDrop(day, from, to);
    }),
  // A card dropped on "Auf morgen" in the head moves there, at once, an
  // appointment with its time; what may not move says why. One dropped on
  // the day calendar beside the list is planned at that time.
  dropTarget: [
    useDayDrop({
      entryOf: (drag) =>
        sortables.value.find((entry) => isDragged(entry, drag)) ??
        null,
      today: () => today.value,
      busy: (entry) => session.busy.value || host.busy(entryKey(entry)),
      ticks,
      notice: (line) => notice(line),
    }),
    timebox.target,
  ],
});

/** A short line above the list: what a drop did or why it did not. */
function notice(line: string): void {
  creationMessage.value = line;
}

/* "In den Alltag übernehmen?" was answered; the day reads anew without the card. */
function onAdoptionAnswered(message: string): void {
  notice(message);
}
// A line about one day does not follow to the next.
watch(shownDate, () => (creationMessage.value = null));

/* A Google event ticked off in the list: only the app keeps the tick. */
const tickEvent = useEventTick(
  read,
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
          timerStateOf(timer, targetOf(entryRow(item))) !== null,
      )
    : { moving: [], staying: [] },
);
const postponable = computed(() => postponing.value.moving);
async function postponeAll(): Promise<void> {
  const items = postponable.value;
  postponeOpen.value = false;
  // An often postponed quest asks first; one it keeps stays, the rest go.
  const outcome = await batch.run(items, (item) =>
    moveStep(item, tomorrow.value, true),
  );
  if (outcome) creationMessage.value = batchLine(outcome, "morgen");
}

const creationBlocked = computed(
  () =>
    isLoading.value || session.busy.value || rows.holding() || batch.running.value,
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
/*
 * A quest created from Heute starts planned for the day shown: today, or
 * the day leafed to; a day that is over takes no new quests, so today.
 */
const creationDay = computed(() =>
  shownDate.value < today.value ? today.value : shownDate.value,
);
async function onCreated(
  kind: "todo" | "habit",
  todo?: TodoResponse,
): Promise<void> {
  creationMessage.value =
    kind === "habit"
      ? "Daily erstellt. Es erscheint ab seinem Startdatum an fälligen Tagen."
      : todo?.scheduledDate
        ? `Quest erstellt. Sie steht ${whereLabel(todo.scheduledDate, today.value)}.`
        : "Quest erstellt. Ohne Tag findest du sie im Questlog.";
  await session.applied();
  creationOpen.value = false;
}

/**
 * A card with what only Heute has: the order of the day, the focus card's
 * way into the Fokus-Modus, the challenge's page and what follows a cue.
 */
function callOf(item: ItemEntry): RowCall {
  const isFocus = item === agenda.value?.focus;
  return {
    key: entryKey(item),
    row: entryRow(item),
    // The Fokus-Modus has no Später or Überspringen for an appointment.
    focusMode:
      isFocus && !focusSlot.value
        ? () => void router.push({ name: "focus" })
        : undefined,
    // The challenge's own place is in the Dailies.
    openChallenge: () => void router.push(CHALLENGE_HREF.slice(1)),
    step: (direction) => stepOf(item, direction),
    ...routineStep(item),
  };
}
/** `past`: an appointment that is over but open leads with "Anderer Tag …". */
function menuOf(item: ItemEntry, past = false): MenuEntry[] {
  return read.value ? host.menu(item, { past }) : [];
}

/* What Heute's rows do (`DayRows`): its row host and the event tick. */
const rowsHost: DayRowsHost<ItemEntry | EventEntry> = {
  busy: isUpdating,
  menu: menuOf,
  toggle: toggleItem,
  edit: openEditing,
  eventBusy: (event) => session.isWriting(`event-${event.eventId}`),
  tickEvent: (event, done) =>
    tickEvent({ id: event.eventId, title: event.title }, done),
};
/* On a phone only the next two rows without a time carry their Warum. */
function whyOnPhone(row: { time?: string | null }, index: number): boolean {
  return !row.time && index < 2;
}
/* "von früher"; "abgeschlossen": resolved items, then ticked-off events. */
const carriedRows = computed(() =>
  (agenda.value?.carriedOver ?? []).map((entry) => ({ entry })),
);
const resolvedRows = computed(() =>
  agenda.value
    ? [...agenda.value.resolved, ...agenda.value.resolvedEvents].map(
        (entry) => ({ entry }),
      )
    : [],
);

/*
 * Leaving for another view ends what belongs to this one, as unmounting
 * did: its dialogs close (their scroll lock with them; a card's dialog with
 * `useRowHost`) and old notices go. The campaign question and a held undo
 * end with `useTicks`.
 */
onDeactivated(() => {
  postponeOpen.value = false;
  creationOpen.value = false;
  creationMessage.value = null;
  orderMessage.value = "";
});

</script>

<template>
  <main
    ref="page"
    class="today-view"
    :class="{ 'today-view--split': wide }"
  >
    <div class="today-view__list" v-bind="swipeSurface">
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
              :disabled="
                isLoading ||
                rows.busy.value ||
                session.busy.value ||
                batch.running.value
              "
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

      <!-- The Android app's first start: may it notify? -->
      <NotificationAsk v-if="!otherDay" />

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
        :date="creationDay"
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

      <div v-if="writeError" class="alert today-view__error" role="alert">
        <p>{{ writeError }}</p>
      </div>

      <div v-if="!otherDay" v-show="showsList" class="today-view__day">
        <QuickAddQuest
          v-if="read"
          ref="quickAdd"
          :date="read.date"
          :order="orderRefs"
          @created="session.applied()"
        />

        <!-- A campaign's target date today: one quiet line, no countdown. -->
        <ul
          v-if="read?.campaignDates.length && !isLoading"
          class="today-view__targets"
          aria-label="Zieldaten heute"
        >
          <li v-for="target in read.campaignDates" :key="target.id">
            <AppIcon name="flag" />{{ campaignTodayLabel(target) }}
          </li>
        </ul>

        <!-- An open campaign whose date went by asks, calmly, what comes next. -->
        <CampaignDateQuestion
          v-if="read?.campaignQuestion && !isLoading"
          :key="`${read.campaignQuestion.id}-${read.campaignQuestion.targetDate}`"
          :question="read.campaignQuestion"
          :today="read.date"
          :disabled="session.busy.value"
          @answered="notice"
        />

        <!-- A closed challenge on a Daily made for it asks once, calmly, until answered. -->
        <AdoptionQuestion
          v-if="read?.challengeQuestion && !isLoading"
          :key="read.challengeQuestion.id"
          card
          :question="read.challengeQuestion"
          :disabled="session.busy.value"
          @answered="onAdoptionAnswered"
        />

        <TodayHints v-if="read" :today="read.date" :entries="read.entries" />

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
              :data-focus-key="entryKey(agenda.focus)"
              v-bind="dragData(agenda.focus, today)"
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
              their Warum, so the day stays short. A run right after its cue's
              run hangs under it with a line, the focus card's too.
            -->
            <DayRows
              :rows="agenda.list"
              :today="today"
              :host="rowsHost"
              sortable
              chain
              :lead="agenda.focus"
              :challenge="challengeLine"
              :why-on-phone="whyOnPhone"
              level-hint
            />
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
                :disabled="session.busy.value || batch.running.value"
                @click="catchUpAll"
              >
                Alle {{ quickToday.length }} heute einplanen
              </button>
              <DayRows
                v-slot="{ item }"
                :rows="carriedRows"
                :today="today"
                :host="rowsHost"
                :challenge="challengeLine"
                level-hint
                compact
              >
                <button
                  v-if="read && quickMovable(item, read.date)"
                  class="catch-up__chip"
                  type="button"
                  :disabled="isUpdating(item)"
                  :aria-label="`${item.title} heute einplanen`"
                  @click="stepsOf(item)?.move?.(read.date)"
                >
                  Heute
                </button>
                <button
                  v-if="quickMovable(item, tomorrow)"
                  class="catch-up__chip"
                  type="button"
                  :disabled="isUpdating(item)"
                  :aria-label="`${item.title} auf morgen`"
                  @click="stepsOf(item)?.move?.(tomorrow)"
                >
                  Morgen
                </button>
                <button
                  v-if="item.kind === 'quest' || !!item.moveUntil"
                  class="catch-up__chip"
                  type="button"
                  data-move-button
                  :disabled="isUpdating(item)"
                  :aria-label="`${item.title} auf einen anderen Tag`"
                  @click="stepsOf(item)?.pickDay?.()"
                >
                  Anderer Tag
                </button>
                <button
                  v-if="item.kind === 'run'"
                  class="catch-up__chip"
                  type="button"
                  :disabled="isUpdating(item)"
                  :aria-label="`${item.title} überspringen`"
                  @click="stepsOf(item)?.skip?.()"
                >
                  Überspringen
                </button>
              </DayRows>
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
              <DayRows
                :rows="resolvedRows"
                :today="today"
                :host="rowsHost"
                :challenge="challengeLine"
                level-hint
              />
            </div>
          </section>
        </template>

        <!-- In the evening, at the end of the day's list: the day's best. -->
        <DayBestCard v-if="read && !isLoading" :date="read.date" />
      </div>
    </div>

    <!--
      Today on one hour axis: on wide screens beside the list, in view while
      it scrolls; narrower as the "Logbuch" pane, scrolling with the page.
    -->
    <TodayCalendar
      v-if="showsCalendar && (read || otherDay)"
      class="today-view__calendar"
      v-bind="swipeSurface"
      :date="shownDate"
      :hidden-logs="hiddenLogs"
      :flow="!wide"
      :drop-preview="otherDay ? null : timebox.preview.value"
      :drop-hint="otherDay ? null : timebox.hint.value"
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

/* Today's campaign dates: a fact in ink, never a warning colour. */
.today-view__targets {
  display: grid;
  gap: var(--space-1);
  margin: 0 0 var(--space-4);
  padding: 0;
  list-style: none;
  color: var(--color-ink);
  font-weight: 700;
}

.today-view__targets li {
  display: flex;
  gap: var(--space-2);
  align-items: center;
  min-width: 0;
  overflow-wrap: break-word;
}

.today-view__targets :deep(svg) {
  flex: none;
  width: 1.125rem;
  height: 1.125rem;
  color: var(--color-ink-muted);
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
 * A chained run's line (`DayRows`) under the focus card: the gap is wider
 * by the card's own margin; the line still reaches it.
 */
.order > .focus + :deep(.day-rows__chained::before) {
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
.catch-up__body :deep(.planner-item) {
  border-radius: 0;
  background: transparent;
}

.catch-up__body :deep(.planner-item + .planner-item) {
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

/*
 * A phone held sideways: list and calendar side by side as on a wide
 * screen, closer together, the calendar a little narrower and as tall as
 * the low window allows. Keep the query in step with `wide` above.
 */
@media (orientation: landscape) and (max-height: 30rem) and (min-width: 40rem) and (max-width: 63.99rem) {
  .today-view--split {
    --calendar-width: clamp(16rem, 40vw, 22rem);

    display: grid;
    grid-template-columns: minmax(0, 1fr) var(--calendar-width);
    gap: var(--space-4);
    align-items: start;
    width: calc(100% - 2 * var(--space-4));
    padding-top: var(--space-3);
    padding-bottom: var(--space-4);
  }

  .today-view--split .today-view__calendar {
    position: sticky;
    top: calc(3.5rem + var(--space-2));
    height: calc(100dvh - 3.5rem - var(--space-4));
  }

  .today-view--split .today-view__header {
    flex-wrap: wrap;
  }
}

@media (max-width: 32rem) {
  .today-view {
    padding-top: var(--space-4);
  }
}
</style>
