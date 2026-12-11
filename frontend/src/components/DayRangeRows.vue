<script setup lang="ts">
import { ref, useId } from "vue";
import type { Weekday } from "../types/habit";
import {
  cleared,
  DAY_END,
  goalOfText,
  goalText,
  minutesOfTime,
  SHORT_WEEKDAY,
  SLIDER_STEP,
  timeOfMinutes,
  WEEKDAY_NAME,
  withGoal,
  withSpan,
  type DayRow,
  type DaySpan,
} from "../utils/day-plan";
import AppIcon from "./AppIcon.vue";
import TimeField from "./TimeField.vue";

/**
 * Tageszeilen (DESIGN.md): a row per weekday with „Von“, a double slider
 * over the day, „Bis“, optionally the day's goal, and „×“ that frees the
 * day. Dragging snaps to 15 minutes and updates live (`update:rows`); a
 * settled change (handle let go, field left or Enter, ×) asks to be saved
 * (`commit`). The rows belong to the parent; this only draws and edits them.
 */
const props = defineProps<{
  rows: DayRow[];
  /** Names the rows for screen readers, e.g. „Arbeitszeit“. */
  label: string;
  withGoal?: boolean;
  disabled?: boolean;
}>();
const emit = defineEmits<{
  "update:rows": [rows: DayRow[]];
  commit: [rows: DayRow[]];
}>();

const id = useId();
/** Where a day starts while it has none: its handles wait at 09:00–17:00. */
const RESTING: DaySpan = { from: 9 * 60, to: 17 * 60 };

/* A typed time that cannot stand yet (the end before the start) waits here. */
type Edge = "from" | "to";
const drafts = ref<Partial<Record<Weekday, Partial<Record<Edge, string>>>>>({});
const orderError = ref<Weekday | null>(null);
const goalDrafts = ref<Partial<Record<Weekday, string>>>({});
const goalError = ref<{ day: Weekday; message: string } | null>(null);

function replaced(day: Weekday, row: DayRow): DayRow[] {
  return props.rows.map((item) => (item.weekday === day ? row : item));
}
function rowOf(day: Weekday): DayRow {
  return props.rows.find((item) => item.weekday === day)!;
}

function timeText(row: DayRow, edge: Edge): string {
  const draft = drafts.value[row.weekday]?.[edge];
  if (draft !== undefined) return draft;
  return row.span ? timeOfMinutes(row.span[edge]) : "";
}

function forgetDrafts(day: Weekday): void {
  const { [day]: _gone, ...rest } = drafts.value;
  drafts.value = rest;
  if (orderError.value === day) orderError.value = null;
}

/** A settled time: a whole span in order is taken and saved. */
function onTimeCommit(day: Weekday, edge: Edge, value: string): void {
  const row = rowOf(day);
  const typed = { ...drafts.value[day], [edge]: value };
  const fromText = typed.from ?? (row.span ? timeOfMinutes(row.span.from) : "");
  const toText = typed.to ?? (row.span ? timeOfMinutes(row.span.to) : "");
  if (fromText === "" && toText === "") {
    forgetDrafts(day);
    if (row.span) commitRows(replaced(day, cleared(row)));
    return;
  }
  // One field emptied on a day with times: the field shows what holds.
  if (value === "" && row.span) {
    forgetDrafts(day);
    return;
  }
  // A day gets its times from one typed edge; the other keeps eight hours away.
  const from =
    fromText !== ""
      ? minutesOfTime(fromText)
      : Math.max(0, minutesOfTime(toText) - 8 * 60);
  const to =
    toText !== ""
      ? minutesOfTime(toText)
      : Math.min(DAY_END, minutesOfTime(fromText) + 8 * 60);
  if (to <= from) {
    drafts.value = { ...drafts.value, [day]: typed };
    orderError.value = day;
    return;
  }
  forgetDrafts(day);
  commitRows(replaced(day, withSpan(row, { from, to })));
}

function commitRows(rows: DayRow[]): void {
  emit("update:rows", rows);
  emit("commit", rows);
}

