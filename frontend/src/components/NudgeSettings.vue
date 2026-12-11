<script setup lang="ts">
import { computed, onMounted, ref } from "vue";
import { getNudgeSettings, saveNudgeSettings } from "../api/nudges.api";
import { useFocusBlock } from "../composables/useFocusBlock";
import { useLoader } from "../composables/useLoader";
import { useSerialSave } from "../composables/useSerialSave";
import { reportSummary } from "../composables/useSettingSummary";
import { nudgeNative } from "../native/nudge-plugin";
import type { NudgeSettings } from "../types/nudges";
import { hoursOf, rowsOf, spansInOrder, type DayRow } from "../utils/day-plan";
import DayRangeRows from "./DayRangeRows.vue";

/**
 * Einstellungen › Fokus › Erinnerungen bei Ablenkung (docs/nudges.md): the
 * hours the nudges watch, a row per weekday. Until the person changes
 * them they are the Arbeitszeit (Planen und Ziele); „Arbeitszeit
 * übernehmen“ makes them follow it again. The switch turns the nudges off
 * without losing the hours. Only the Android app with the Fokus-Sperre set
 * up nudges, so in the app the section also says what the phone lacks.
 */
const rows = ref<DayRow[]>([]);
const saving = useSerialSave(
  (week: DayRow[]) => saveNudgeSettings({ nudgeHours: hoursOf(week) }),
  (result: NudgeSettings) => {
    settings.value = settings.value && {
      ...settings.value,
      nudgeHours: result.nudgeHours,
      workHours: result.workHours,
    };
  },
);
const settled = () =>
  saving.state.value.kind !== "saving" && saving.state.value.kind !== "failed";

const {
  data: settings,
  isLoading,
  errorMessage: loadError,
  reload,
} = useLoader<NudgeSettings | null>(
  async (signal) => {
    const result = await getNudgeSettings(signal);
    if (settled())
      rows.value = rowsOf(result.nudgeHours ?? result.workHours, []);
    return result;
  },
  {
    initial: null,
    fallbackError: "Die Erinnerungszeiten konnten nicht geladen werden.",
    // The Arbeitszeit may have changed above; following rows show it.
    refreshOnChange: settled,
  },
);

const following = computed(() => settings.value?.nudgeHours === null);
const days = computed(() => rows.value.filter((row) => row.span).length);
const hasHours = computed(() => days.value > 0);

function onCommit(week: DayRow[]): void {
  if (spansInOrder(week)) saving.save(week);
}

const busy = ref(false);
const saved = ref("");
const saveError = ref("");
async function save(
  change: Partial<Pick<NudgeSettings, "enabled" | "nudgeHours">>,
): Promise<void> {
  busy.value = true;
  saved.value = "";
  saveError.value = "";
  try {
    const result = await saveNudgeSettings(change);
    settings.value = result;
    if ("nudgeHours" in change && settled())
      rows.value = rowsOf(result.nudgeHours ?? result.workHours, []);
    saved.value = "Gespeichert.";
  } catch (cause) {
    saveError.value =
      cause instanceof Error
        ? cause.message
        : "Die Einstellung konnte nicht gespeichert werden.";
  } finally {
    busy.value = false;
  }
}

reportSummary("nudges", () => {
  if (!settings.value) return null;
  if (!settings.value.enabled || !hasHours.value) return "Erinnerungen aus";
  return days.value === 1
    ? "Erinnerungen an 1 Tag"
    : `Erinnerungen an ${days.value} Tagen`;
});

/* The phone: what it still needs before a nudge can come. */
const focus = useFocusBlock();
const nudges = nudgeNative();
const accessibilityOff = computed(
  () => !!focus?.native && focus.device.value?.accessibilityEnabled === false,
);
const notificationsGranted = ref<boolean | null>(null);
async function readNotifications(): Promise<void> {
  if (!nudges) return;
  try {
    notificationsGranted.value = (
      await nudges.getStatus()
    ).notificationsGranted;
  } catch {
    notificationsGranted.value = null;
  }
}
async function allowNotifications(): Promise<void> {
  if (!nudges) return;
  try {
    notificationsGranted.value = (
      await nudges.requestNotificationPermission()
    ).granted;
  } catch {
    await readNotifications();
  }
}
onMounted(readNotifications);
</script>

