<script setup lang="ts">
import { ref } from "vue";
import { getPostponeSettings, savePostponeSettings } from "../api/postpone.api";
import { useLoader } from "../composables/useLoader";
import { rememberPostponeSettings } from "../composables/usePostponeQuestion";
import type { PostponeSettings } from "../types/postpone";

/**
 * Einstellungen › Oft verschobene Quests: whether moving a quest put off
 * for the 3rd time asks first (docs/postponed-quests.md). Stored on the
 * server, so it holds on every device; a change saves at once.
 */
const {
  data: settings,
  isLoading,
  errorMessage: loadError,
  reload,
} = useLoader<PostponeSettings | null>(
  (signal) => getPostponeSettings(signal),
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
    settings.value = await savePostponeSettings(!settings.value.askOnPostpone);
    rememberPostponeSettings(settings.value);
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
  <div class="postpone-setting">
    <div class="postpone-setting__row">
      <span id="postpone-ask-label" class="postpone-setting__label">
        Bei oft verschobenen Quests nachfragen
      </span>
      <button
        class="switch"
        type="button"
        role="switch"
        aria-labelledby="postpone-ask-label"
        aria-describedby="postpone-ask-text"
        :aria-checked="settings?.askOnPostpone ?? true"
        :disabled="!settings || busy"
        @click="toggle"
      >
        <span class="switch__track" aria-hidden="true">
          <span class="switch__thumb" />
        </span>
      </button>
    </div>
    <p id="postpone-ask-text" class="postpone-setting__text">
      Wenn du eine Quest zum 3. Mal auf später legst, fragt die App, ob sie dir
      noch wichtig ist, und hilft beim Anfangen. Danach erst wieder nach drei
      weiteren Malen.
    </p>
    <p class="postpone-setting__saved" role="status">{{ saved }}</p>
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
.postpone-setting {
  display: grid;
  gap: var(--space-2);
}

.postpone-setting p {
  margin: 0;
}

.postpone-setting__row {
  display: flex;
  gap: var(--space-3);
  align-items: center;
  justify-content: space-between;
  min-height: var(--tap);
}

.postpone-setting__label {
  font-weight: 700;
}

.postpone-setting__text {
  max-width: 65ch;
  color: var(--color-ink-muted);
  text-wrap: pretty;
}

.postpone-setting__saved {
  min-height: 1.25rem;
  color: var(--color-ink-muted);
  font-size: 0.875rem;
  font-weight: 700;
}
</style>
