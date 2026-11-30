<script setup lang="ts">
import { computed, nextTick, ref, useId, watch } from "vue";
import AppIcon from "./AppIcon.vue";
import { addDays } from "../utils/date";
import {
  calendarDayName,
  calendarTitle,
  calendarWeeks,
  clampDate,
  monthOfDate,
  shiftDateByMonths,
  shiftMonth,
  weekEdges,
  weekdayHeads,
} from "../utils/field-format";

/**
 * A month to pick a day from (DESIGN.md › Datumsfeld): Monday first, German
 * names, a grid of days (WAI-ARIA date picker grid). Arrows move a day or a
 * week, Pos1 and Ende to the week's edges, Bild auf/ab a month (with Shift a
 * year); Enter or Leertaste picks. Days outside `min`/`max` are not offered.
 */
const props = defineProps<{
  /** The chosen day, "YYYY-MM-DD", or "". */
  modelValue: string;
  today: string;
  min?: string;
  max?: string;
}>();
/** `byTouch`: picked with a finger, so the field keeps the keyboard away. */
const emit = defineEmits<{ pick: [date: string, byTouch: boolean] }>();
const isTouch = (event: MouseEvent) =>
  "pointerType" in event && event.pointerType === "touch";

const titleId = useId();
const grid = ref<HTMLElement | null>(null);
const start = () =>
  clampDate(props.modelValue || props.today, props.min, props.max);
/** The day the keys move from; the grid shows its month. */
const active = ref(start());
watch(
  () => props.modelValue,
  () => (active.value = start()),
);
const month = computed(() => monthOfDate(active.value));
const weeks = computed(() => calendarWeeks(month.value));
const heads = weekdayHeads();

const canStepBack = computed(
  () => !props.min || shiftMonth(month.value, -1) >= monthOfDate(props.min),
);
const canStepOn = computed(
  () => !props.max || shiftMonth(month.value, 1) <= monthOfDate(props.max),
);
const offered = (date: string) =>
  (!props.min || date >= props.min) && (!props.max || date <= props.max);

async function go(date: string, focus: boolean): Promise<void> {
  active.value = clampDate(date, props.min, props.max);
  if (!focus) return;
  await nextTick();
  focusDay();
}

/** Moves the focus onto the active day (the field's arrow key does). */
function focusDay(): void {
  grid.value
    ?.querySelector<HTMLButtonElement>(`[data-date="${active.value}"]`)
    ?.focus();
}
defineExpose({ focusDay });

function onKey(event: KeyboardEvent): void {
  const day = active.value;
  const moves: Record<string, () => string> = {
    ArrowLeft: () => addDays(day, -1),
    ArrowRight: () => addDays(day, 1),
    ArrowUp: () => addDays(day, -7),
    ArrowDown: () => addDays(day, 7),
    Home: () => weekEdges(day).first,
    End: () => weekEdges(day).last,
    PageUp: () => shiftDateByMonths(day, event.shiftKey ? -12 : -1),
    PageDown: () => shiftDateByMonths(day, event.shiftKey ? 12 : 1),
  };
  const move = moves[event.key];
  if (!move) return;
  event.preventDefault();
  void go(move(), true);
}
</script>

