<script setup lang="ts">
import { computed, ref, useId, watch } from "vue";
import { getHabits } from "../api/day-planner.api";
import type { HabitResponse } from "../types/habit";
import ComboBox, { type ComboOption } from "./ComboBox.vue";
import TimeField from "./TimeField.vue";
import {
  chooseWhen,
  cueChoices,
  cueHint,
  CUE_SUGGESTIONS,
  CUE_TEXT_MAX,
  type WhenChoice,
  type WhenDraft,
} from "../utils/routine-cue";

/**
 * "Wann? · optional" of a Daily, in "Neues Daily" and its editor alike
 * (docs/routine-cues.md): Uhrzeit · Nach Daily · Eigene Worte as pressed
 * buttons in the segment look, nothing pressed for none. Pressing another
 * empties the other values; pressing the pressed one again empties all.
 * Below it the chosen kind's input. `selfId` is the Daily being edited
 * (null while new): it and the Dailies behind it are not on offer.
 */
const props = defineProps<{ selfId: number | null; title: string }>();
const when = defineModel<WhenDraft>({ required: true });

const id = useId();
const SEGMENTS: { value: WhenChoice; label: string }[] = [
  { value: "time", label: "Uhrzeit" },
  { value: "habit", label: "Nach Daily" },
  { value: "text", label: "Eigene Worte" },
];

function update(patch: Partial<WhenDraft>): void {
  when.value = { ...when.value, ...patch };
}
function choose(choice: WhenChoice): void {
  when.value = chooseWhen(when.value, choice);
}

const time = computed({
  get: () => when.value.timeOfDay,
  set: (timeOfDay: string) => update({ timeOfDay }),
});
const text = computed({
  get: () => when.value.cueText,
  set: (cueText: string) => update({ cueText }),
});

/* The Dailies are read once "Nach Daily" is chosen. */
const habits = ref<HabitResponse[] | null>(null);
let loading = false;
watch(
  () => when.value.choice === "habit",
  async (needed) => {
    if (!needed || habits.value || loading) return;
    loading = true;
    try {
      habits.value = await getHabits();
    } catch {
      habits.value = [];
    } finally {
      loading = false;
    }
  },
  { immediate: true },
);
const choices = computed(() =>
  cueChoices(habits.value ?? [], props.selfId, when.value.cueHabitId),
);
const options = computed<ComboOption[]>(() =>
  choices.value.map((habit) => ({
    value: String(habit.id),
    label: habit.title,
  })),
);
const cue = computed({
  get: () =>
    when.value.cueHabitId === null ? "" : String(when.value.cueHabitId),
  set: (value: string) => update({ cueHabitId: value ? Number(value) : null }),
});
const hint = computed(() => {
  if (!habits.value) return null;
  if (!choices.value.length)
    return "Es gibt noch kein anderes Daily, hinter dem es stehen kann.";
  const chosen = choices.value.find(
    (habit) => habit.id === when.value.cueHabitId,
  );
  return chosen ? cueHint(props.title, chosen.title) : null;
});
</script>

<template>
  <div class="field when-field">
    <span :id="`${id}-label`">Wann? · optional</span>
    <div
      class="segmented when-field__choice"
      role="group"
      :aria-labelledby="`${id}-label`"
    >
      <button
        v-for="segment in SEGMENTS"
        :key="segment.value"
        type="button"
        :aria-pressed="when.choice === segment.value"
        :data-test="`when-${segment.value}`"
        @click="choose(segment.value)"
      >
        {{ segment.label }}
      </button>
    </div>

    <TimeField
      v-if="when.choice === 'time'"
      v-model="time"
      class="when-field__time"
      name="timeOfDay"
      aria-label="Uhrzeit"
    />
    <div v-else-if="when.choice === 'habit'" class="when-field__sub">
      <label :for="`${id}-cue`">Nach welchem Daily?</label>
      <ComboBox
        :id="`${id}-cue`"
        v-model="cue"
        :options="options"
        placeholder="Daily suchen"
        :described-by="hint ? `${id}-hint` : undefined"
      />
      <small v-if="hint" :id="`${id}-hint`" class="when-field__hint">{{
        hint
      }}</small>
    </div>
    <div v-else-if="when.choice === 'text'" class="when-field__sub">
      <label :for="`${id}-text`">Wonach?</label>
      <input
        :id="`${id}-text`"
        v-model="text"
        name="cueText"
        type="text"
        :maxlength="CUE_TEXT_MAX"
        placeholder="nach dem Frühstück"
      />
      <div class="chips" role="group" aria-label="Vorschläge">
        <button
          v-for="suggestion in CUE_SUGGESTIONS"
          :key="suggestion"
          class="chip"
          type="button"
          :aria-pressed="text === suggestion"
          @click="text = suggestion"
        >
          {{ suggestion }}
        </button>
      </div>
    </div>
  </div>
</template>

<style scoped>
.when-field__choice {
  display: flex;
  justify-self: stretch;
}
.when-field__choice > button {
  flex: 1 1 auto;
  padding: 0 var(--space-3);
}
.when-field__time {
  width: 9rem;
  margin-top: var(--space-2);
}
.when-field__sub {
  display: grid;
  gap: var(--space-1);
  margin-top: var(--space-2);
}
.when-field__hint {
  color: var(--color-ink-muted);
  font-size: 0.875rem;
  font-weight: 400;
}
.when-field .chips {
  margin-top: var(--space-1);
}
</style>
