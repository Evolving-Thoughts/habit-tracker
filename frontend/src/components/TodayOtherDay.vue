<script setup lang="ts">
import { computed, onDeactivated, ref } from "vue";
import CampaignCompletionDialog from "./CampaignCompletionDialog.vue";
import DayBestDay from "./DayBestDay.vue";
import DayReflection from "./DayReflection.vue";
import PlannerItem from "./PlannerItem.vue";
import QuickAddQuest from "./QuickAddQuest.vue";
import AppIcon from "./AppIcon.vue";
import CalendarEventRow from "./CalendarEventRow.vue";
import UndoToast from "./UndoToast.vue";
import { getPlan } from "../api/day-planner.api";
import { useViewSession } from "../composables/useViewSession";
import { useListFocus } from "../composables/useListFocus";
import type { RowDialogs } from "../composables/useRowDialogs";
import { useRowActions, type RowCall } from "../composables/useRowActions";
import { useSortable } from "../composables/useSortable";
import { useDayDrop } from "../composables/useDayDrop";
import { useEventTick } from "../composables/useEventTick";
import { usePlanMove } from "../composables/usePlanMove";
import { useTicks } from "../composables/useTicks";
import {
  dragData,
  drags,
  DRAGGABLE,
  entryKey,
  isDragged,
  orderRef,
  planRead,
  type DayEntry,
  type PlanRead,
} from "../utils/day-entry";
import { boardDrop } from "../utils/day-move";
import { dayRelation, tallyLine } from "../utils/day-tally";
import { dayLabel } from "../utils/history";
import { relationLabel, tallyOfEntries } from "../utils/other-day";
import { entryRow, type MenuEntry } from "../utils/row-actions";
import { doneEntries, openEntries } from "../utils/week-plan";

/**
 * Heute on another day, reached with ‹ › in its head. The day comes from
 * the Plan's read, so a past day lists what was done and skipped, with the
 * day's reflection and its best; a later day lists what is planned, takes
 * new quests, sorts by dragging and moves a card with its menu. A quest
 * ticks as on today (`useTicks`: sound, undo toast, the campaign question).
 * The focus card and the stopwatch stay with today. A card's editor and the
 * dialogs of its menu are Heute's (`dialogs`). See docs/day-order.md ›
 * Andere Tage.
 */
const props = defineProps<{
  date: string;
  today: string;
  /** Heute's row dialogs: editor, "Anderer Tag …", campaign move, delete. */
  dialogs: RowDialogs;
  /** A dialog of the view is open: nothing here starts meanwhile. */
  held: boolean;
}>();
const emit = defineEmits<{
  /** A short line for above the list: what a drop did or why it did not. */
  notice: [line: string];
}>();

const session = useViewSession({ holding: () => props.held });
const {
  data: plan,
  isLoading,
  errorMessage,
  reload,
} = session.resource<PlanRead | null>(
  (signal) => getPlan(props.date, 1, signal).then(planRead),
  {
    initial: null,
    fallbackError: "Der Tag konnte nicht geladen werden.",
    params: [() => props.date],
    resetOnLoad: true,
  },
);
/* Ticks and moves off this day: the paths today's cards take. */
const ticks = useTicks(session.write);
/* Leaving the view: the campaign question says no, a held undo goes through. */
onDeactivated(() => {
  ticks.answerCampaign(false);
  ticks.flushUndo();
});

const day = computed(() =>
  plan.value?.days.find((entry) => entry.date === props.date) ?? null,
);
const open = computed(() => (day.value ? openEntries(day.value) : []));
const done = computed(() => (day.value ? doneEntries(day.value) : []));
const relation = computed(() => dayRelation(props.date, props.today));
const ahead = computed(() => relation.value === "future");
const tally = computed(() =>
  day.value
    ? tallyLine(tallyOfEntries(day.value.entries), relation.value)
    : null,
);
/* "morgen", "gestern"; a day further away by its date ("Donnerstag, 3. Dez."). */
const name = computed(() => {
  const relation = relationLabel(props.date, props.today);
  if (!relation) return "heute";
  return /^(in|vor) /.test(relation)
    ? dayLabel(props.date)
    : relation.toLowerCase();
});

