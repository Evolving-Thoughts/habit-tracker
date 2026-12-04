<script setup lang="ts">
import { computed, onMounted, ref, useId, watch } from "vue";
import { request } from "../api/http";
import { dayMonth } from "../utils/date";
import DateField from "./DateField.vue";
import FormDisclosure from "./FormDisclosure.vue";

/**
 * "Ziel mit Daily": a quest counts the runs of a daily in a period. The
 * period means nothing without the daily, so it lives only in here.
 */
const periodStart = defineModel<string>("periodStart", { required: true });
const periodEnd = defineModel<string>("periodEnd", { required: true });
const habitId = defineModel<number | null>("habitId", { required: true });
const target = defineModel<string | number>("target", { required: true });
const props = defineProps<{
  /** The campaign's target date: the period's end while none is set. */
  suggestedEnd?: string | null;
}>();

const id = useId();
const habits = ref<{ id: number; title: string }[]>([]);

onMounted(async () => {
  try {
    habits.value = await request<{ id: number; title: string }[]>("/habits");
  } catch {
    // The rest of the editor stays usable without the habit list.
    habits.value = [];
  }
});

// A daily first chosen in a campaign with a target date counts up to that day.
watch(habitId, (next, previous) => {
  if (next !== null && previous === null && !periodEnd.value && props.suggestedEnd)
    periodEnd.value = props.suggestedEnd;
});

const hasPeriod = computed(() => !!periodStart.value || !!periodEnd.value);
// An old period without a daily stays visible, so it can be cleared.
const showsPeriod = computed(() => habitId.value !== null || hasPeriod.value);

/** "Joggen, 20-mal · 01.11.–30.11.": what is set, for the closed button. */
const summary = computed(() => {
  const parts: string[] = [];
  if (habitId.value !== null) {
    const title =
      habits.value.find((habit) => habit.id === habitId.value)?.title ??
      "Daily";
    parts.push(String(target.value).trim() ? `${title}, ${target.value}-mal` : title);
  }
  if (hasPeriod.value)
    parts.push(
      `${periodStart.value ? dayMonth(periodStart.value) : "…"}–${periodEnd.value ? dayMonth(periodEnd.value) : "…"}`,
    );
  return parts.join(" · ");
});
</script>

<template>
  <FormDisclosure
    label="Ziel mit Daily"
    detail="Daily und Zeitraum"
    :summary="summary"
    :start-open="habitId !== null || hasPeriod"
  >
    <label class="field">
      Zählt für ein Daily
      <select v-model="habitId" name="goalHabit">
        <option :value="null">Keines</option>
        <option v-for="habit in habits" :key="habit.id" :value="habit.id">
          {{ habit.title }}
        </option>
      </select>
    </label>
    <template v-if="showsPeriod">
      <div class="goal-fields__row">
        <div class="field">
          <label :for="`${id}-start`">Zeitraum von</label>
          <DateField :id="`${id}-start`" v-model="periodStart" name="periodStart" />
        </div>
        <div class="field">
          <label :for="`${id}-end`">Zeitraum bis</label>
          <DateField
            :id="`${id}-end`"
            v-model="periodEnd"
            name="periodEnd"
            :min="periodStart || undefined"
          />
        </div>
      </div>
      <div v-if="habitId !== null" class="field">
        <label for="todo-goal-target">Wie oft im Zeitraum?</label>
        <input
          id="todo-goal-target"
          v-model="target"
          name="goalTarget"
          type="number"
          min="1"
          step="1"
          aria-describedby="todo-goal-hint"
        />
        <small id="todo-goal-hint" class="goal-fields__hint"
          >Jede erledigte Ausführung des Dailys zählt mit.</small
        >
      </div>
    </template>
  </FormDisclosure>
</template>

<style scoped>
.goal-fields__row {
  display: grid;
  grid-template-columns: 1fr 1fr;
  gap: var(--space-4);
}
.goal-fields__hint {
  color: var(--color-ink-muted);
  font-size: 0.875rem;
  font-weight: 400;
}
@media (max-width: 32rem) {
  .goal-fields__row {
    grid-template-columns: 1fr;
  }
}
</style>
