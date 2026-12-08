<script setup lang="ts">
import { computed, ref } from "vue";
import {
  getCelebrationSettings,
  saveCelebrationSettings,
} from "../api/celebrations.api";
import { useLoader } from "../composables/useLoader";
import { reminderNative } from "../native/reminder-plugin";
import type {
  CelebrationSettings,
  CelebrationSettingsInput,
  WorkGoal,
} from "../types/celebrations";
import type { Weekday } from "../types/habit";
import {
  goalForNewDay,
  goalParts,
  goalPartsToMinutes,
  goalsWith,
  type GoalParts,
} from "../utils/celebrations";
import { WEEKDAY_OPTIONS } from "../utils/habit";
import HintSpot from "./HintSpot.vue";

/**
 * Einstellungen › Feiern und Arbeitsziel (docs/celebrations.md): the work
 * goal per weekday, first offered from the work hours of the reminders
 * against distraction, and the switches of the three moments. In the app
 * also the notice when the goal is reached. Stored on the server; each
 * whole change saves at once.
 */
const {
  data: settings,
  isLoading,
  errorMessage: loadError,
  reload,
} = useLoader<CelebrationSettings | null>(
  (signal) => getCelebrationSettings(signal),
  {
    initial: null,
    fallbackError: "Die Einstellungen konnten nicht geladen werden.",
  },
);

const SHORT: Record<Weekday, string> = {
  monday: "Mo",
  tuesday: "Di",
  wednesday: "Mi",
  thursday: "Do",
  friday: "Fr",
  saturday: "Sa",
  sunday: "So",
};

/** Never set up: the proposal from the work hours waits to be taken. */
const proposing = computed(
  () =>
    settings.value?.workGoals === null &&
    settings.value.suggestedWorkGoals.length > 0,
);
/** The goals the list shows: stored, else the proposal. */
const shownGoals = computed<WorkGoal[]>(
  () => settings.value?.workGoals ?? settings.value?.suggestedWorkGoals ?? [],
);
const goalOf = (day: Weekday) =>
  shownGoals.value.find((goal) => goal.weekday === day) ?? null;

/** What a weekday's two fields show: the stored goal, or what was typed since. */
const draft = ref<Partial<Record<Weekday, GoalParts>>>({});
const fieldsOf = (day: Weekday): GoalParts =>
  draft.value[day] ?? goalParts(goalOf(day)?.minutes ?? 0);
function onType(day: Weekday, part: keyof GoalParts, value: string): void {
  draft.value = { ...draft.value, [day]: { ...fieldsOf(day), [part]: value } };
}
const wrongField = ref<Weekday | null>(null);
const fieldError = ref("");

const nativeApp = reminderNative() !== null;

/** The moment of `effort-goal`: someone sets about choosing a goal here. */
const goalTouched = ref(false);

const busy = ref(false);
const saved = ref("");
const saveError = ref("");
/** Counts saves: only the answer to the latest one is shown. */
let revision = 0;
async function save(change: CelebrationSettingsInput): Promise<void> {
  const current = ++revision;
  busy.value = true;
  saved.value = "";
  saveError.value = "";
  try {
    const result = await saveCelebrationSettings(change);
    if (current !== revision) return;
    settings.value = result;
    if (change.workGoals) draft.value = {};
    saved.value = "Gespeichert.";
  } catch (cause) {
    if (current !== revision) return;
    saveError.value =
      cause instanceof Error
        ? cause.message
        : "Die Einstellung konnte nicht gespeichert werden.";
  } finally {
    if (current === revision) busy.value = false;
  }
}

function toggleDay(day: Weekday): void {
  const goals = shownGoals.value;
  const minutes = goalOf(day) ? null : goalForNewDay(goals, day);
  const next = goalsWith(goals, day, minutes);
  if (proposing.value) {
    // Still a proposal: changing it is not taking it yet.
    settings.value = { ...settings.value!, suggestedWorkGoals: next };
    return;
  }
  void save({ workGoals: next });
}

/** A field is settled (left, Enter): a whole goal is saved. */
function onFieldSettled(day: Weekday): void {
  const parts = draft.value[day];
  if (parts === undefined) return;
  let minutes: number;
  try {
    minutes = goalPartsToMinutes(parts);
  } catch (cause) {
    wrongField.value = day;
    fieldError.value = (cause as Error).message;
    return;
  }
  wrongField.value = null;
  fieldError.value = "";
  if (minutes === goalOf(day)?.minutes) {
    const { [day]: _settled, ...rest } = draft.value;
    draft.value = rest;
    return;
  }
  const next = goalsWith(shownGoals.value, day, minutes);
  if (proposing.value) {
    settings.value = { ...settings.value!, suggestedWorkGoals: next };
    const { [day]: _taken, ...rest } = draft.value;
    draft.value = rest;
    return;
  }
  void save({ workGoals: next });
}

