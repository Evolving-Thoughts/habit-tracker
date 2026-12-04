<script setup lang="ts">
import { computed, ref, watch } from "vue";
import { getHabits } from "../api/day-planner.api";
import { useDayClock } from "../composables/useDayClock";
import { provideHintScreen, useHintsStore } from "../composables/useHints";
import { nowInBerlin } from "../utils/today-agenda";
import { useLongStretch } from "../composables/useLongStretch";
import { useTimer } from "../composables/useTimer";
import type { HabitResponse } from "../types/habit";
import type { DayEntry } from "../utils/day-entry";
import {
  dayIsFull,
  EVENING_MINUTES,
  eveningWithOpenQuests,
  freshStartDay,
} from "../utils/hints";
import HintSpot from "./HintSpot.vue";

/**
 * Heute's one place for a hint (docs/hints.md), under the head: the day is
 * full, the stopwatch ran long, the evening with quests left, the first of
 * a month. Only for today's own list, never another day's.
 */
const props = defineProps<{ today: string; entries: DayEntry[] }>();
provideHintScreen();

/* Wakes once at the evening, so its hint comes without a reload. */
const now = useHintsStore()
  ? useDayClock((minutes) =>
      minutes < EVENING_MINUTES ? EVENING_MINUTES : null,
    )
  : ref(nowInBerlin());
const timer = useTimer();
const longStretch = useLongStretch(computed(() => timer?.timer.value ?? null));

/* The paused Dailies matter only on the first of a month. */
const habits = ref<HabitResponse[]>([]);
watch(
  () => props.today.endsWith("-01"),
  async (first) => {
    if (!first) return;
    try {
      habits.value = await getHabits();
    } catch {
      habits.value = [];
    }
  },
  { immediate: true },
);
</script>

<template>
  <div class="today-hints">
    <HintSpot id="micro-break" :when="longStretch" surface="page" />
    <HintSpot
      id="planning-buffer"
      :when="dayIsFull(entries, now)"
      surface="page"
    />
    <HintSpot
      id="kind-restart"
      :when="eveningWithOpenQuests(entries, now)"
      surface="page"
    />
    <HintSpot
      id="fresh-start"
      :when="freshStartDay(today, entries, habits)"
      surface="page"
    />
  </div>
</template>

<style scoped>
.today-hints :deep(.hint-note) {
  margin-bottom: var(--space-4);
}
</style>
