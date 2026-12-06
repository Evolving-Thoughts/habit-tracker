import { readFile } from "node:fs/promises";
import { test, expect } from "./fixtures";
import { API_URL } from "./environment";

test("Meine Daten: export the account, then import it again with a preview", async ({
  page,
  request,
}) => {
  const created = await request.post(`${API_URL}/todos`, {
    data: { title: "Steuer sortieren" },
  });
  expect(created.status()).toBe(201);

  await page.goto("/#/einstellungen?abschnitt=meine-daten");
  const section = page.locator("#abschnitt-meine-daten");
  await expect(
    section.getByRole("heading", { name: "Meine Daten" }),
  ).toBeVisible();

  const downloading = page.waitForEvent("download");
  await section
    .getByRole("button", { name: "Alles exportieren (JSON)" })
    .click();
  const download = await downloading;
  expect(download.suggestedFilename()).toMatch(
    /^habit-tracker-\d{4}-\d{2}-\d{2}\.json$/,
  );
  const text = await readFile(await download.path(), "utf8");
  expect(JSON.parse(text)).toMatchObject({
    format: "habit-tracker-export",
    formatVersion: 1,
  });

  // The own file again: Ergänzen finds everything already there.
  await page
    .locator('[data-test="import-file"]')
    .setInputFiles({
      name: "sicherung.json",
      mimeType: "application/json",
      buffer: Buffer.from(text),
    });
  const dialog = page.getByRole("dialog", { name: "Daten importieren" });
  await expect(dialog).toBeVisible();
  await expect(
    dialog.getByText("Quests und Kampagnen", { exact: true }),
  ).toBeVisible();
  await expect(dialog.getByText("0 neu · 1 schon vorhanden")).toBeVisible();
  await expect(dialog.getByRole("button", { name: "Ergänzen" })).toBeDisabled();

  // Alles ersetzen: what is there now against what comes, behind a red step.
  await dialog.getByText("Alles ersetzen", { exact: true }).click();
  await expect(dialog.getByText("jetzt 1 · danach 1")).toBeVisible();
  await dialog.getByRole("button", { name: "Ja, alles ersetzen" }).click();
  await expect(dialog).toBeHidden();
  await expect(section.getByText(/^Ersetzt\./)).toBeVisible();

  const todos = (await (
    await request.get(`${API_URL}/export`)
  ).json()) as { data: { todos: { title: string }[] } };
  expect(todos.data.todos.map((todo) => todo.title)).toEqual([
    "Steuer sortieren",
  ]);

  // A file of another kind never reaches the dialog.
  await page.locator('[data-test="import-file"]').setInputFiles({
    name: "fremd.json",
    mimeType: "application/json",
    buffer: Buffer.from('{"tasks":[]}'),
  });
  await expect(section.getByRole("alert")).toContainText(
    "keine Sicherung aus dieser App",
  );
});