const SWITCHES = [
  {
    key: "dayDone",
    label: "Tag geschafft",
    text: "Wenn alles erledigt ist, was für heute geplant war. Übersprungenes hält die Feier auf, Liegengebliebenes von früher nicht.",
  },
  {
    key: "workGoalReached",
    label: "Arbeitsziel erreicht",
    text: "Wenn die gemessene Zeit des Tages das Arbeitsziel erreicht.",
  },
  {
    key: "campaignDone",
    label: "Kampagne abgeschlossen",
    text: "Mit einem Rückblick, den du als Bild speichern kannst.",
  },
] as const;
</script>

<template>
  <div class="celebration-settings">
    <p class="celebration-settings__text">
      Wie viel gemessene Zeit du dir je Wochentag vornimmst. Jede Stoppuhr
      zählt, auch ohne Kampagne und bei Dailies. Heute nennt das Ziel in der
      Zeile unter dem Datum.
    </p>

    <fieldset
      class="celebration-settings__days"
      :disabled="!settings"
      @focusin="goalTouched = true"
    >
      <legend class="celebration-settings__legend">Arbeitsziel</legend>
      <p
        v-if="proposing"
        class="celebration-settings__proposal"
        data-test="goal-proposal"
      >
        Vorschlag aus deinen Arbeitszeiten. Pass ihn an und übernimm ihn.
      </p>
      <ul class="celebration-settings__list">
        <li
          v-for="option in WEEKDAY_OPTIONS"
          :key="option.value"
          class="celebration-settings__day"
        >
          <label class="celebration-settings__toggle">
            <input
              type="checkbox"
              :name="`goal-${option.value}`"
              :checked="!!goalOf(option.value)"
              :disabled="busy"
              @change="toggleDay(option.value)"
            />
            <span aria-hidden="true">{{ SHORT[option.value] }}</span>
            <span class="visually-hidden">{{ option.label }}</span>
          </label>
          <span
            v-if="goalOf(option.value)"
            class="celebration-settings__goal"
            role="group"
            :aria-label="`Arbeitsziel ${option.label}`"
          >
            <template v-for="part in ['hours', 'minutes'] as const" :key="part">
              <input
                class="input celebration-settings__number"
                type="number"
                inputmode="numeric"
                min="0"
                :max="part === 'hours' ? 24 : 59"
                step="1"
                autocomplete="off"
                :name="`goal-${option.value}-${part}`"
                :aria-label="`Arbeitsziel ${option.label}, ${part === 'hours' ? 'Stunden' : 'Minuten'}`"
                :aria-invalid="wrongField === option.value"
                :aria-describedby="
                  wrongField === option.value ? 'goal-field-error' : undefined
                "
                :value="fieldsOf(option.value)[part]"
                @input="
                  onType(
                    option.value,
                    part,
                    ($event.target as HTMLInputElement).value,
                  )
                "
                @change="onFieldSettled(option.value)"
                @keydown.enter.prevent="onFieldSettled(option.value)"
              />
              <span aria-hidden="true">{{
                part === "hours" ? "Std." : "Min."
              }}</span>
            </template>
          </span>
          <span v-else class="celebration-settings__free">frei</span>
          <p
            v-if="wrongField === option.value"
            id="goal-field-error"
            class="form-error celebration-settings__error"
            role="alert"
          >
            {{ fieldError }}
          </p>
        </li>
      </ul>
    </fieldset>
    <button
      v-if="proposing"
      class="btn celebration-settings__take"
      type="button"
      data-test="take-proposal"
      :disabled="busy"
      @click="save({ workGoals: settings!.suggestedWorkGoals })"
    >
      Arbeitsziel übernehmen
    </button>
    <HintSpot id="effort-goal" :when="goalTouched" />
    <p class="celebration-settings__text">
      An einem freien Tag, mit Auszeit oder „Heute frei“, gibt es kein Ziel.
      Eine Änderung gilt ab heute; vergangene Tage behalten ihr Ziel.
    </p>

    <h3 class="celebration-settings__heading">Feiern</h3>
    <p class="celebration-settings__text">
      Gefeiert wird ein Abschluss, nie eine einzelne Quest, und jeder Anlass
      höchstens einmal am Tag, auch über mehrere Geräte.
    </p>
    <template v-for="item in SWITCHES" :key="item.key">
      <div class="celebration-settings__row">
        <span
          :id="`celebration-${item.key}-label`"
          class="celebration-settings__label"
        >
          {{ item.label }}
        </span>
        <button
          class="switch"
          type="button"
          role="switch"
          :data-test="`switch-${item.key}`"
          :aria-labelledby="`celebration-${item.key}-label`"
          :aria-describedby="`celebration-${item.key}-text`"
          :aria-checked="settings?.[item.key] ?? true"
          :disabled="!settings || busy"
          @click="save({ [item.key]: !settings?.[item.key] })"
        >
          <span class="switch__track" aria-hidden="true">
            <span class="switch__thumb" />
          </span>
        </button>
      </div>
      <p
        :id="`celebration-${item.key}-text`"
        class="celebration-settings__text"
      >
        {{ item.text }}
      </p>
    </template>

    <template v-if="nativeApp">
      <div class="celebration-settings__row">
        <span id="celebration-notify-label" class="celebration-settings__label">
          Benachrichtigen, wenn das Arbeitsziel erreicht ist
        </span>
        <button
          class="switch"
          type="button"
          role="switch"
          data-test="switch-workGoalNotification"
          aria-labelledby="celebration-notify-label"
          aria-describedby="celebration-notify-text"
          :aria-checked="settings?.workGoalNotification ?? true"
          :disabled="!settings || busy"
          @click="
            save({ workGoalNotification: !settings?.workGoalNotification })
          "
        >
          <span class="switch__track" aria-hidden="true">
            <span class="switch__thumb" />
          </span>
        </button>
      </div>
      <p id="celebration-notify-text" class="celebration-settings__text">
        Höchstens einmal am Tag, auch während die Stoppuhr bei geschlossener App
        läuft. Ist die App offen, kommt stattdessen der Moment.
      </p>
    </template>

    <p class="celebration-settings__saved" role="status">{{ saved }}</p>
    <p v-if="saveError || loadError" class="form-error" role="alert">
      {{ saveError || loadError }}
    </p>
    <button
      v-if="loadError && !isLoading"
      class="btn btn--quiet"
      type="button"
      @click="reload()"
    >
      Erneut versuchen
    </button>
  </div>
