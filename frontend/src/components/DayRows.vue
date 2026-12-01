<script lang="ts">
import type { DayEntry, EventEntry } from "../utils/day-entry";
import type { MenuEntry } from "../utils/row-actions";

/**
 * One row of a day's list: an entry, with the clock time of its leading
 * column (an appointment, a timed daily, an event) and whether it is over.
 */
export type DayRow<T extends DayEntry = DayEntry> = {
  entry: T;
  time?: string | null;
  past?: boolean;
};

/** A day's own work: a quest, a stored run or a forecast run. */
export type DayRowItem<T extends DayEntry> = Exclude<T, EventEntry>;

/**
 * What a row does, the view's engine behind it: Heute's or another day's
 * (`useRowHost`, `useEventTick`). `past` leads the menu with "Anderer Tag …".
 */
export type DayRowsHost<T extends DayEntry> = {
  busy: (item: DayRowItem<T>) => boolean;
  menu: (item: DayRowItem<T>, past: boolean) => MenuEntry[];
  toggle: (item: DayRowItem<T>) => void;
  edit: (item: DayRowItem<T>) => void;
  eventBusy: (event: EventEntry) => boolean;
  tickEvent: (event: EventEntry, done: boolean) => void;
};
</script>

<script setup lang="ts" generic="T extends DayEntry">
import { computed } from "vue";
import CalendarEventRow from "./CalendarEventRow.vue";
import PlannerItem from "./PlannerItem.vue";
import { dragData, drags, entryKey } from "../utils/day-entry";
import { chainIndents, type ChainIndent } from "../utils/routine-cue";

/**
 * The rows of a day, the one place that draws them: Heute's order below the
 * focus card, its "von früher" and "abgeschlossen", and another day's open
 * and done lists. A Google event is a `CalendarEventRow`, everything else a
 * `PlannerItem`; the view brings its engine (`host`), so every card feature
 * reaches every day at once. Renders the rows only, without a wrapper: the
 * view's list stays the direct parent the drag code sorts in (`useSortable`,
 * `useBoardList`), the focus card can stand in it before them.
 */
const props = withDefaults(
  defineProps<{
    rows: readonly DayRow<T>[];
    /** Today's date: what drags is decided against it (`drags`). */
    today: string;
    host: DayRowsHost<T>;
    /** Rows of a sortable order: each carries its drag data and lifts as a whole. */
    sortable?: boolean;
    /**
     * A run right after its cue's run hangs under it with a line
     * (`chainIndents`); `lead` is the card just above the first row, the
     * focus card, whose chain the first row may continue.
     */
    chain?: boolean;
    lead?: DayEntry | null;
    /** "Monats-Challenge · Tag 2 · noch 4" for today's run; null for the rest. */
    challenge?: (item: DayRowItem<T>) => string | null;
    /** Rows whose Warum stays on a phone too; the others show it from 40rem. */
    whyOnPhone?: (row: DayRow<T>, index: number) => boolean;
    /** Which rows show a ring; every one by default. */
    checkable?: (item: DayRowItem<T>) => boolean;
    /** Shows ▶ on open rows; the stopwatch belongs to today. */
    measurable?: boolean;
    /** Heute: an open run in the Level after a miss says it goes up again. */
    levelHint?: boolean;
    /** Carried over: the original day and the slot's choices instead of ▶ and menu. */
    compact?: boolean;
  }>(),
  {
    sortable: false,
    chain: false,
    lead: null,
    challenge: () => null,
    whyOnPhone: () => false,
    checkable: () => true,
    measurable: true,
    levelHint: false,
    compact: false,
  },
);

defineSlots<{
  /** The choices of a compact row ("Heute", "Morgen", …). */
  default?: (scope: { item: DayRowItem<T> }) => unknown;
}>();

/** Each row told apart once: an event or the day's own work. */
const shown = computed(() =>
  props.rows.map((row) => {
    const { entry } = row;
    return {
      row,
      key: entryKey(entry),
      event: entry.kind === "event" ? (entry as EventEntry) : null,
      item: entry.kind === "event" ? null : (entry as DayRowItem<T>),
      lifts: props.sortable && drags(entry, props.today),
      drag: props.sortable ? dragData(entry, props.today) : {},
    };
  }),
);

const indents = computed<ReadonlyMap<DayEntry, ChainIndent>>(() => {
  if (!props.chain) return new Map();
  const lead = props.lead;
  const timed = new Set<DayEntry>(
    props.rows.filter((row) => row.time).map((row) => row.entry),
  );
  return chainIndents<DayEntry>(
    [...(lead ? [lead] : []), ...props.rows.map((row) => row.entry)],
    (row) => timed.has(row),
  );
});

function rowClass(row: DayRow<T>): string[] {
  const indent = indents.value.get(row.entry);
  return [
    ...(row.time ? ["day-rows__appointment"] : []),
    ...(row.time && row.past ? ["day-rows__appointment--past"] : []),
    ...(indent ? ["day-rows__chained", `day-rows__chained--${indent}`] : []),
  ];
}
</script>

<template>
  <template
    v-for="({ row, key, event, item, lifts, drag }, index) in shown"
    :key="key"
  >
    <CalendarEventRow
      v-if="event"
      class="day-rows__event"
      v-bind="drag"
      :draggable="lifts"
      checkable
      :time="row.time ?? event.timeOfDay ?? ''"
      :title="event.title"
      :past="row.past"
      :done="event.status !== 'pending'"
      :busy="host.eventBusy(event)"
      @toggle="host.tickEvent(event, event.status === 'pending')"
    />
    <PlannerItem
      v-else-if="item"
      :class="rowClass(row)"
      :data-focus-key="key"
      v-bind="drag"
      :item="item"
      :time="row.time"
      :past="row.past"
      :is-updating="host.busy(item)"
      :menu="host.menu(item, !!row.past)"
      :challenge="challenge(item)"
      :why-wide-only="!whyOnPhone(row, index)"
      :sortable="lifts"
      :checkable="checkable(item)"
      :measurable="measurable"
      :forecast="item.kind === 'forecast'"
      :level-hint="levelHint"
      :compact="compact"
      :show-date="compact"
      @toggle="host.toggle(item)"
      @edit="host.edit(item)"
    >
      <template v-if="$slots.default" #default>
        <slot :item="item" />
      </template>
    </PlannerItem>
  </template>
</template>

<style scoped>
/* An appointment that is over and still open: a little quieter, never a warning. */
.day-rows__appointment--past {
  opacity: 0.8;
}

/*
 * A run hanging in a chain: indented, with a 2px line in strong line ink
 * reaching up from under the cue's ring (the row's padding plus half a tap;
 * after a time column, that column too) across the list's gap. A shape
 * beside the words, never colour alone. On a phone a shallow indent keeps
 * the card wide enough for its meta line.
 */
.day-rows__chained {
  --chain-line: var(--space-3);
  position: relative;
  margin-left: calc(var(--chain-line) + var(--space-2));
}
@media (min-width: 40rem) {
  .day-rows__chained {
    --chain-line: calc(var(--space-1) + 0.3125rem + var(--tap) / 2);
  }
  .day-rows__chained--time {
    --chain-line: calc(var(--space-1) + 2.75rem + var(--tap) / 2);
  }
}
.day-rows__chained::before {
  position: absolute;
  top: calc(var(--space-2) * -1);
  bottom: 0;
  left: calc(var(--space-2) * -1 - 1px);
  width: 2px;
  border-radius: 1px;
  background: var(--color-line-strong);
  content: "";
}
</style>
