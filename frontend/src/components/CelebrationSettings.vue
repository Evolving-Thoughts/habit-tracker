<script setup lang="ts">
import { ref } from "vue";
import {
  getCelebrationSettings,
  saveCelebrationSettings,
} from "../api/celebrations.api";
import { useLoader } from "../composables/useLoader";
import { reportSummary } from "../composables/useSettingSummary";
import { reminderNative } from "../native/reminder-plugin";
import type {
  CelebrationSettings,
  CelebrationSettingsInput,
} from "../types/celebrations";

/**
 * Einstellungen › Feiern und Töne › Feiern (docs/celebrations.md): the
 * switches of the three moments and, in the app, the notice when the work
 * goal is reached. The goal itself is set under Planen und Ziele. Stored
 * on the server; each switch saves at once.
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

const nativeApp = reminderNative() !== null;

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

reportSummary("celebrations", () => {
  const value = settings.value;
  if (!value) return null;
  const any = value.dayDone || value.workGoalReached || value.campaignDone;
  return any ? "Feiern an" : "Feiern aus";
});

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