/* The slider: two native ranges over one track. */
function sliderValue(row: DayRow, edge: Edge): number {
  const span = row.span ?? RESTING;
  return Math.round(span[edge] / SLIDER_STEP) * SLIDER_STEP;
}
function onSlide(day: Weekday, edge: Edge, event: Event): void {
  const input = event.target as HTMLInputElement;
  const row = rowOf(day);
  const span = { ...(row.span ?? RESTING) };
  const value = Number(input.value);
  if (edge === "from") span.from = Math.min(value, span.to - SLIDER_STEP);
  else span.to = Math.max(value, span.from + SLIDER_STEP);
  // The handle stops where the other one is.
  input.value = String(span[edge]);
  forgetDrafts(day);
  emit("update:rows", replaced(day, withSpan(row, span)));
}
function onSlideDone(): void {
  emit("commit", props.rows);
}
const valueText = (row: DayRow, edge: Edge) =>
  row.span ? `${timeOfMinutes(row.span[edge])} Uhr` : "frei";
const percent = (minutes: number) => `${(minutes / DAY_END) * 100}%`;

/* The goal: typed hours stay, an emptied field follows the span again. */
function goalValue(row: DayRow): string {
  return goalDrafts.value[row.weekday] ?? goalText(row.goal);
}
function onGoalInput(day: Weekday, value: string): void {
  goalDrafts.value = { ...goalDrafts.value, [day]: value };
}
function onGoalCommit(day: Weekday): void {
  const typed = goalDrafts.value[day];
  if (typed === undefined) return;
  let minutes: number | null;
  try {
    minutes = goalOfText(typed);
  } catch (cause) {
    goalError.value = { day, message: (cause as Error).message };
    return;
  }
  if (goalError.value?.day === day) goalError.value = null;
  const { [day]: _settled, ...rest } = goalDrafts.value;
  goalDrafts.value = rest;
  const row = rowOf(day);
  if (minutes === row.goal && (minutes !== null) === row.customGoal) return;
  commitRows(replaced(day, withGoal(row, minutes)));
}

function free(day: Weekday): void {
  forgetDrafts(day);
  const { [day]: _goal, ...rest } = goalDrafts.value;
  goalDrafts.value = rest;
  if (goalError.value?.day === day) goalError.value = null;
  commitRows(replaced(day, cleared(rowOf(day))));
}
</script>

