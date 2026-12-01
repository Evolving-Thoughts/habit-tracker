<script setup lang="ts">
import { watch } from "vue";
import { useConnection } from "../composables/connection";
import { notifyDataChanged } from "../composables/data-sync";

/**
 * Offline, said once for the whole app (DESIGN.md › Verbindungs-Hinweis):
 * a calm line on the ground above the view, in words, no alarm colour.
 * Writes that fail meanwhile still say so where they happened. Back
 * online, every open view and the stopwatch load again by themselves.
 */
const { online } = useConnection();
watch(online, (now, before) => {
  if (now && !before) notifyDataChanged();
});
</script>

<template>
  <div class="connection-notice" role="status" aria-live="polite">
    <p v-if="!online" class="connection-notice__body">
      <strong>Keine Verbindung.</strong>
      Änderungen lassen sich gerade nicht speichern. Sobald die Verbindung
      zurück ist, lädt alles von selbst neu.
    </p>
  </div>
</template>

<style scoped>
.connection-notice__body {
  width: min(100% - 2rem, var(--page-width));
  margin: var(--space-3) auto 0;
  padding: var(--space-3) var(--space-4);
  border-radius: var(--radius-card);
  background: var(--color-surface-quiet);
  color: var(--color-ink);
  font-size: 0.9375rem;
  line-height: 1.4;
  text-wrap: pretty;
}

.connection-notice__body strong {
  font-weight: 800;
}
</style>
