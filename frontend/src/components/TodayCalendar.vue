<script setup lang="ts">
import DayCalendar from "./DayCalendar.vue";
import { getHistory } from "../api/history.api";
import { useParentSession } from "../composables/useViewSession";
import type { TimeboxPreview } from "../composables/useTimeboxDrop";
import type { HistoryResponse, HistoryWorkLog } from "../types/history";

/**
 * Heute's day calendar: today as the Kalender reads it (`GET /history`,
 * day), so appointments, Google events, completions and the Logbuch stand
 * on one hour axis, beside the list on wide screens and as the "Logbuch"
 * pane below. The day is a resource of Heute's session: it reloads after
 * Heute's writes and the calendar's own, and after a change elsewhere once
 * no dialog holds the view.
 */
const props = defineProps<{
  date: string;
  /** Stretches whose delete waits behind Heute's undo toast. */
  hiddenLogs?: ReadonlySet<number>;
  /** In the page's flow at its natural height (the pane on a phone). */
  flow?: boolean;
  /** A quest dragged over the calendar from the list: where it would land. */
  dropPreview?: TimeboxPreview | null;
  /** "Loslassen legt „…“ auf 10:30. Escape bricht ab." while one is over it. */
  dropHint?: string | null;
}>();
const emit = defineEmits<{ removeLog: [log: HistoryWorkLog] }>();

const { data, errorMessage, reload } = useParentSession().resource<HistoryResponse | null>(
  (signal) => getHistory(props.date, "day", "all", signal),
  {
    initial: null,
    fallbackError: "Der Kalender des Tages konnte nicht geladen werden.",
    params: [() => props.date],
  },
);
</script>

<template>
  <div class="today-calendar" :class="{ 'today-calendar--flow': flow }">
    <p v-if="dropHint" class="today-calendar__hint">{{ dropHint }}</p>
    <DayCalendar
      v-if="data?.days[0]"
      class="today-calendar__day"
      :day="data.days[0]"
      :today="data.today"
      :hidden-logs="hiddenLogs"
      :flow="flow"
      :drop-preview="dropPreview"
      @remove-log="emit('removeLog', $event)"
    />
    <div v-else-if="errorMessage" class="alert">
      <p role="alert">{{ errorMessage }}</p>
      <button type="button" class="btn btn--ground" @click="reload()">
        Erneut versuchen
      </button>
    </div>
    <div
      v-else
      class="today-calendar__loading"
      role="status"
      aria-label="Kalender des Tages wird geladen"
    />
  </div>
</template>

<style scoped>
.today-calendar {
  position: relative;
  display: flex;
  flex-direction: column;
  min-height: 0;
}

.today-calendar__day {
  flex: 1 1 auto;
}

/*
 * While a quest is over the calendar: where it lands and how to back out,
 * above the calendar's head, so the column does not shift under the drag.
 */
.today-calendar__hint {
  position: absolute;
  z-index: 4;
  inset-inline: 0;
  top: 0;
  margin: 0;
  padding: var(--space-2) var(--space-3);
  border-radius: var(--radius-pill);
  background: var(--color-ink);
  color: var(--color-surface);
  font-size: 0.875rem;
  font-weight: 700;
  font-variant-numeric: tabular-nums;
  text-align: center;
  box-shadow: var(--shadow-toast);
}

.today-calendar__loading {
  flex: 1 1 auto;
  border-radius: var(--radius-card);
  background: var(--color-surface-flat);
}

/* Without a height to fill, the placeholder holds a screen's worth. */
.today-calendar--flow .today-calendar__loading {
  min-height: 24rem;
}
</style>
