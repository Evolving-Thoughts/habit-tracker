<script setup lang="ts">
import { computed, ref, useId } from "vue";
import { createMonthChallenge } from "../api/month-challenges.api";
import CreateHabitForm from "./CreateHabitForm.vue";
import HintSpot from "./HintSpot.vue";
import ModalDialog from "./ModalDialog.vue";
import TimeField from "./TimeField.vue";
import type { CreateHabitInput, HabitResponse } from "../types/habit";
import { shortDate } from "../utils/history";
import { isTimeValue } from "../utils/field-format";
import {
  daysLeftInMonth,
  monthKeyOf,
  monthName,
} from "../utils/month-challenge";

/**
 * "Monats-Challenge starten": the month (this one, or the next to prepare
 * it), the daily reminder (19:00 unless changed) and the Daily, an existing
 * one or a new one from the same form as "Neues Daily". Nothing is saved
 * before the last button; a new Daily and its challenge are created in one
 * request, so a refused challenge leaves no Daily behind.
 */
const props = defineProps<{
  /** The active Dailies to choose from. */
  habits: HabitResponse[];
  /** The months still free, "YYYY-MM", the current one first. */
  months: string[];
  initialMonth: string;
  today: string;
  returnFocus: () => HTMLElement | null;
}>();
const emit = defineEmits<{ close: []; created: [title: string] }>();

const id = useId();
const month = ref(props.initialMonth);
const mode = ref<"existing" | "new">(props.habits.length ? "existing" : "new");
const habitId = ref<number | null>(props.habits[0]?.id ?? null);
const reminderOn = ref(true);
const reminderTime = ref("19:00");
const busy = ref(false);
const formBusy = ref(false);
const errorMessage = ref<string | null>(null);

const running = computed(() => month.value === monthKeyOf(props.today));
/* Started in the running month, only the days from today count. */
const startNote = computed(() => {
  if (!running.value) return `Gezählt wird der ganze ${monthName(month.value)}.`;
  const left = daysLeftInMonth(props.today);
  return `Gezählt wird ab heute, ${shortDate(props.today)}: ${left === 1 ? "1 Tag" : `${left} Tage`}.`;
});
/* A new Daily for next month starts on its first, as the challenge does. */
const startDefault = computed(() =>
  running.value ? undefined : `${month.value}-01`,
);

function reminder(): string | null {
  if (!reminderOn.value) return null;
  if (!isTimeValue(reminderTime.value))
    throw new Error("Bitte gib eine Uhrzeit für die Erinnerung ein.");
  return reminderTime.value;
}

async function submitExisting(): Promise<void> {
  if (busy.value) return;
  const habit = props.habits.find((item) => item.id === habitId.value);
  if (!habit) {
    errorMessage.value = "Bitte wähle ein Daily.";
    return;
  }
  busy.value = true;
  errorMessage.value = null;
  try {
    await createMonthChallenge({
      habitId: habit.id,
      month: month.value,
      reminderTime: reminder(),
    });
    emit("created", habit.title);
  } catch (error) {
    errorMessage.value =
      error instanceof Error
        ? error.message
        : "Die Monats-Challenge konnte nicht starten.";
  } finally {
    busy.value = false;
  }
}

/** The form's input: the Daily and its challenge in one request. */
async function startOnNew(newHabit: CreateHabitInput): Promise<void> {
  await createMonthChallenge({
    newHabit,
    month: month.value,
    reminderTime: reminder(),
  });
  emit("created", newHabit.title);
}

function close(): void {
  if (!busy.value && !formBusy.value) emit("close");
}
</script>