</template>

<style scoped>
.celebration-settings {
  display: grid;
  gap: var(--space-2);
}

.celebration-settings p {
  margin: 0;
}

.celebration-settings__text {
  max-width: 65ch;
  color: var(--color-ink-muted);
  text-wrap: pretty;
}

.celebration-settings__days {
  min-width: 0;
  margin: var(--space-2) 0 0;
  padding: 0;
  border: 0;
}

.celebration-settings__legend {
  margin-bottom: var(--space-2);
  padding: 0;
  color: var(--color-ink-muted);
  font-size: 0.875rem;
  font-weight: 700;
}

.celebration-settings__proposal {
  margin-bottom: var(--space-2) !important;
  padding: var(--space-2) var(--space-3);
  border-radius: var(--radius-control);
  background: var(--color-ground);
  color: var(--color-ink);
  font-weight: 600;
}

.celebration-settings__list {
  display: grid;
  margin: 0;
  padding: 0;
  list-style: none;
}

.celebration-settings__day {
  display: flex;
  flex-wrap: wrap;
  gap: var(--space-1) var(--space-3);
  align-items: center;
  min-height: calc(var(--tap) + var(--space-2));
  border-bottom: 1px solid var(--color-line);
}

.celebration-settings__day:last-child {
  border-bottom: 0;
}

/* The weekday as a chip that holds its checkbox, as in the work hours. */
.celebration-settings__toggle {
  display: inline-flex;
  flex: none;
  gap: var(--space-2);
  align-items: center;
  min-width: 4.75rem;
  min-height: var(--tap);
  padding: 0 var(--space-3);
  border: 1.5px solid var(--color-line);
  border-radius: var(--radius-pill);
  color: var(--color-ink-muted);
  font-weight: 700;
  cursor: pointer;
}

.celebration-settings__toggle:has(input:checked) {
  border-color: var(--color-ink);
  color: var(--color-ink);
}

.celebration-settings__toggle input {
  width: 1.125rem;
  height: 1.125rem;
  margin: 0;
}

.celebration-settings__goal {
  display: inline-flex;
  gap: var(--space-2);
  align-items: center;
  color: var(--color-ink-muted);
}

.celebration-settings__number {
  width: 4.25rem;
  font-variant-numeric: tabular-nums;
  text-align: right;
}

.celebration-settings__free {
  color: var(--color-ink-muted);
}

.celebration-settings__error {
  flex-basis: 100%;
  padding-bottom: var(--space-2);
}

.celebration-settings__take {
  justify-self: start;
}

.celebration-settings__heading {
  margin: var(--space-4) 0 0;
  font-size: 1rem;
  font-weight: 800;
}

.celebration-settings__row {
  display: flex;
  gap: var(--space-3);
  align-items: center;
  justify-content: space-between;
  min-height: var(--tap);
  margin-top: var(--space-2);
}

.celebration-settings__label {
  font-weight: 700;
}

.celebration-settings__saved {
  min-height: 1.25rem;
  color: var(--color-ink-muted);
  font-size: 0.875rem;
  font-weight: 700;
}
</style>
