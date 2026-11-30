<script setup lang="ts">
import { computed, nextTick, ref, useId } from "vue";
import AppIcon from "./AppIcon.vue";
import type { Difficulty, ProgressMode } from "../types/streak";
import {
  HELD_LOCK,
  difficultyChoices,
  modeChoices,
  offersNewHardcore,
  type ProgressStanding,
} from "../utils/progress-choice";
import { PROGRESS_MARKS } from "../utils/streak";

/**
 * „Fortschritt“ in a Daily's editor and creation form: Level, Serie or
 * Nichts davon, and for the series its difficulty, each with its icon in its
 * colour and its name (never the colour alone). An existing Daily
 * (`standing`) offers only what the rules allow and says why the rest
 * waits; Hardcore comes only with a new series, which starts at 0.
 */
const mode = defineModel<ProgressMode>("mode", { required: true });
const difficulty = defineModel<Difficulty>("difficulty", { required: true });
const newSeries = defineModel<boolean>("newSeries", { default: false });
const props = defineProps<{
  standing: ProgressStanding | null;
  today: string;
}>();

const id = useId();
const modes = computed(() => modeChoices(difficulty.value));
const difficulties = computed(() =>
  difficultyChoices(props.standing, props.today, newSeries.value),
);
const newHardcoreOffered = computed(
  () => offersNewHardcore(props.standing) && !newSeries.value,
);
/* Leaving the series while it waits for the decision lets it end. */
const endsHeld = computed(
  () => !!props.standing?.held && mode.value !== "streak",
);
const hardcoreNote = ref<HTMLElement | null>(null);

async function startHardcore(): Promise<void> {
  newSeries.value = true;
  difficulty.value = "hardcore";
  await nextTick();
  hardcoreNote.value?.focus();
}
function keepDifficulty(): void {
  newSeries.value = false;
  difficulty.value = props.standing?.difficulty ?? "adventure";
}
</script>

<template>
  <div class="progress-fields">
    <fieldset class="progress-fields__group">
      <legend>Fortschritt anzeigen</legend>
      <label
        v-for="choice in modes"
        :key="choice.mode"
        class="progress-choice"
        :data-mode="choice.mode"
      >
        <input
          v-model="mode"
          type="radio"
          :name="`${id}-mode`"
          :value="choice.mode"
          :aria-describedby="`${id}-mode-${choice.mode}`"
        />
        <span class="progress-choice__name">
          <span
            v-if="choice.mark"
            class="progress-choice__icon"
            :class="`progress-mark--${choice.mark}`"
            ><AppIcon :name="PROGRESS_MARKS[choice.mark].icon" /></span
          >{{ choice.name }}
        </span>
        <span :id="`${id}-mode-${choice.mode}`" class="progress-choice__text">{{
          choice.text
        }}</span>
      </label>
      <p v-if="endsHeld" class="progress-fields__hint" role="status">
        Damit endet die Serie, die auf deine Entscheidung wartet.
      </p>
    </fieldset>

    <fieldset v-if="mode === 'streak'" class="progress-fields__group">
      <legend>Schwierigkeit der Serie</legend>
      <label
        v-for="choice in difficulties"
        :key="choice.difficulty"
        class="progress-choice"
        :class="{ 'progress-choice--locked': choice.locked }"
        :data-difficulty="choice.difficulty"
      >
        <input
          v-model="difficulty"
          type="radio"
          :name="`${id}-difficulty`"
          :value="choice.difficulty"
          :disabled="!!choice.locked"
          :aria-describedby="`${id}-difficulty-${choice.difficulty}`"
        />
        <span class="progress-choice__name">
          <span
            class="progress-choice__icon"
            :class="`progress-mark--${choice.difficulty}`"
            ><AppIcon :name="PROGRESS_MARKS[choice.difficulty].icon" /></span
          >{{ choice.name }}
        </span>
        <span
          :id="`${id}-difficulty-${choice.difficulty}`"
          class="progress-choice__text"
          >{{ choice.text
          }}{{
            choice.locked && choice.locked !== HELD_LOCK
              ? ` ${choice.locked}`
              : ""
          }}</span
        >
      </label>
      <p
        v-if="standing?.held"
        class="progress-fields__hint"
        data-test="held-lock"
      >
        {{ HELD_LOCK }}
      </p>
      <button
        v-if="newHardcoreOffered"
        class="btn btn--quiet progress-fields__hardcore"
        type="button"
        data-test="new-hardcore"
        @click="startHardcore"
      >
        Neue Serie auf Hardcore beginnen …
      </button>
      <div
        v-if="newSeries"
        ref="hardcoreNote"
        class="progress-fields__note"
        tabindex="-1"
        data-test="hardcore-note"
      >
        <p>
          Beim Speichern beginnt eine neue Serie auf Hardcore. Sie fängt bei 0
          an; wer Hardcore trägt, hat seit dem ersten Tag keinen Lauf verpasst.
          Deine beste Serie bleibt.
        </p>
        <button class="btn btn--quiet" type="button" @click="keepDifficulty">
          Doch nicht
        </button>
      </div>
    </fieldset>
  </div>
