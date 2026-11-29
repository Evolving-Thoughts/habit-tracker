import { test, expect } from "./fixtures";
import { daysAfter, today, visit } from "./helpers";
import { API_URL } from "./environment";
import type { APIRequestContext } from "@playwright/test";

type Habit = {
  id: number;
  progressMode: string;
  streakLevel: string;
  progressHistory: { level: string; reason: string }[];
};

const read = async (request: APIRequestContext, id: number) =>
  (await (await request.get(`${API_URL}/habits/${id}`)).json()) as Habit;

test("Dailies: Fortschritt auf Locker, eine neue Serie auf Streng und eine Auszeit ab morgen", async ({
  page,
  request,
}) => {
  const date = await today(request);
  const created = await request.post(`${API_URL}/habits`, {
    data: {
      title: "Lesen",
      schedule: {
        type: "interval",
        intervalDays: 1,
        missedOccurrencePolicy: "skip",
      },
    },
  });
  expect(created.status()).toBe(201);
  const { id } = (await created.json()) as Habit;

  await visit(page, "Dailies");
  const openProgress = async () => {
    await page
      .getByRole("button", { name: "Lesen bearbeiten", exact: true })
      .click();
    const dialog = page.getByRole("dialog");
    const toggle = dialog.getByRole("button", { name: /^Fortschritt/ });
    await expect(toggle).toContainText("Serie ·");
    await toggle.click();
    return dialog;
  };

  // Down to Locker: whole weeks, one miss a week.
  let dialog = await openProgress();
  await expect(dialog.locator("[data-level='strict'] input")).toBeDisabled();
  await dialog.locator("[data-level='easy'] input").check();
  await dialog.getByRole("button", { name: "Speichern", exact: true }).click();
  await expect(dialog).not.toBeVisible();
  await expect.poll(async () => (await read(request, id)).streakLevel).toBe("easy");

  // Back up only as a new Streng series.
  dialog = await openProgress();
  await expect(dialog.locator("[data-level='normal'] input")).toBeDisabled();
  await dialog.getByRole("button", { name: "Neue Serie auf Streng beginnen …" }).click();
  await expect(dialog.getByText("Sie fängt bei 0")).toBeVisible();
  await dialog.getByRole("button", { name: "Speichern", exact: true }).click();
  await expect(dialog).not.toBeVisible();
  await expect
    .poll(async () => (await read(request, id)).progressHistory.at(-1))
    .toMatchObject({ level: "strict", reason: "new_strict_series" });
  await expect(page.locator(`[data-habit-id="${id}"]`)).toContainText(
    "neue Serie auf Streng",
  );

  // An Auszeit: on Streng only from tomorrow.
  await page.getByRole("button", { name: "Auszeit eintragen", exact: true }).click();
  const away = page.getByRole("dialog", { name: "Auszeit eintragen" });
  await expect(away.getByText("Streng: Auszeit nur ab morgen")).toBeVisible();
  await away.locator("[name='absenceFrom']").fill(daysAfter(date, 1));
  await away.locator("[name='absenceTo']").fill(daysAfter(date, 3));
  await away.getByRole("button", { name: "Auszeit eintragen", exact: true }).click();
  await expect(away).not.toBeVisible();
  await expect
    .poll(async () => (await request.get(`${API_URL}/absences`)).json())
    .toEqual([
      expect.objectContaining({
        from: daysAfter(date, 1),
        to: daysAfter(date, 3),
        habitIds: [id],
      }),
    ]);
  await expect(page.getByText("Auszeit eingetragen.")).toBeVisible();
});