<template>
  <div
    class="day-rows"
    :class="{ 'day-rows--goal': props.withGoal }"
    role="group"
    :aria-label="label"
  >
    <div class="day-rows__head" aria-hidden="true">
      <span class="day-rows__from">Von</span>
      <span class="day-rows__to">Bis</span>
      <span v-if="props.withGoal" class="day-rows__goal">Ziel</span>
    </div>
    <ul class="day-rows__list">
      <li
        v-for="row in rows"
        :key="row.weekday"
        class="day-rows__row"
        :class="{ 'day-rows__row--free': !row.span }"
        :data-test="`day-${row.weekday}`"
      >
        <span class="day-rows__day" aria-hidden="true">{{
          SHORT_WEEKDAY[row.weekday]
        }}</span>
        <TimeField
          class="day-rows__from"
          compact
          placeholder="–"
          :name="`${id}-${row.weekday}-from`"
          :aria-label="`${WEEKDAY_NAME[row.weekday]} von`"
          :disabled="disabled"
          :model-value="timeText(row, 'from')"
          @commit="onTimeCommit(row.weekday, 'from', $event)"
        />
        <div
          class="day-rows__slider"
          :style="{
            '--start': percent(row.span?.from ?? 0),
            '--end': percent(row.span?.to ?? 0),
          }"
        >
          <span class="day-rows__track" aria-hidden="true">
            <span v-if="row.span" class="day-rows__fill" />
          </span>
          <input
            v-for="edge in ['from', 'to'] as const"
            :key="edge"
            class="day-rows__range"
            :class="`day-rows__range--${edge}`"
            type="range"
            min="0"
            :max="DAY_END"
            :step="SLIDER_STEP"
            :disabled="disabled"
            :value="sliderValue(row, edge)"
            :aria-label="`${WEEKDAY_NAME[row.weekday]}, ${edge === 'from' ? 'Beginn' : 'Ende'}`"
            :aria-valuetext="valueText(row, edge)"
            @input="onSlide(row.weekday, edge, $event)"
            @change="onSlideDone"
          />
        </div>
        <TimeField
          class="day-rows__to"
          compact
          placeholder="–"
          :name="`${id}-${row.weekday}-to`"
          :aria-label="`${WEEKDAY_NAME[row.weekday]} bis`"
          :aria-invalid="orderError === row.weekday"
          :aria-describedby="
            orderError === row.weekday ? `${id}-${row.weekday}-error` : undefined
          "
          :disabled="disabled"
          :model-value="timeText(row, 'to')"
          @commit="onTimeCommit(row.weekday, 'to', $event)"
        />
        <span v-if="props.withGoal" class="day-rows__goal">
          <input
            class="input day-rows__goal-input"
            :class="{ 'day-rows__goal-input--own': row.customGoal }"
            type="text"
            inputmode="decimal"
            autocomplete="off"
            :name="`${id}-${row.weekday}-goal`"
            :aria-label="`${WEEKDAY_NAME[row.weekday]}, Ziel in Stunden`"
            :aria-description="
              row.goal === null
                ? undefined
                : row.customGoal
                  ? 'Selbst eingetragen'
                  : 'Folgt der Arbeitszeit'
            "
            :aria-invalid="goalError?.day === row.weekday"
            :aria-describedby="
              goalError?.day === row.weekday
                ? `${id}-${row.weekday}-goal-error`
                : undefined
            "
            :disabled="disabled"
            :value="goalValue(row)"
            @input="
              onGoalInput(row.weekday, ($event.target as HTMLInputElement).value)
            "
            @change="onGoalCommit(row.weekday)"
            @keydown.enter.prevent="onGoalCommit(row.weekday)"
          />
        </span>
        <span class="day-rows__free">
          <button
            v-if="row.span"
            class="btn btn--icon day-rows__clear"
            type="button"
            :aria-label="`${WEEKDAY_NAME[row.weekday]} frei machen`"
            :title="`${WEEKDAY_NAME[row.weekday]} frei machen`"
            :disabled="disabled"
            @click="free(row.weekday)"
          >
            <AppIcon name="close" />
          </button>
        </span>
        <p
          v-if="orderError === row.weekday"
          :id="`${id}-${row.weekday}-error`"
          class="form-error day-rows__error"
          role="alert"
        >
          Das Ende liegt vor dem Beginn.
        </p>
        <p
          v-if="goalError?.day === row.weekday"
          :id="`${id}-${row.weekday}-goal-error`"
          class="form-error day-rows__error"
          role="alert"
        >
          {{ goalError.message }}
        </p>
      </li>
    </ul>
    <div class="day-rows__scale" aria-hidden="true">
      <span class="day-rows__ticks">
        <span
          v-for="(hour, index) in ['00', '06', '12', '18', '24']"
          :key="hour"
          :style="{ '--at': index / 4 }"
          >{{ hour }}</span
        >
      </span>
    </div>
  </div>
</template>

<style scoped>
/*
 * One grid for every row, so fields, sliders and the scale line up:
 * day · Von · slider · Bis · (Ziel) · ×. Narrow, the slider takes its own
 * line under the fields.
 */
.day-rows {
  --cols: 2rem 6rem minmax(7rem, 1fr) 6rem var(--tap);
  --thumb: 1.5rem;
  container-type: inline-size;
}

.day-rows--goal {
  --cols: 2rem 6rem minmax(7rem, 1fr) 6rem 4.5rem var(--tap);
}

.day-rows__head,
.day-rows__row,
.day-rows__scale {
  display: grid;
  grid-template-columns: var(--cols);
  gap: var(--space-1) var(--space-2);
  align-items: center;
}

.day-rows__head {
  color: var(--color-ink-muted);
  font-size: 0.875rem;
  font-weight: 700;
}

.day-rows__head .day-rows__from {
  grid-column: 2;
}

.day-rows__head .day-rows__to {
  grid-column: 4;
}

.day-rows__head .day-rows__goal {
  grid-column: 5;
}

.day-rows__list {
  display: grid;
  margin: 0;
  padding: 0;
  list-style: none;
}

.day-rows__row {
  min-height: calc(var(--tap) + var(--space-2));
  padding-block: var(--space-1);
}

.day-rows__day {
  font-weight: 800;
}

.day-rows__row--free .day-rows__day {
  color: var(--color-ink-muted);
}

.day-rows__goal-input {
  min-width: 0;
  padding-inline: var(--space-2);
  color: var(--color-ink-muted);
  font-variant-numeric: tabular-nums;
  text-align: right;
}

.day-rows__goal-input--own {
  color: var(--color-ink);
  font-weight: 700;
}

.day-rows__free {
  display: flex;
  justify-content: center;
}

