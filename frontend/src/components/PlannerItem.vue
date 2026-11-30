<script setup lang="ts">
import { computed } from "vue";
import CardMeta from "./CardMeta.vue";
import { levelTodayHint } from "../utils/level";
import ItemRow from "./ItemRow.vue";
import { plannerFacts } from "../utils/card-facts";
import { dayMonth } from "../utils/date";
import type { DayEntry } from "../utils/day-entry";
import { entryRow, measureOf, type MenuEntry } from "../utils/row-actions";

/**
 * A row of Heute, and of its other days, on the shared row (ItemRow): a
 * day entry (`day-entry.ts`) with its ring, title with its meta
 * line, ▶ and the menu the view builds. Carried-over rows are compact and
 * show the view's chips instead of ▶ and the menu. In the order of the day
 * the whole card drags; its menu moves it a place up or down. The meta line
 * wraps on a phone too, as in the Kalender's lists: every part counts, and
 * the campaign chip moves on to the next line whole instead of shrinking.
 */
const props = withDefaults(
  defineProps<{
    item: DayEntry;
    isUpdating: boolean;
    /** Shows the ring; a forecast run on another day has none. */
    checkable?: boolean;
    /** Shows ▶; another day has none, the stopwatch is for today. */
    measurable?: boolean;
    /** Clock time shown in the leading column; null keeps the column empty. */
    time?: string | null;
    /** Shows the original day instead of a time, for items carried over. */
    showDate?: boolean;
    /** Replaces ▶ and the menu with the choices in the slot. */
    compact?: boolean;
    /** In the order of the day: the whole card drags. */
    sortable?: boolean;
    /** "Aktionen für …": everything beyond ring, title and ▶. */
    menu?: MenuEntry[];
    /**
     * The Warum below the meta line is left out on a phone, so a long day
     * stays short there; from 40rem every open row shows it.
     */
    whyWideOnly?: boolean;
    /**
     * An appointment that is over but still open: a quiet question takes the
     * place of the Warum; "Anderer Tag …" leads the view's menu then.
     */
    past?: boolean;
    /**
     * Today's run of the Monats-Challenge: "Monats-Challenge · Tag 2 · noch 4"
     * in words in the meta line, which then wraps on a phone too.
     */
    challenge?: string | null;
    /** A run the schedule only forecasts: planned, not there yet. */
    forecast?: boolean;
    /** Heute: an open run in the Level after a miss says it goes up again. */
    levelHint?: boolean;
  }>(),
  { checkable: true, measurable: true, forecast: false, levelHint: false },
);

const emit = defineEmits<{
  toggle: [item: DayEntry];
  edit: [item: DayEntry];
}>();

const state = computed(() =>
  props.item.status === "completed"
    ? "completed"
    : props.item.status === "skipped"
      ? "skipped"
      : "open",
);

/** The clock time in the leading column, where the row shows one. */
const shownTime = computed(() => (props.showDate ? null : props.time || null));

const facts = computed(() =>
  plannerFacts(props.item, {
    timeShown: !!shownTime.value,
    challengeLine: props.challenge,
  }),
);

/** After a miss: "Einmal verpasst ist kein Problem. Heute erledigt, …". */
const hint = computed(() =>
  props.levelHint && props.item.kind === "run" && state.value === "open"
    ? levelTodayHint(props.item.streak)
    : null,
);

const leading = computed(() => {
  if (!props.showDate) return props.time ?? "";
  return props.item.date ? dayMonth(props.item.date) : "";
});

const measure = computed(() => {
  const row = entryRow(props.item);
  return props.compact ||
    !props.measurable ||
    (row.type !== "quest" && row.type !== "run")
    ? null
    : measureOf(row);
});
</script>

<template>
  <ItemRow
    class="planner-item"
    :class="{ 'planner-item--overdue': item.isOverdue }"
    :title="item.title"
    :state="state"
    :checkable="checkable"
    :keep-ring-column="!checkable"
    :forecast="forecast"
    :busy="isUpdating"
    :draggable="sortable"
    :campaign-mark="facts.mark"
    :measure="measure"
    :menu="compact || state !== 'open' ? [] : (menu ?? [])"
    wrap-meta
    @toggle="emit('toggle', item)"
    @edit="emit('edit', item)"
  >
    <template v-if="leading" #leading>
      <span class="planner-item__time">{{ leading }}</span>
    </template>
    <template v-if="facts.line.length" #meta>
      <CardMeta :line="facts.line" />
    </template>
    <!-- Over but open: asked, never warned; the ring answers it, "…" moves it. -->
    <!-- A run in the Level after a miss says more than "Vorbei": its hint wins. -->
    <template v-if="past && state === 'open' && !hint" #below>
      <p class="planner-item__nudge">Vorbei – erledigt?</p>
    </template>
    <!-- What it is for, quietly and on one line; done rows need it no more. -->
    <template v-else-if="facts.why || hint" #below>
      <p v-if="hint" class="planner-item__level" data-test="level-hint">
        {{ hint }}
      </p>
      <p
        v-if="facts.why"
        class="card-why card-why--line"
        :class="{ 'card-why--wide': whyWideOnly }"
        :title="facts.why"
      >
        {{ facts.why }}
      </p>
    </template>
    <template v-if="compact && $slots.default" #default>
      <slot />
    </template>
  </ItemRow>
</template>

<style scoped>
/* The Level after a miss: a calm offer on deep apricot, never a warning. */
.planner-item__level {
  margin: var(--space-2) 0 0;
  padding: var(--space-2) var(--space-3);
  border-radius: var(--radius-control);
  background: var(--color-ground-deep);
  color: var(--color-ink);
  font-size: 0.875rem;
  font-weight: 600;
  line-height: 1.45;
}

/* The question of a past appointment: one quiet line in muted ink. */
.planner-item__nudge {
  margin: 0.1rem 0 0;
  color: var(--color-ink-muted);
  font-size: 0.9375rem;
  font-weight: 600;
  line-height: 1.4;
}

.planner-item__time {
  align-self: start;
  padding-top: 0.7rem;
  color: var(--color-ink-muted);
  font-size: 0.875rem;
  font-weight: 700;
  font-variant-numeric: tabular-nums;
}
</style>
