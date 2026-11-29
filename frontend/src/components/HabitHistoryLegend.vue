<script setup lang="ts">
import HistoryDayMark from "./HistoryDayMark.vue";
import { computed } from "vue";
import {
  DAY_MARKS,
  DAY_MARK_ORDER,
  type DayMarkState,
} from "../utils/day-marks";

/**
 * Dailies: what the marks of the 14-day history strip mean, once above the
 * first card. Drawn with the strip's own marks, so they match exactly.
 */

const props = defineProps<{ away?: boolean }>();
/* „Auszeit“ joins only while a strip shows one. */
const states = computed<DayMarkState[]>(() =>
  props.away ? [...DAY_MARK_ORDER, "away"] : DAY_MARK_ORDER,
);

/* Mid-sentence: "erledigt", "kein Eintrag"; a noun keeps its capital. */
const wordOf = (state: DayMarkState) => {
  const label = DAY_MARKS[state].label;
  return state === "away"
    ? label
    : label.charAt(0).toLowerCase() + label.slice(1);
};
</script>

<template>
  <p class="history-legend">
    <span class="history-legend__lead">Letzte 14 Tage:</span>
    <span
      v-for="state in states"
      :key="state"
      class="history-legend__entry"
      :data-state="state"
    >
      <HistoryDayMark :state="state" />{{
        wordOf(state)
      }}
    </span>
  </p>
</template>

<style scoped>
.history-legend {
  display: flex;
  flex-wrap: wrap;
  gap: var(--space-1) var(--space-3);
  align-items: center;
  margin: 0 0 var(--space-3);
  color: var(--color-ink-muted);
  font-size: 0.8125rem;
  font-weight: 700;
}
.history-legend__entry {
  display: inline-flex;
  gap: 0.375rem;
  align-items: center;
  white-space: nowrap;
}
</style>
