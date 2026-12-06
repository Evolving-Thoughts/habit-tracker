<script setup lang="ts">
import { computed, ref, watch } from "vue";
import { downloadCsv, downloadExport } from "../api/data-export.api";
import { useDataImport } from "../composables/useDataImport";
import type { CsvTable, ImportMode } from "../types/data-export";
import AppIcon from "./AppIcon.vue";
import ImportDialog from "./ImportDialog.vue";

/**
 * Einstellungen › Meine Daten (docs/data-export.md): everything as one JSON
 * file, three tables for Excel, and the import of an own JSON file.
 */
const emit = defineEmits<{ imported: [] }>();

type Download = "json" | CsvTable;
const downloading = ref<Download | null>(null);
const downloadError = ref("");

async function download(kind: Download): Promise<void> {
  if (downloading.value) return;
  downloading.value = kind;
  downloadError.value = "";
  try {
    if (kind === "json") await downloadExport();
    else await downloadCsv(kind);
  } catch (error) {
    downloadError.value =
      error instanceof Error ? error.message : "Der Export hat nicht geklappt.";
  } finally {
    downloading.value = null;
  }
}

const TABLES: { table: CsvTable; label: string }[] = [
  { table: "logbook", label: "Logbuch" },
  { table: "quests", label: "Erledigte Quests" },
  { table: "runs", label: "Daily-Läufe" },
];

const { state, dialogOpen, choose, setMode, confirm, reset } = useDataImport();
const fileInput = ref<HTMLInputElement | null>(null);
const importButton = ref<HTMLButtonElement | null>(null);

function pick(): void {
  if (fileInput.value) fileInput.value.value = "";
  fileInput.value?.click();
}
function picked(event: Event): void {
  const file = (event.target as HTMLInputElement).files?.[0];
  if (file) void choose(file);
}

const dialogState = computed(() => {
  const current = state.value;
  return current.step === "previewing" ||
    current.step === "preview" ||
    current.step === "importing" ||
    current.step === "failed"
    ? current
    : null;
});

const doneText = computed(() => {
  const current = state.value;
  if (current.step !== "done") return "";
  const added = current.result.kinds.reduce((sum, kind) => sum + kind.added, 0);
  return current.result.mode === "replace"
    ? `Ersetzt. Deine Daten stehen jetzt so da wie in der Datei (${added} Einträge).`
    : added === 1
      ? "Ergänzt: 1 Eintrag ist dazugekommen."
      : `Ergänzt: ${added} Einträge sind dazugekommen.`;
});
watch(
  () => state.value.step,
  (step) => {
    if (step === "done") emit("imported");
  },
);

function changeMode(mode: ImportMode): void {
  setMode(mode);
}
</script>

<template>
  <div class="data-export">
    <p class="data-export__text">
      Deine Quests, Kampagnen, Dailies, das Logbuch und alles, was du
      geschrieben hast, als eine Datei. Sie bleibt bei dir; mit „Importieren“
      holst du sie hier wieder herein.
    </p>
    <div class="data-export__actions">
      <button
        class="btn"
        type="button"
        :disabled="downloading !== null"
        :aria-busy="downloading === 'json'"
        @click="download('json')"
      >
        <AppIcon name="download" />
        Alles exportieren (JSON)
      </button>
    </div>

    <div class="data-export__group" role="group" aria-labelledby="data-export-csv">
      <p id="data-export-csv" class="data-export__legend">
        Tabellen exportieren (CSV)
      </p>
      <p class="data-export__text">
        Für Excel und andere Tabellen, je Tabelle eine Datei.
      </p>
      <div class="data-export__actions">
        <button
          v-for="entry in TABLES"
          :key="entry.table"
          class="btn"
          type="button"
          :disabled="downloading !== null"
          :aria-busy="downloading === entry.table"
          @click="download(entry.table)"
        >
          <AppIcon name="download" />
          {{ entry.label }}
        </button>
      </div>
    </div>
    <p v-if="downloadError" class="form-error" role="alert">
      {{ downloadError }}
    </p>

    <div
      class="data-export__group"
      role="group"
      aria-labelledby="data-export-import"
    >
      <p id="data-export-import" class="data-export__legend">Importieren</p>
      <p class="data-export__text">
        Nur Dateien aus „Alles exportieren (JSON)“. Bevor sich etwas ändert,
        zeigt eine Vorschau, was dazukommt oder ersetzt wird.
      </p>
      <div class="data-export__actions">
        <button
          ref="importButton"
          class="btn"
          type="button"
          :disabled="state.step === 'reading' || dialogOpen"
          :aria-busy="state.step === 'reading'"
          @click="pick"
        >
          <AppIcon name="upload" />
          Datei wählen …
        </button>
      </div>
      <input
        ref="fileInput"
        class="data-export__file"
        type="file"
        accept="application/json,.json"
        tabindex="-1"
        aria-hidden="true"
        data-test="import-file"
        @change="picked"
      />
      <p v-if="state.step === 'reading'" role="status">
        „{{ state.fileName }}“ wird gelesen …
      </p>
      <p v-else-if="state.step === 'invalid'" class="form-error" role="alert">
        {{ state.message }}
      </p>
      <p
        v-else-if="state.step === 'done'"
        class="data-export__done"
        role="status"
      >
        {{ doneText }}
      </p>
    </div>

    <ImportDialog
      v-if="dialogState"
      :state="dialogState"
      :return-focus="() => importButton"
      @close="reset"
      @mode="changeMode"
      @confirm="confirm"
    />
  </div>
</template>

<style scoped>
.data-export {
  display: grid;
  gap: var(--space-3);
}

.data-export p {
  margin: 0;
}

.data-export__text {
  max-width: 60ch;
  color: var(--color-ink-muted);
  text-wrap: pretty;
}

.data-export__group {
  display: grid;
  gap: var(--space-2);
  padding-top: var(--space-3);
  border-top: 1px solid var(--color-line);
}

.data-export__legend {
  color: var(--color-ink);
  font-weight: 700;
}

.data-export__actions {
  display: flex;
  flex-wrap: wrap;
  gap: var(--space-2);
}

.data-export__done {
  color: var(--color-ink-muted);
}

/* Opened by the button above; the input itself is never shown. */
.data-export__file {
  position: absolute;
  width: 1px;
  height: 1px;
  overflow: hidden;
  clip-path: inset(50%);
  white-space: nowrap;
}
</style>