</template>

<style scoped>
.progress-fields {
  display: grid;
  gap: var(--space-4);
}

.progress-fields .progress-fields__group {
  display: grid;
  gap: var(--space-2);
  min-width: 0;
  margin: 0;
  padding: 0;
  border: 0;
}

.progress-fields legend {
  margin-bottom: var(--space-2);
  padding: 0;
  color: var(--color-ink-muted);
  font-size: 0.875rem;
  font-weight: 700;
}

/* One choice: the native radio, the name with its icon, the rule below. */
.progress-choice {
  display: grid;
  grid-template-columns: auto minmax(0, 1fr);
  gap: 0.125rem var(--space-3);
  align-items: start;
  padding: var(--space-3);
  border: 1.5px solid var(--color-line);
  border-radius: var(--radius-control);
  cursor: pointer;
  transition: border-color 160ms var(--ease-out);
}

/* The chosen one is ink, not a second colour (The Ink-Choice Rule). */
.progress-choice:has(input:checked) {
  border-color: var(--color-ink);
}

.progress-choice:has(input:focus-visible) {
  outline: 3px solid var(--color-action-strong);
  outline-offset: 2px;
}

.progress-choice input {
  grid-row: span 2;
  width: 1.25rem;
  height: 1.25rem;
  margin: 0.125rem 0 0;
}

.progress-choice__name {
  display: inline-flex;
  gap: var(--space-2);
  align-items: center;
  color: var(--color-ink);
  font-weight: 800;
}

.progress-choice__icon svg.app-icon {
  width: 1.125rem;
  height: 1.125rem;
}

.progress-choice__text {
  color: var(--color-ink-muted);
  font-size: 0.875rem;
  font-weight: 400;
  text-wrap: pretty;
}

/* Waiting, not wrong: the rule and why it waits stay readable. */
.progress-choice--locked {
  border-style: dashed;
  cursor: not-allowed;
}

.progress-choice--locked .progress-choice__name {
  color: var(--color-ink-muted);
}

.progress-fields__hint {
  margin: 0;
  color: var(--color-ink-muted);
  font-size: 0.875rem;
}

.progress-fields .progress-fields__hardcore {
  justify-self: start;
}

/* Info: the calm panel in deep apricot, as the editor's rhythm notice. */
.progress-fields__note {
  display: grid;
  gap: var(--space-2);
  justify-items: start;
  padding: var(--space-3) var(--space-4);
  border-radius: var(--radius-control);
  background: var(--color-ground-deep);
  color: var(--color-ink);
}

.progress-fields__note:focus-visible {
  outline: 3px solid var(--color-action-strong);
  outline-offset: 2px;
}

.progress-fields__note p {
  margin: 0;
}
</style>