.day-rows__clear {
  border-radius: 50%;
}

.day-rows__error {
  grid-column: 2 / -1;
  margin: 0;
}

/* The double slider: a deep apricot track, the span in ink, white handles. */
.day-rows__slider {
  position: relative;
  height: var(--tap);
}

.day-rows__track {
  position: absolute;
  inset-inline: calc(var(--thumb) / 2);
  top: 50%;
  height: 0.375rem;
  border-radius: var(--radius-pill);
  background: var(--color-ground-deep);
  transform: translateY(-50%);
}

.day-rows__fill {
  position: absolute;
  inset-block: 0;
  inset-inline-start: var(--start);
  width: calc(var(--end) - var(--start));
  border-radius: var(--radius-pill);
  background: var(--color-ink);
}

.day-rows__range {
  position: absolute;
  inset: 0;
  width: 100%;
  height: 100%;
  margin: 0;
  background: transparent;
  appearance: none;
  pointer-events: none;
}

.day-rows__range--to {
  z-index: 1;
}

.day-rows__range:focus-visible {
  outline: none;
}

.day-rows__range::-webkit-slider-runnable-track {
  height: 100%;
  background: transparent;
}

.day-rows__range::-moz-range-track {
  background: transparent;
}

.day-rows__range::-webkit-slider-thumb {
  width: var(--thumb);
  height: var(--thumb);
  margin-top: calc((var(--tap) - var(--thumb)) / 2);
  border: 2.5px solid var(--color-action);
  border-radius: 50%;
  background: var(--color-surface);
  box-shadow: 0 1px 2px var(--color-scrim-light);
  appearance: none;
  cursor: grab;
  pointer-events: auto;
}

.day-rows__range::-moz-range-thumb {
  width: var(--thumb);
  height: var(--thumb);
  box-sizing: border-box;
  border: 2.5px solid var(--color-action);
  border-radius: 50%;
  background: var(--color-surface);
  box-shadow: 0 1px 2px var(--color-scrim-light);
  cursor: grab;
  pointer-events: auto;
}

.day-rows__range:focus-visible::-webkit-slider-thumb {
  outline: 3px solid var(--color-action-strong);
  outline-offset: 2px;
}

.day-rows__range:focus-visible::-moz-range-thumb {
  outline: 3px solid var(--color-action-strong);
  outline-offset: 2px;
}

/* A free day's handles wait, quieter, where a day would start. */
.day-rows__row--free .day-rows__range::-webkit-slider-thumb {
  border-color: var(--color-line-strong);
}

.day-rows__row--free .day-rows__range::-moz-range-thumb {
  border-color: var(--color-line-strong);
}

.day-rows__range:disabled::-webkit-slider-thumb {
  cursor: default;
}

.day-rows__scale {
  color: var(--color-ink-muted);
  font-size: 0.8125rem;
  font-variant-numeric: tabular-nums;
}

.day-rows__ticks {
  position: relative;
  grid-column: 3;
  height: 1.25rem;
}

.day-rows__ticks > span {
  position: absolute;
  inset-inline-start: calc(
    var(--thumb) / 2 + (100% - var(--thumb)) * var(--at)
  );
  translate: -50% 0;
}

/*
 * Narrow (a phone, a card in a narrow column): the fields share the first
 * line, the slider and the scale run under them across the row.
 */
@container (width < 36rem) {
  /* The container cannot restyle itself, so its rows take the new columns. */
  .day-rows__head,
  .day-rows__row,
  .day-rows__scale {
    --cols: 2rem minmax(0, 1fr) minmax(0, 1fr) var(--tap);
  }

  .day-rows--goal :is(.day-rows__head, .day-rows__row, .day-rows__scale) {
    --cols: 2rem minmax(0, 1fr) minmax(0, 1fr) 4rem var(--tap);
  }

  .day-rows__head .day-rows__to {
    grid-column: 3;
  }

  .day-rows__head .day-rows__goal {
    grid-column: 4;
  }

  .day-rows__row {
    border-bottom: 1px solid var(--color-line);
    padding-block: var(--space-2) 0;
  }

  .day-rows__row:last-child {
    border-bottom: 0;
  }

  .day-rows__slider {
    grid-row: 2;
    grid-column: 2 / -1;
  }

  .day-rows__ticks {
    grid-column: 2 / -1;
  }

  .day-rows__error {
    grid-row: 3;
  }
}
</style>
