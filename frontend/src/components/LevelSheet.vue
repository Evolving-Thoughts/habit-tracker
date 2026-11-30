<script setup lang="ts">
import { computed } from "vue";
import AppIcon from "./AppIcon.vue";
import ModalDialog from "./ModalDialog.vue";
import type { StreakProgress } from "../types/streak";
import {
  LEVEL_RULE,
  levelDrop,
  levelDropLabel,
  levelDropText,
  levelRows,
} from "../utils/level";
import { shortDate } from "../utils/history";

/**
 * Where a Daily's Level comes from (DESIGN.md › Level-Verlauf): the number,
 * its fall in the current row of misses, every counted unit of the last two
 * weeks as a point on one line (done filled, missed open and dashed), the
 * last steps as a list and the rule in one line.
 */

const props = defineProps<{
  title: string;
  streak: StreakProgress;
  today: string;
}>();
defineEmits<{ close: [] }>();

const steps = computed(() => props.streak.levelSteps ?? []);
const drop = computed(() => levelDrop(props.streak));
const rows = computed(() => levelRows(steps.value));

const WIDTH = 320;
const TOP = 10;
const BASE = 92;

/** The line over the steps, scaled to their own range (at least 20 points). */
const chart = computed(() => {
  const values = steps.value.flatMap((step) => [step.before, step.after]);
  if (values.length === 0) return null;
  let low = Math.max(0, Math.min(...values) - 6);
  let high = Math.min(100, Math.max(...values) + 6);
  if (high - low < 20) {
    high = Math.min(100, low + 20);
    low = Math.max(0, high - 20);
  }
  const step =
    steps.value.length > 1 ? (WIDTH - 24) / (steps.value.length - 1) : 0;
  const points = steps.value.map((entry, index) => ({
    x: 12 + index * step,
    y: TOP + ((high - entry.after) / (high - low)) * (BASE - 8 - TOP),
    outcome: entry.outcome,
    key: entry.at,
  }));
  return {
    points,
    line: points
      .map((point) => `${point.x.toFixed(1)},${point.y.toFixed(1)}`)
      .join(" "),
    first: shortDate(steps.value[0]!.at),
  };
});

const missed = computed(
  () => steps.value.filter((step) => step.outcome === "missed").length,
);
const chartLabel = computed(
  () =>
    `Level über die letzten ${steps.value.length} Termine: ${
      steps.value.length - missed.value
    } erledigt, ${missed.value} verpasst, zuletzt ${props.streak.level}.`,
);
</script>

<template>
  <ModalDialog :title="`Level von „${title}“`" @close="$emit('close')">
    <div class="level-sheet">
      <p class="level-sheet__now">
        <span class="level-sheet__number">{{ streak.level }}</span>
        <span v-if="drop" class="level-sheet__drop">
          <AppIcon name="arrow-down" /><span class="visually-hidden">{{
            levelDropLabel(drop, today)
          }}</span
          ><span aria-hidden="true">{{ levelDropText(drop, today) }}</span>
        </span>
      </p>

      <template v-if="chart">
        <svg
          class="level-sheet__chart"
          :viewBox="`0 0 ${WIDTH} 112`"
          role="img"
          :aria-label="chartLabel"
        >
          <line
            class="level-sheet__base"
            x1="0"
            :x2="WIDTH"
            :y1="BASE"
            :y2="BASE"
          />
          <polyline class="level-sheet__line" :points="chart.line" />
          <template v-for="point in chart.points" :key="point.key">
            <circle
              v-if="point.outcome === 'done'"
              class="level-sheet__done"
              :cx="point.x"
              :cy="point.y"
              r="4"
            />
            <circle
              v-else
              :class="
                point.outcome === 'missed'
                  ? 'level-sheet__missed'
                  : 'level-sheet__partial'
              "
              :cx="point.x"
              :cy="point.y"
              r="5"
            />
          </template>
          <text class="level-sheet__axis" x="0" y="108">{{ chart.first }}</text>
          <text class="level-sheet__axis" :x="WIDTH" y="108" text-anchor="end">
            zuletzt
          </text>
        </svg>
        <p class="level-sheet__legend" aria-hidden="true">
          <span>
            <svg viewBox="0 0 12 12">
              <circle class="level-sheet__done" cx="6" cy="6" r="4" />
            </svg>
            erledigt
          </span>
          <span>
            <svg viewBox="0 0 14 14">
              <circle class="level-sheet__missed" cx="7" cy="7" r="5" />
            </svg>
            verpasst
          </span>
        </p>

        <ol class="level-sheet__rows">
          <li v-for="row in rows" :key="row.day">
            <span class="level-sheet__day">{{ shortDate(row.day) }}</span>
            <span>{{ row.text }}</span>
            <span
              class="level-sheet__change"
              :aria-label="`von ${row.from} auf ${row.to}`"
              >{{ row.from }} → {{ row.to }}</span
            >
          </li>
        </ol>
      </template>
      <p v-else class="level-sheet__empty">
        Noch nichts gezählt. Sobald du es zum ersten Mal erledigst, geht es los.
      </p>

      <p class="level-sheet__rule">
        <strong>{{ LEVEL_RULE.lead }}</strong> {{ LEVEL_RULE.rest }}
      </p>
    </div>
  </ModalDialog>
