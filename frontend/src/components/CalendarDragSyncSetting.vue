<script setup lang="ts">
import { ref } from "vue";
import {
  getCalendarSettings,
  saveCalendarSettings,
} from "../api/calendar.api";
import { useLoader } from "../composables/useLoader";
import type { CalendarSettings } from "../types/calendar-settings";

/**
 * Einstellungen › Google Kalender: whether quests dragged into Heute's
 * day calendar also stand in Google Kalender (docs/timebox.md). Stored on
 * the server for this person only; a change saves at once and the next
 * sync adds or removes their events.
 */
const {
  data: settings,
  isLoading,
  errorMessage: loadError,
  reload,
} = useLoader<CalendarSettings | null>(
  (signal) => getCalendarSettings(signal),
  {
    initial: null,
    fallbackError: "Die Einstellung konnte nicht geladen werden.",
  },
);

const busy = ref(false);
const saved = ref("");
const saveError = ref("");

async function toggle(): Promise<void> {
  if (!settings.value || busy.value) return;
  busy.value = true;
  saved.value = "";
  saveError.value = "";
  try {
    settings.value = await saveCalendarSettings(
      !settings.value.syncDraggedQuests,
    );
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
</script>

<template>
  <div class="drag-sync-setting">
    <div class="drag-sync-setting__row">
      <span id="drag-sync-label" class="drag-sync-setting__label">
        Ins Logbuch gezogene Quests
      </span>
      <button
        class="switch"
        type="button"
        role="switch"
        aria-labelledby="drag-sync-label"
        aria-describedby="drag-sync-text"
        :aria-checked="settings?.syncDraggedQuests ?? true"
        :disabled="!settings || busy"
        @click="toggle"
      >
        <span class="switch__track" aria-hidden="true">
          <span class="switch__thumb" />
        </span>
      </button>
    </div>
    <p id="drag-sync-text" class="drag-sync-setting__text">
      Stehen auch im Google Kalender. Aus: nur im Logbuch
    </p>
    <p class="drag-sync-setting__saved" role="status">{{ saved }}</p>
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
.drag-sync-setting {
  display: grid;
  gap: var(--space-2);
}

.drag-sync-setting p {
  margin: 0;
}

.drag-sync-setting__row {
  display: flex;
  gap: var(--space-3);
  align-items: center;
  justify-content: space-between;
  min-height: var(--tap);
}

.drag-sync-setting__label {
  font-weight: 700;
}

.drag-sync-setting__text {
  max-width: 65ch;
  color: var(--color-ink-muted);
  text-wrap: pretty;
}

.drag-sync-setting__saved {
  min-height: 1.25rem;
  color: var(--color-ink-muted);
  font-size: 0.875rem;
  font-weight: 700;
}
</style>
