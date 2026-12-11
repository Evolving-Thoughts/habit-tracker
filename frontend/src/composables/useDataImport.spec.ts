import { flushPromises } from "@vue/test-utils";
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { ImportPreview } from "../types/data-export";

const api = vi.hoisted(() => ({
  previewImport: vi.fn(),
  runImport: vi.fn(),
}));
vi.mock("../api/data-export.api", () => api);
const sync = vi.hoisted(() => ({ notifyDataChanged: vi.fn() }));
vi.mock("./data-sync", () => sync);

import { fileProblem, useDataImport } from "./useDataImport";

const OWN = JSON.stringify({
  format: "habit-tracker-export",
  formatVersion: 3,
  exportedAt: "2026-12-01T10:00:00.000Z",
  data: {},
});
const fileOf = (text: string, name = "sicherung.json") =>
  new File([text], name, { type: "application/json" });
const preview = (mode: "merge" | "replace", refusal: string | null = null) =>
  ({
    mode,
    token: "t".repeat(64),
    exportedAt: "2026-12-01T10:00:00.000Z",
    kinds: [
      { kind: "todos", incoming: 2, added: 1, present: 1, left: 0, current: 5 },
    ],
    refusal,
  }) satisfies ImportPreview;

beforeEach(() => {
  vi.resetAllMocks();
});

describe("fileProblem", () => {
  it("passes an own export and names every other file", () => {
    expect(fileProblem(OWN)).toBeNull();
    expect(fileProblem(OWN.replace('"formatVersion":3', '"formatVersion":1'))).toBeNull();
    expect(fileProblem(OWN.replace('"formatVersion":3', '"formatVersion":2'))).toBeNull();
    expect(fileProblem("{kaputt")).toContain("kein gültiges JSON");
    expect(fileProblem('{"tasks":[]}')).toContain("keine Sicherung aus dieser App");
    expect(
      fileProblem(JSON.stringify({ format: "habit-tracker-export", formatVersion: 4 })),
    ).toContain("Formatversion 4");
  });
});

describe("useDataImport", () => {
  it("reads the file, previews it and imports exactly the previewed file", async () => {
    api.previewImport.mockResolvedValue(preview("merge"));
    api.runImport.mockResolvedValue({ mode: "merge", kinds: preview("merge").kinds });
    const flow = useDataImport();

    await flow.choose(fileOf(OWN));
    expect(flow.state.value).toMatchObject({ step: "preview", mode: "merge" });
    expect(flow.dialogOpen.value).toBe(true);
    expect(api.previewImport).toHaveBeenCalledWith("merge", OWN, expect.any(AbortSignal));

    await flow.confirm();
    expect(api.runImport).toHaveBeenCalledWith("merge", "t".repeat(64), OWN);
    expect(flow.state.value.step).toBe("done");
    expect(sync.notifyDataChanged).toHaveBeenCalledOnce();
  });

  it("stops at a foreign file without asking the server", async () => {
    const flow = useDataImport();
    await flow.choose(fileOf('{"tasks":[]}'));
    expect(flow.state.value).toMatchObject({ step: "invalid", fileName: "sicherung.json" });
    expect(api.previewImport).not.toHaveBeenCalled();
    expect(flow.dialogOpen.value).toBe(false);
  });

  it("previews again for the other mode, and only the newest preview lands", async () => {
    let resolveFirst!: (value: ImportPreview) => void;
    api.previewImport
      .mockImplementationOnce(() => new Promise((resolve) => (resolveFirst = resolve)))
      .mockResolvedValueOnce(preview("replace"));
    const flow = useDataImport();
    const choosing = flow.choose(fileOf(OWN));
    await flushPromises();
    flow.setMode("replace");
    await flushPromises();
    resolveFirst(preview("merge"));
    await choosing;
    expect(flow.state.value).toMatchObject({
      step: "preview",
      mode: "replace",
      preview: { mode: "replace" },
    });
  });

  it("does not import while the server refuses to replace", async () => {
    api.previewImport.mockResolvedValue(preview("replace", "Beende zuerst die Stoppuhr."));
    const flow = useDataImport();
    await flow.choose(fileOf(OWN), "replace");
    await flow.confirm();
    expect(api.runImport).not.toHaveBeenCalled();
  });

  it("keeps file and preview after a failed import, with the error", async () => {
    api.previewImport.mockResolvedValue(preview("merge"));
    api.runImport.mockRejectedValue(new Error("Es wurde nichts geändert."));
    const flow = useDataImport();
    await flow.choose(fileOf(OWN));
    await flow.confirm();
    expect(flow.state.value).toMatchObject({
      step: "failed",
      message: "Es wurde nichts geändert.",
      preview: { token: "t".repeat(64) },
      text: OWN,
    });
    expect(sync.notifyDataChanged).not.toHaveBeenCalled();
    // Another try from the same state.
    api.runImport.mockResolvedValue({ mode: "merge", kinds: [] });
    await flow.confirm();
    expect(flow.state.value.step).toBe("done");
  });

  it("refuses a file over 20 MB before reading it", async () => {
    const flow = useDataImport();
    const big = fileOf("x");
    Object.defineProperty(big, "size", { value: 21 * 1024 * 1024 });
    await flow.choose(big);
    expect(flow.state.value).toMatchObject({ step: "invalid" });
    expect((flow.state.value as { message: string }).message).toContain("20 MB");
  });
});