<template>
  <div class="nudge-settings">
    <div v-if="!settings && isLoading" class="skeleton nudge-settings__skeleton" />
    <DayRangeRows
      v-if="rows.length"
      v-model:rows="rows"
      label="Erinnerungszeiten"
      :disabled="busy"
      @commit="onCommit"
    />
    <button
      v-if="settings && !following"
      class="btn nudge-settings__take"
      type="button"
      data-test="take-work-hours"
      :disabled="busy || saving.pending.value"
      @click="save({ nudgeHours: null })"
    >
      Arbeitszeit übernehmen
    </button>

    <div v-if="hasHours" class="nudge-settings__row">
      <span id="nudge-enabled-label" class="nudge-settings__label">
        Erinnerungen bei Ablenkung
      </span>
      <button
        class="switch"
        type="button"
        role="switch"
        aria-labelledby="nudge-enabled-label"
        aria-describedby="nudge-enabled-text"
        :aria-checked="settings?.enabled ?? true"
        :disabled="!settings || busy"
        @click="save({ enabled: !settings?.enabled })"
      >
        <span class="switch__track" aria-hidden="true">
          <span class="switch__thumb" />
        </span>
      </button>
    </div>
    <p id="nudge-enabled-text" class="nudge-settings__text">
      {{
        hasHours
          ? "Nur innerhalb dieser Zeiten."
          : "Sobald du Zeiten einträgst, sind die Erinnerungen an."
      }}
      Das klappt auf dem Android-Handy, wenn dort die Fokus-Sperre eingerichtet
      ist, und zählt nur Apps, keine Websites. Welche Apps du nutzt, bleibt auf
      dem Handy.
    </p>

    <div
      v-if="accessibilityOff || notificationsGranted === false"
      class="nudge-settings__device"
      data-test="nudge-device"
    >
      <p v-if="accessibilityOff" class="nudge-settings__text">
        Die Bedienungshilfe der Fokus-Sperre ist auf diesem Handy noch aus.
      </p>
      <button
        v-if="accessibilityOff"
        class="btn btn--ground"
        type="button"
        @click="focus?.openAccessibilitySettings()"
      >
        Bedienungshilfe einschalten
      </button>
      <p v-if="notificationsGranted === false" class="nudge-settings__text">
        Benachrichtigungen sind für die App noch nicht erlaubt.
      </p>
      <button
        v-if="notificationsGranted === false"
        class="btn btn--ground"
        type="button"
        @click="allowNotifications"
      >
        Benachrichtigungen erlauben
      </button>
    </div>

    <p class="nudge-settings__saved" role="status">
      {{ saving.state.value.kind === "saved" ? "Gespeichert." : saved }}
    </p>
    <p v-if="saving.state.value.kind === 'failed'" class="form-error" role="alert">
      {{ saving.state.value.message }} Was du eingegeben hast, bleibt hier
      stehen.
    </p>
    <button
      v-if="saving.state.value.kind === 'failed'"
      class="btn btn--quiet"
      type="button"
      @click="saving.retry()"
    >
      Erneut speichern
    </button>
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
.nudge-settings {
  display: grid;
  gap: var(--space-2);
}

.nudge-settings p {
  margin: 0;
}

.nudge-settings__text {
  max-width: 65ch;
  color: var(--color-ink-muted);
  text-wrap: pretty;
}

.nudge-settings__skeleton {
  height: 18rem;
}

.nudge-settings__take {
  justify-self: start;
}

.nudge-settings__row {
  display: flex;
  gap: var(--space-3);
  align-items: center;
  justify-content: space-between;
  min-height: var(--tap);
  margin-top: var(--space-2);
}

.nudge-settings__label {
  font-weight: 700;
}

.nudge-settings__device {
  display: grid;
  justify-items: start;
  gap: var(--space-2);
  margin-top: var(--space-2);
}

.nudge-settings__saved {
  min-height: 1.25rem;
  color: var(--color-ink-muted);
  font-size: 0.875rem;
  font-weight: 700;
}

.nudge-settings .btn--quiet {
  justify-self: start;
}
</style>
