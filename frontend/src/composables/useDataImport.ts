import { computed, ref } from "vue";
import { previewImport, runImport } from "../api/data-export.api";
import {
  READABLE_FORMAT_VERSIONS,
  type ImportMode,
  type ImportPreview,
  type ImportResult,
} from "../types/data-export";
import { notifyDataChanged } from "./data-sync";

export const IMPORT_LIMIT_BYTES = 20 * 1024 * 1024;
export const EXPORT_FORMAT = "habit-tracker-export";

type Picked = { fileName: string; text: string; mode: ImportMode };

/**
 * The import, one step at a time (docs/data-export.md › Ablauf). Every step
 * keeps what the next one needs, so an error never loses the chosen file
 * and the preview stays next to it.
 */
export type ImportState =
  | { step: "idle" }
  | { step: "reading"; fileName: string }
  | { step: "invalid"; fileName: string; message: string }
  | ({ step: "previewing" } & Picked)
  | ({ step: "preview"; preview: ImportPreview } & Picked)
  | ({ step: "importing"; preview: ImportPreview } & Picked)
  | ({ step: "failed"; preview: ImportPreview | null; message: string } & Picked)
  | { step: "done"; result: ImportResult };

const FOREIGN =
  "Das ist keine Sicherung aus dieser App. Importieren lassen sich nur Dateien, die du hier unter „Alles exportieren (JSON)“ gespeichert hast.";

/** The words for a file that is no own export, or null when it may be one. */
export function fileProblem(text: string): string | null {
  let parsed: unknown;
  try {
    parsed = JSON.parse(text);
  } catch {
    return "Die Datei ist kein gültiges JSON und lässt sich nicht importieren.";
  }
  if (
    typeof parsed !== "object" ||
    parsed === null ||
    (parsed as { format?: unknown }).format !== EXPORT_FORMAT
  )
    return FOREIGN;
  const version = (parsed as { formatVersion?: unknown }).formatVersion;
  if (!(READABLE_FORMAT_VERSIONS as readonly unknown[]).includes(version))
    return `Die Datei hat die Formatversion ${String(version)}; diese App liest die Versionen ${READABLE_FORMAT_VERSIONS.join(" bis ")}.`;
  return null;
}

const messageOf = (error: unknown, fallback: string) =>
  error instanceof Error ? error.message : fallback;

export function useDataImport() {
  const state = ref<ImportState>({ step: "idle" });
  /** Only the newest preview may land; a mode switch supersedes the last. */
  let controller: AbortController | null = null;

  async function loadPreview(picked: Picked): Promise<void> {
    controller?.abort();
    const own = new AbortController();
    controller = own;
    state.value = { step: "previewing", ...picked };
    try {
      const preview = await previewImport(picked.mode, picked.text, own.signal);
      if (controller === own) state.value = { step: "preview", ...picked, preview };
    } catch (error) {
      if (controller !== own) return;
      state.value = {
        step: "failed",
        ...picked,
        preview: null,
        message: messageOf(error, "Die Vorschau ließ sich nicht laden."),
      };
    }
  }

  async function choose(file: File, mode: ImportMode = "merge"): Promise<void> {
    if (file.size > IMPORT_LIMIT_BYTES) {
      state.value = {
        step: "invalid",
        fileName: file.name,
        message: "Die Datei ist größer als 20 MB und lässt sich nicht importieren.",
      };
      return;
    }
    state.value = { step: "reading", fileName: file.name };
    let text: string;
    try {
      text = await file.text();
    } catch {
      state.value = {
        step: "invalid",
        fileName: file.name,
        message: "Die Datei ließ sich nicht lesen.",
      };
      return;
    }
    const problem = fileProblem(text);
    if (problem) {
      state.value = { step: "invalid", fileName: file.name, message: problem };
      return;
    }
    await loadPreview({ fileName: file.name, text, mode });
  }

  function setMode(mode: ImportMode): void {
    const current = state.value;
    if (!("text" in current) || current.step === "importing") return;
    if (current.mode === mode && current.step !== "failed") return;
    void loadPreview({ fileName: current.fileName, text: current.text, mode });
  }

  async function confirm(): Promise<void> {
    const current = state.value;
    if (current.step !== "preview" && current.step !== "failed") return;
    if (!current.preview || current.preview.refusal) return;
    const { preview, ...picked } = current;
    state.value = {
      step: "importing",
      fileName: picked.fileName,
      text: picked.text,
      mode: picked.mode,
      preview,
    };
    try {
      const result = await runImport(picked.mode, preview.token, picked.text);
      state.value = { step: "done", result };
      notifyDataChanged();
    } catch (error) {
      state.value = {
        step: "failed",
        fileName: picked.fileName,
        text: picked.text,
        mode: picked.mode,
        preview,
        message: messageOf(
          error,
          "Der Import hat nicht geklappt. Es wurde nichts geändert.",
        ),
      };
    }
  }

  /** Back to the start; a running import cannot be called off. */
  function reset(): void {
    if (state.value.step === "importing") return;
    controller?.abort();
    controller = null;
    state.value = { step: "idle" };
  }

  const dialogOpen = computed(() =>
    ["previewing", "preview", "importing", "failed"].includes(state.value.step),
  );

  return {
    state: computed(() => state.value),
    dialogOpen, choose, setMode, confirm, reset };
}