<template>
  <ModalDialog
    title="Monats-Challenge starten"
    :busy="busy || formBusy"
    :return-focus="returnFocus"
    focus-selector="[name='challengeHabit'], input[name='title']"
    @close="close"
  >
    <div class="challenge-dialog">
      <p class="challenge-dialog__lead">
        Ein Daily, einen Monat lang in seinem eigenen Rhythmus. Geschafft ist
        sie, wenn jeder fällige Lauf erledigt ist; Überspringen zählt als
        verpasst.
      </p>
      <HintSpot id="habit-two-months" when />

      <fieldset class="challenge-dialog__group" :disabled="busy || formBusy">
        <legend>Monat</legend>
        <div class="segmented" role="radiogroup" aria-label="Monat">
          <label v-for="key in months" :key="key">
            <input
              v-model="month"
              type="radio"
              :name="`${id}-month`"
              :value="key"
              data-test="challenge-month"
            />
            {{ monthName(key) }}
          </label>
        </div>
        <p class="challenge-dialog__hint">{{ startNote }}</p>
      </fieldset>

      <fieldset class="challenge-dialog__group" :disabled="busy || formBusy">
        <legend>Erinnerung</legend>
        <div class="challenge-dialog__reminder">
          <span :id="`${id}-reminder`" class="challenge-dialog__label">
            Täglich erinnern
          </span>
          <button
            class="switch"
            type="button"
            role="switch"
            :aria-labelledby="`${id}-reminder`"
            :aria-describedby="`${id}-reminder-hint`"
            :aria-checked="reminderOn"
            @click="reminderOn = !reminderOn"
          >
            <span class="switch__track" aria-hidden="true">
              <span class="switch__thumb" />
            </span>
          </button>
        </div>
        <div v-if="reminderOn" class="field challenge-dialog__time">
          <label :for="`${id}-time`">Um</label>
          <TimeField
            :id="`${id}-time`"
            v-model="reminderTime"
            name="challengeReminder"
            required
            :disabled="busy || formBusy"
          />
        </div>
        <p :id="`${id}-reminder-hint`" class="challenge-dialog__hint">
          Nur wenn der Lauf des Tages dann noch offen ist, höchstens einmal am
          Tag, auf Geräten mit Benachrichtigungen.
        </p>
      </fieldset>

      <fieldset class="challenge-dialog__group" :disabled="busy || formBusy">
        <legend>Daily</legend>
        <div class="segmented" role="radiogroup" aria-label="Daily">
          <label v-if="habits.length">
            <input
              v-model="mode"
              type="radio"
              :name="`${id}-mode`"
              value="existing"
            />
            Vorhandenes Daily
          </label>
          <label>
            <input v-model="mode" type="radio" :name="`${id}-mode`" value="new" />
            Neues Daily
          </label>
        </div>
      </fieldset>

      <form
        v-if="mode === 'existing'"
        class="challenge-dialog__form"
        novalidate
        @submit.prevent="submitExisting"
      >
        <label class="field">
          Welches Daily?
          <select v-model="habitId" name="challengeHabit" :disabled="busy">
            <option v-for="habit in habits" :key="habit.id" :value="habit.id">
              {{ habit.title }}
            </option>
          </select>
        </label>
        <div class="challenge-dialog__footer sticky-actions">
          <p v-if="errorMessage" class="form-error" role="alert">
            {{ errorMessage }}
          </p>
          <div class="challenge-dialog__actions">
            <button
              class="btn btn--primary"
              type="submit"
              :disabled="busy"
              :aria-busy="busy || undefined"
            >
              {{ busy ? "Startet …" : "Challenge starten" }}
            </button>
            <button class="btn" type="button" :disabled="busy" @click="close">
              Abbrechen
            </button>
          </div>
        </div>
      </form>
      <CreateHabitForm
        v-else
        submit-label="Daily anlegen und Challenge starten"
        :submit="startOnNew"
        :start-default="startDefault"
        @busy="formBusy = $event"
        @cancel="close"
      />
    </div>
  </ModalDialog>
</template>

<style scoped>
.challenge-dialog {
  display: grid;
  gap: var(--space-4);
}

.challenge-dialog p {
  margin: 0;
}

.challenge-dialog__lead,
.challenge-dialog__hint {
  max-width: 60ch;
  color: var(--color-ink-muted);
  text-wrap: pretty;
}

.challenge-dialog__hint {
  font-size: 0.875rem;
}

.challenge-dialog__group {
  display: grid;
  gap: var(--space-2);
  min-width: 0;
  margin: 0;
  padding: 0;
  border: 0;
}

.challenge-dialog__group > legend {
  margin-bottom: var(--space-2);
  padding: 0;
  color: var(--color-ink-muted);
  font-size: 0.875rem;
  font-weight: 700;
}

.challenge-dialog__group > .segmented {
  justify-self: start;
  flex-wrap: wrap;
}

.challenge-dialog__reminder {
  display: flex;
  gap: var(--space-3);
  align-items: center;
  justify-content: space-between;
  min-height: var(--tap);
}

.challenge-dialog__label {
  font-weight: 700;
}

.challenge-dialog__time {
  width: 9rem;
}

.challenge-dialog__form {
  display: grid;
  gap: var(--space-4);
}

.challenge-dialog__footer {
  display: grid;
  gap: var(--space-3);
}

.challenge-dialog__actions {
  display: flex;
  flex-wrap: wrap;
  gap: var(--space-3);
  align-items: center;
}
</style>
