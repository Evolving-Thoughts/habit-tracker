import { today } from "./helpers";
import { test, expect } from "./fixtures";
import { API_URL } from "./environment";
import type { APIRequestContext } from "@playwright/test";

type NudgeState = { dayOff: boolean; active: boolean };
type NudgeSettings = {
  workHours: { weekday: string; from: string; to: string }[];
  enabled: boolean;
};

const nudgeState = async (request: APIRequestContext) =>
  (await (await request.get(`${API_URL}/nudges/state`)).json()) as NudgeState;
const nudgeSettings = async (request: APIRequestContext) =>
  (await (
    await request.get(`${API_URL}/nudge-settings`)
  ).json()) as NudgeSettings;

test("Einstellungen: Arbeitszeiten switch the nudges on", async ({
  page,
  request,
}) => {
  await page.goto("/#/einstellungen?abschnitt=ablenkung");
  const section = page.locator("#abschnitt-ablenkung");
  await expect(
    section.getByRole("heading", { name: "Erinnerungen bei Ablenkung" }),
  ).toBeVisible();
  await expect(section.getByRole("switch")).toHaveCount(0);

  await section.getByRole("checkbox", { name: "Montag" }).check();
  await expect(section.getByLabel("Montag ab")).toHaveValue("09:00");
  await expect(
    section.getByRole("switch", { name: "Erinnerungen bei Ablenkung" }),
  ).toHaveAttribute("aria-checked", "true");
  await expect
    .poll(async () => (await nudgeSettings(request)).workHours)
    .toEqual([{ weekday: "monday", from: "09:00", to: "17:00" }]);

  await section.getByRole("switch").click();
  await expect
    .poll(async () => (await nudgeSettings(request)).enabled)
    .toBe(false);
});

test("Heute frei: the question offers 5 minutes at the focus quest", async ({
  page,
  request,
}) => {
  const date = await today(request);
  const created = await request.post(`${API_URL}/todos`, {
    data: { title: "Steuer sortieren", scheduledDate: date },
  });
  expect(created.status()).toBe(201);
  const { id } = (await created.json()) as { id: number };

  await page.goto("/#/heute?frage=heute-frei");
  const question = page.getByRole("dialog", { name: "Heute frei nehmen?" });
  await expect(question).toBeVisible();
  await expect(question).toContainText(
    "Dann reichen oft 5 Minuten an „Steuer sortieren“, um reinzukommen.",
  );
  await question.getByRole("button", { name: "Doch 5 Minuten" }).click();
  await expect(page.getByRole("dialog")).toHaveCount(0);
  await expect
    .poll(
      async () =>
        (
          (await (await request.get(`${API_URL}/timers/current`)).json()) as {
            timer: { targetId: number; targetMinutes: number } | null;
          }
        ).timer,
    )
    .toMatchObject({ targetId: id, targetMinutes: 5 });
  expect((await nudgeState(request)).dayOff).toBe(false);

  await page.goto("/#/heute?frage=heute-frei");
  await page
    .getByRole("dialog", { name: "Heute frei nehmen?" })
    .getByRole("button", { name: "Ja, heute frei" })
    .click();
  await expect(page.getByRole("dialog")).toHaveCount(0);
  await expect.poll(async () => (await nudgeState(request)).dayOff).toBe(true);
});
