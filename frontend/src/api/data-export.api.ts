import { request, requestFile } from "./http";
import type {
  CsvTable,
  ImportMode,
  ImportPreview,
  ImportResult,
} from "../types/data-export";

/** Hands a downloaded file to the browser, which saves it. */
function save(blob: Blob, name: string): void {
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = name;
  document.body.append(link);
  link.click();
  link.remove();
  // Some browsers start the download only after this turn.
  setTimeout(() => URL.revokeObjectURL(url), 0);
}

export async function downloadExport(): Promise<void> {
  const { blob, name } = await requestFile("/export");
  save(blob, name ?? "habit-tracker.json");
}

export async function downloadCsv(table: CsvTable): Promise<void> {
  const { blob, name } = await requestFile(`/export/csv?table=${table}`);
  save(blob, name ?? `${table}.csv`);
}

/** The export file goes as it is; the server checks it before anything else. */
export function previewImport(
  mode: ImportMode,
  fileText: string,
  signal?: AbortSignal,
): Promise<ImportPreview> {
  return request<ImportPreview>(`/import/preview?mode=${mode}`, {
    method: "POST",
    body: fileText,
    signal,
  });
}

export function runImport(
  mode: ImportMode,
  token: string,
  fileText: string,
): Promise<ImportResult> {
  const params = new URLSearchParams({ mode, token });
  return request<ImportResult>(`/import?${params}`, {
    method: "POST",
    body: fileText,
  });
}
