<script setup lang="ts">
import { computed } from "vue";
import type { ImportState } from "../composables/useDataImport";
import type { ImportKindCount, ImportMode } from "../types/data-export";
import { APP_LOCALE } from "../utils/locale";
import ModalDialog from "./ModalDialog.vue";

/**
 * Importieren, the step after choosing a file: the choice "Ergänzen" or
 * "Alles ersetzen" and the preview of what it does. "Ergänzen" only adds,
 * so its button is the primary one; "Alles ersetzen" deletes, so its last
 * step alone is red (The Last-Step-Red Rule).
 */
type DialogState = Extract<
  ImportState,
  { step: "previewing" | "preview" | "importing" | "failed" }
>;

const props = defineProps<{
  state: DialogState;
  returnFocus: () => HTMLElement | null;
}>();
const emit = defineEmits<{
  close: [];
  mode: [mode: ImportMode];
  confirm: [];
}>();

const KIND_LABELS: Record<ImportKindCount["kind"], string> = {
  todos: "Quests und Kampagnen",
  habits: "Dailies",
  habitOccurrences: "Daily-Läufe",
  workLogs: "Logbuch-Einträge",
  categories: "Kategorien",
  reflections: "Tagesreflexionen",
  dayBests: "Das Beste des Tages",
  weekReviews: "Wochenrückblicke",
  monthChallenges: "Monats-Challenges",
  absences: "Auszeiten",
  weeklyQuestTargets: "Wochenziele",
  focusBlockEntries: "Einträge der Fokus-Sperre",
  workGoals: "Arbeitsziele",
};
const MODES: { value: ImportMode; label: string }[] = [
  { value: "merge", label: "Ergänzen" },
  { value: "replace", label: "Alles ersetzen" },
];

const preview = computed(() =>
  "preview" in props.state ? props.state.preview : null,
);
const busy = computed(() => props.state.step === "importing");
const replace = computed(() => props.state.mode === "replace");
const exportedOn = computed(() =>
  preview.value
    ? new Date(preview.value.exportedAt).toLocaleDateString(APP_LOCALE, {
        day: "2-digit",
        month: "2-digit",
        year: "numeric",
      })
    : null,
);

const rows = computed(() =>
  (preview.value?.kinds ?? []).filter((kind) =>
    replace.value ? kind.incoming > 0 || kind.current > 0 : kind.incoming > 0,
  ),
);
const nothingNew = computed(
  () =>
    !replace.value &&
    preview.value !== null &&
    preview.value.kinds.every((kind) => kind.added === 0),
);

function mergeLine(kind: ImportKindCount): string {
  const parts = [`${kind.added} neu`];
  if (kind.present) parts.push(`${kind.present} schon vorhanden`);
  if (kind.left) parts.push(`${kind.left} ohne Bezug, bleiben weg`);
  return parts.join(" · ");
}
function replaceLine(kind: ImportKindCount): string {
  const parts = [`jetzt ${kind.current}`, `danach ${kind.added}`];
  if (kind.left) parts.push(`${kind.left} ohne Bezug, bleiben weg`);
  return parts.join(" · ");
}
const canConfirm = computed(
  () =>
    (props.state.step === "preview" || props.state.step === "failed") &&
    preview.value !== null &&
    !preview.value.refusal &&
    !nothingNew.value,
);
</script>