</template>

<style scoped>
.level-sheet {
  display: grid;
  gap: var(--space-4);
}

.level-sheet__now {
  display: flex;
  flex-wrap: wrap;
  align-items: baseline;
  gap: var(--space-3);
  margin: 0;
}

.level-sheet__number {
  font-size: 2.75rem;
  font-weight: 800;
  line-height: 1;
  letter-spacing: -0.02em;
  font-variant-numeric: tabular-nums;
}

.level-sheet__drop {
  display: inline-flex;
  gap: 0.125rem;
  align-items: center;
  color: var(--color-ink-muted);
  font-weight: 700;
}

.level-sheet__drop svg.app-icon {
  width: 1rem;
  height: 1rem;
}

.level-sheet__chart {
  display: block;
  width: 100%;
  height: auto;
  overflow: visible;
}

.level-sheet__base {
  stroke: var(--color-line);
  stroke-width: 1;
}

.level-sheet__line {
  fill: none;
  stroke: var(--color-ink);
  stroke-width: 2.5;
  stroke-linejoin: round;
  stroke-linecap: round;
}

.level-sheet__done {
  fill: var(--color-ink);
}

.level-sheet__missed,
.level-sheet__partial {
  fill: var(--color-surface);
  stroke: var(--color-ink);
  stroke-width: 2;
}

.level-sheet__missed {
  stroke-dasharray: 3 2;
}

.level-sheet__axis {
  fill: var(--color-ink-muted);
  font-size: 0.6875rem;
  font-weight: 700;
}

.level-sheet__legend {
  display: flex;
  gap: var(--space-4);
  margin: calc(-1 * var(--space-2)) 0 0;
  color: var(--color-ink-muted);
  font-size: 0.8125rem;
  font-weight: 700;
}

.level-sheet__legend span {
  display: inline-flex;
  align-items: center;
  gap: var(--space-2);
}

.level-sheet__legend svg {
  width: 0.875rem;
  height: 0.875rem;
}

.level-sheet__rows {
  display: grid;
  margin: 0;
  padding: 0;
  list-style: none;
}

.level-sheet__rows li {
  display: grid;
  grid-template-columns: 4.5rem 1fr auto;
  gap: var(--space-3);
  align-items: baseline;
  padding-block: var(--space-2);
  font-weight: 700;
}

.level-sheet__rows li + li {
  border-top: 1px solid var(--color-line);
}

.level-sheet__day {
  color: var(--color-ink-muted);
  font-size: 0.875rem;
}

.level-sheet__change {
  font-weight: 800;
  font-variant-numeric: tabular-nums;
}

.level-sheet__empty {
  margin: 0;
  color: var(--color-ink-muted);
}

.level-sheet__rule {
  margin: 0;
  padding: var(--space-3);
  border-radius: var(--radius-control);
  background: var(--color-ground);
  font-weight: 600;
}

.level-sheet__rule strong {
  font-weight: 800;
}
</style>