<template>
  <div class="date-calendar">
    <div class="date-calendar__head">
      <button
        class="date-calendar__step"
        type="button"
        aria-label="Voriger Monat"
        :disabled="!canStepBack"
        @click="go(shiftDateByMonths(active, -1), false)"
      >
        <AppIcon name="chevron-left" />
      </button>
      <p :id="titleId" class="date-calendar__title" aria-live="polite">
        {{ calendarTitle(month) }}
      </p>
      <button
        class="date-calendar__step"
        type="button"
        aria-label="Nächster Monat"
        :disabled="!canStepOn"
        @click="go(shiftDateByMonths(active, 1), false)"
      >
        <AppIcon name="chevron" />
      </button>
    </div>
    <table
      ref="grid"
      class="date-calendar__grid"
      role="grid"
      :aria-labelledby="titleId"
      :data-month="month"
    >
      <thead>
        <tr>
          <th
            v-for="head in heads"
            :key="head.long"
            scope="col"
            :abbr="head.long"
          >
            {{ head.short }}
          </th>
        </tr>
      </thead>
      <tbody>
        <tr v-for="(week, row) in weeks" :key="`${month}-${row}`">
          <td
            v-for="(day, column) in week"
            :key="day ?? `${row}-${column}`"
            :aria-selected="day ? day === modelValue : undefined"
          >
            <button
              v-if="day"
              class="date-calendar__day"
              :class="{
                'date-calendar__day--today': day === today,
                'date-calendar__day--chosen': day === modelValue,
              }"
              type="button"
              :data-date="day"
              :tabindex="day === active ? 0 : -1"
              :aria-label="calendarDayName(day)"
              :aria-current="day === today ? 'date' : undefined"
              :disabled="!offered(day)"
              @click="emit('pick', day, isTouch($event))"
              @keydown="onKey"
              @focus="active = day"
            >
              {{ Number(day.slice(8)) }}
            </button>
          </td>
        </tr>
      </tbody>
    </table>
  </div>
</template>

<style scoped>
.date-calendar {
  display: grid;
  gap: var(--space-1);
}

.date-calendar__head {
  display: flex;
  gap: var(--space-2);
  align-items: center;
  justify-content: space-between;
}

.date-calendar__title {
  margin: 0;
  color: var(--color-ink);
  font-weight: 800;
  font-variant-numeric: tabular-nums;
}

.date-calendar .date-calendar__step {
  display: grid;
  width: var(--tap);
  height: var(--tap);
  place-items: center;
  padding: 0;
  border: 0;
  border-radius: var(--radius-pill);
  background: transparent;
  color: var(--color-ink-muted);
  cursor: pointer;
  transition:
    background-color 160ms var(--ease-out),
    color 160ms var(--ease-out);
}

.date-calendar__step :deep(svg) {
  width: 1.25rem;
  height: 1.25rem;
}

.date-calendar .date-calendar__step:disabled {
  background: transparent;
  color: var(--color-ink-soft);
  cursor: not-allowed;
}

.date-calendar__grid {
  border-collapse: separate;
  border-spacing: 0.125rem;
}

.date-calendar__grid th {
  height: 1.75rem;
  padding: 0;
  color: var(--color-ink-muted);
  font-size: 0.8125rem;
  font-weight: 700;
}

.date-calendar__grid td {
  padding: 0;
}

.date-calendar .date-calendar__day {
  display: grid;
  width: var(--tap);
  height: var(--tap);
  place-items: center;
  padding: 0;
  border: 0;
  border-radius: var(--radius-control);
  background: transparent;
  color: var(--color-ink);
  font-size: 1rem;
  font-weight: 600;
  font-variant-numeric: tabular-nums;
  cursor: pointer;
  transition:
    background-color 160ms var(--ease-out),
    color 160ms var(--ease-out);
}

@media (hover: hover) {
  .date-calendar .date-calendar__step:not(:disabled):hover,
  .date-calendar .date-calendar__day:not(:disabled):hover {
    background: var(--color-action-tint);
    color: var(--color-action-strong);
  }
}

/* Today: a ring in ink, as in the Kalender; the chosen day a solid tile. Both bold. */
.date-calendar .date-calendar__day--today {
  box-shadow: inset 0 0 0 2px var(--color-ink);
  font-weight: 800;
}

.date-calendar .date-calendar__day--chosen,
.date-calendar .date-calendar__day--chosen:hover {
  background: var(--color-ink);
  color: var(--color-surface);
  font-weight: 800;
}

.date-calendar .date-calendar__day--chosen.date-calendar__day--today {
  box-shadow:
    inset 0 0 0 2px var(--color-ink),
    inset 0 0 0 4px var(--color-surface);
}

.date-calendar .date-calendar__day:disabled {
  background: transparent;
  color: var(--color-ink-soft);
  cursor: not-allowed;
}

/* A chosen day outside min/max stays recognisable as the value. */
.date-calendar .date-calendar__day--chosen:disabled {
  background: var(--color-ink);
  color: var(--color-surface);
  font-weight: 800;
}
</style>