const busy = computed(() => props.held || session.busy.value);

const root = ref<HTMLElement | null>(null);
const list = ref<HTMLElement | null>(null);
/* Status line for a move: read out, since the card itself moved. */
const status = ref("");

/*
 * A card's steps, its ring and menu: Heute's, performed the same way
 * (`useRowActions`), through Heute's dialogs. The order of the day, the
 * Fokus-Modus and the stopwatch belong to today, so their steps stay away.
 */
const rowActions = useRowActions({
  today: () => props.today,
  session,
  ticks,
  focus: useListFocus(root),
  dialogs: props.dialogs,
  said: (line) => (status.value = line),
  busy: () => busy.value,
});
function callOf(entry: DayEntry): RowCall {
  return { key: entryKey(entry), row: entryRow(entry) };
}
/* Sorting within the day, by every kind of card: the Plan's move. */
const moves = usePlanMove({ plan }, session, {
  key: "day",
  said: (line) => (status.value = line),
  refused: (line) => emit("notice", line),
});
useSortable(list, {
  item: DRAGGABLE,
  accepts: () => !busy.value,
  onMove: (_from, _to, { item, list: target, index }) => {
    const drop = boardDrop(item, target, index);
    if (!drop || busy.value) return;
    void moves.move(drop);
  },
  // A card dropped on "Heute" in the head moves to today.
  dropTarget: useDayDrop({
    entryOf: (drag) => open.value.find((entry) => isDragged(entry, drag)) ?? null,
    today: () => props.today,
    busy: () => busy.value,
    ticks,
    notice: (line) => emit("notice", line),
  }),
});

/* A Google event ticked off here: the rule Heute has. */
const tickEvent = useEventTick(plan, session, (line) => (status.value = line));

/** A tap on a card opens Heute's editor; a run with the notes of its own run. */
function edit(entry: DayEntry): void {
  if (!busy.value) rowActions.edit(callOf(entry));
}

/**
 * A quest's ring: done through the path every ring takes, so it sounds,
 * offers its undo and asks first for a campaign with open quests, as on
 * today; done, it opens again without a toast.
 */
function toggle(entry: DayEntry): void {
  if (entry.kind === "quest") void rowActions.tick(callOf(entry));
}

/** A card's menu; a Google event changes in Google only and has none. */
function menu(entry: DayEntry): MenuEntry[] {
  return rowActions.menu(callOf(entry));
}

</script>