<template>
  <ModalDialog
    title="Daten importieren"
    :busy="busy"
    :return-focus="returnFocus"
    focus-selector="[data-import-mode] input:checked"
    @close="emit('close')"
  >
    <div class="import-dialog">
      <p class="import-dialog__file">
        <strong>{{ state.fileName }}</strong
        ><template v-if="exportedOn">, exportiert am {{ exportedOn }}</template>
      </p>

      <div
        class="segmented import-dialog__modes"
        role="radiogroup"
        aria-label="Wie importieren?"
        data-import-mode
      >
        <label v-for="mode in MODES" :key="mode.value">
          <input
            type="radio"
            name="import-mode"
            :value="mode.value"
            :checked="state.mode === mode.value"
            :disabled="busy"
            @change="emit('mode', mode.value)"
          />
          {{ mode.label }}
        </label>
      </div>
      <p class="import-dialog__text">
        <template v-if="replace">
          Löscht alle deine Quests, Dailies, Einträge und Einstellungen in der
          App und übernimmt stattdessen die aus der Datei. Das lässt sich nicht
          rückgängig machen; exportiere vorher, was du behalten willst.
        </template>
        <template v-else>
          Übernimmt nur, was noch nicht da ist. Was du schon hast, bleibt, wie
          es ist, auch deine Einstellungen.
        </template>
      </p>

      <p v-if="state.step === 'previewing'" role="status">
        Vorschau wird geladen …
      </p>
      <template v-else-if="preview">
        <ul class="import-dialog__counts" aria-label="Vorschau">
          <li v-for="kind in rows" :key="kind.kind">
            <span>{{ KIND_LABELS[kind.kind] }}</span>
            <span class="import-dialog__count">{{
              replace ? replaceLine(kind) : mergeLine(kind)
            }}</span>
          </li>
        </ul>
        <p v-if="nothingNew" class="import-dialog__text" role="status">
          Alles aus der Datei ist schon da. Es gibt nichts zu ergänzen.
        </p>
        <p v-if="preview.refusal" class="import-dialog__hint" role="status">
          {{ preview.refusal }}
        </p>
      </template>

      <p v-if="state.step === 'failed'" class="form-error" role="alert">
        {{ state.message }}
      </p>

      <div class="import-dialog__actions">
        <button
          v-if="replace"
          class="btn btn--danger"
          type="button"
          data-test="confirm-import"
          :disabled="!canConfirm"
          :aria-busy="busy"
          @click="emit('confirm')"
        >
          {{ busy ? "Wird ersetzt …" : "Ja, alles ersetzen" }}
        </button>
        <button
          v-else
          class="btn"
          data-primary
          type="button"
          data-test="confirm-import"
          :disabled="!canConfirm"
          :aria-busy="busy"
          @click="emit('confirm')"
        >
          {{ busy ? "Wird ergänzt …" : "Ergänzen" }}
        </button>
        <button
          class="btn"
          type="button"
          :disabled="busy"
          @click="emit('close')"
        >
          Abbrechen
        </button>
      </div>
    </div>
  </ModalDialog>
</template>

<style scoped>
.import-dialog {
  display: grid;
  gap: var(--space-3);
}

.import-dialog p {
  margin: 0;
}

.import-dialog__file {
  overflow-wrap: anywhere;
}

.import-dialog__text {
  max-width: 60ch;
  color: var(--color-ink-muted);
  font-size: 0.9375rem;
  text-wrap: pretty;
}

.import-dialog__counts {
  margin: 0;
  padding: 0;
  list-style: none;
}

.import-dialog__counts li {
  display: flex;
  flex-wrap: wrap;
  gap: 0 var(--space-3);
  justify-content: space-between;
  padding: var(--space-2) 0;
  border-top: 1px solid var(--color-line);
}

.import-dialog__counts li:last-child {
  border-bottom: 1px solid var(--color-line);
}

.import-dialog__count {
  color: var(--color-ink-muted);
  font-variant-numeric: tabular-nums;
}

/* Like the other calm notes of the settings: apricot ground, no alarm. */
.import-dialog__hint {
  padding: var(--space-3) var(--space-4);
  border-radius: var(--radius-control);
  background: var(--color-ground);
  color: var(--color-ink);
  text-wrap: pretty;
}

.import-dialog__actions {
  display: flex;
  flex-wrap: wrap;
  gap: var(--space-3);
}

/* ModalDialog tints every button; the last step keeps the danger tint. */
.import-dialog button.btn--danger:not(:disabled) {
  background: var(--color-danger-tint);
  color: var(--color-danger);
}
</style>
