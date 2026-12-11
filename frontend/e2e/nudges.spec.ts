import { today } from "./helpers";
import { test, expect } from "./fixtures";
import { API_URL } from "./environment";
import type { APIRequestContext } from "@playwright/test";

type NudgeState = { dayOff: boolean; active: boolean };
type NudgeSettings = {
  workHours: { weekday: string; from: string; to: string }[];
  nudgeHours: { weekday: string; from: string; to: string }[] | null;
  enabled: boolean;
};

const nudgeState = async (request: APIRequestContext) =>
  (await (await request.get(`${API_URL}/nudges/state`)).json()) as NudgeState;
const nudgeSettings = async (request: APIRequestContext) =>
  (await (
    await request.get(`${API_URL}/nudge-settings`)
  ).json()) as NudgeSettings;

test("Einstellungen: own reminder hours switch the nudges on, Arbeitszeit übernehmen follows the Arbeitszeit again", async ({
  page,
  request,
}) => {
  const workPlan = await request.put(`${API_URL}/work-plan`, {
    data: {
      workHours: [{ weekday: "tuesday", from: "08:00", to: "12:00" }],
      workGoals: [{ weekday: "tuesday", minutes: 240, custom: false }],
    },
  });
  expect(workPlan.ok()).toBe(true);

  // The old address still leads to the reminders, now in the group Fokus.
  await page.goto("/#/einstellungen?abschnitt=ablenkung");
  const section = page.locator("#abschnitt-ablenkung");
  await expect(
    section.getByRole("heading", { name: "Erinnerungen bei Ablenkung" }),
  ).toBeVisible();
  // Without own hours they follow the Arbeitszeit.
  await expect(section.getByRole("combobox", { name: "Dienstag von" })).toHaveValue(
    "08:00",
  );
  const follow = section.getByRole("button", { name: "Arbeitszeit übernehmen" });
  await expect(follow).toHaveCount(0);

  const mondayFrom = section.getByRole("combobox", { name: "Montag von" });
  await mondayFrom.fill("09:00");
  await mondayFrom.press("Enter");
  await expect(section.getByRole("combobox", { name: "Montag bis" })).toHaveValue(
    "17:00",
  );
  await expect
    .poll(async () => (await nudgeSettings(request)).nudgeHours)
    .toEqual([
      { weekday: "monday", from: "09:00", to: "17:00" },
      { weekday: "tuesday", from: "08:00", to: "12:00" },
    ]);
  // The Arbeitszeit itself stays as it was.
  expect((await nudgeSettings(request)).workHours).toEqual([
    { weekday: "tuesday", from: "08:00", to: "12:00" },
  ]);
  await expect(
    section.getByRole("switch", { name: "Erinnerungen bei Ablenkung" }),
  ).toHaveAttribute("aria-checked", "true");

  await follow.click();
  await expect
    .poll(async () => (await nudgeSettings(request)).nudgeHours)
    .toBeNull();
  await expect(mondayFrom).toHaveValue("");
  await expect(follow).toHaveCount(0);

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