<template>
  <div ref="root" class="other-day" :data-date="date">
    <p v-if="tally" class="other-day__tally">{{ tally }}</p>

    <QuickAddQuest
      v-if="ahead"
      :date="date"
      :label="`Quest für ${name} hinzufügen`"
      :order="open.map(orderRef)"
      @created="session.applied()"
    />

    <div v-if="errorMessage" class="alert other-day__error">
      <p role="alert">{{ errorMessage }}</p>
      <button
        class="btn btn--ground"
        type="button"
        :disabled="isLoading"
        @click="reload()"
      >
        <AppIcon name="refresh" />Erneut versuchen
      </button>
    </div>

    <div
      v-if="isLoading"
      class="other-day__loading"
      role="status"
      aria-label="Tag wird geladen"
    >
      <span class="other-day__bone" />
      <span class="other-day__bone" />
    </div>

    <template v-else-if="day">
      <p v-if="!day.entries.length" class="other-day__empty">
        {{
          ahead
            ? `Für ${name} ist noch nichts geplant.`
            : "An diesem Tag ist nichts erledigt worden."
        }}
      </p>

      <!--
        The day's open entries in its order, its Google events among them at
        their places (the server's order). Quests, stored runs and, on a
        later day, the events drag, like Heute's; an event keeps its time.
        The cards' titles are h3: the list carries its h2 for screen readers.
      -->
      <h2 v-if="open.length" class="visually-hidden">
        {{ ahead ? "Geplant" : "Offen" }}
      </h2>
      <div
        v-if="open.length"
        ref="list"
        class="other-day__list"
        :data-date="date"
      >
        <template v-for="entry in open" :key="entryKey(entry)">
          <CalendarEventRow
            v-if="entry.kind === 'event'"
            v-bind="dragData(entry, today)"
            :draggable="drags(entry, today)"
            checkable
            :time="entry.timeOfDay ?? ''"
            :title="entry.title"
            :past="!ahead"
            :busy="session.isWriting(`event-${entry.eventId}`)"
            @toggle="tickEvent({ id: entry.eventId, title: entry.title }, true)"
          />
          <PlannerItem
            v-else
            :data-focus-key="entryKey(entry)"
            v-bind="dragData(entry, today)"
            :item="entry"
            :is-updating="busy"
            :checkable="entry.kind === 'quest'"
            :measurable="false"
            :menu="menu(entry)"
            :sortable="drags(entry, today)"
            :forecast="entry.kind === 'forecast'"
            :time="entry.timeOfDay"
            @toggle="toggle(entry)"
            @edit="edit(entry)"
          />
        </template>
      </div>

      <section v-if="done.length" class="other-day__done" aria-label="Abgeschlossen">
        <h2 class="other-day__heading">Abgeschlossen</h2>
        <template v-for="entry in done" :key="entryKey(entry)">
          <CalendarEventRow
            v-if="entry.kind === 'event'"
            checkable
            done
            :time="entry.timeOfDay ?? ''"
            :title="entry.title"
            :busy="session.isWriting(`event-${entry.eventId}`)"
            @toggle="tickEvent({ id: entry.eventId, title: entry.title }, false)"
          />
          <PlannerItem
            v-else
            :data-focus-key="entryKey(entry)"
            :item="entry"
            :is-updating="busy"
            :checkable="entry.kind === 'quest'"
            :measurable="false"
            @toggle="toggle(entry)"
            @edit="edit(entry)"
          />
        </template>
      </section>
    </template>

    <!-- A day that is over: what it was, in words. -->
    <template v-if="!ahead">
      <DayReflection :key="`reflection-${date}`" :date="date" />
      <DayBestDay :key="`best-${date}`" :date="date" />
    </template>

    <p class="visually-hidden" role="status">{{ status }}</p>

    <CampaignCompletionDialog
      v-if="ticks.campaignQuestion.value"
      :title="ticks.campaignQuestion.value.title"
      :open="ticks.campaignQuestion.value.open"
      @confirm="ticks.answerCampaign(true)"
      @cancel="ticks.answerCampaign(false)"
    />
    <UndoToast
      class="other-day__toast"
      :label="ticks.undo.value?.label ?? null"
      @undo="ticks.undoLast"
    />
  </div>
</template>

<style scoped>
.other-day {
  display: grid;
  gap: var(--space-3);
}
.other-day__tally {
  margin: 0;
  color: var(--color-ink-muted);
  font-weight: 700;
}
.other-day__list,
.other-day__done {
  display: grid;
  gap: var(--space-2);
}
.other-day__heading {
  margin: var(--space-3) 0 0;
  color: var(--color-ink-muted);
  font-size: 0.875rem;
  font-weight: 800;
  letter-spacing: 0.02em;
}
.other-day__empty {
  margin: 0;
  padding: var(--space-5) var(--space-4);
  border-radius: var(--radius-card);
  background: var(--color-surface);
  color: var(--color-ink-muted);
  text-align: center;
}
.other-day__loading {
  display: grid;
  gap: var(--space-2);
}
.other-day__bone {
  height: 4rem;
  border-radius: var(--radius-card);
  background: var(--color-ground-deep);
}
</style>
