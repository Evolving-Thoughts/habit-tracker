import { today } from "./helpers";
import { test, expect } from "./fixtures";
import { API_URL } from "./environment";
import type { APIRequestContext } from "@playwright/test";
import type { TimerResponse } from "../src/api/timers.api";

const plan = async (request: APIRequestContext, data: object) => {
  const response = await request.post(`${API_URL}/todos`, { data });
  expect(response.status()).toBe(201);
  return (await response.json()) as { id: number };
};
const timer = async (request: APIRequestContext) =>
  (
    (await (
      await request.get(`${API_URL}/timers/current`)
    ).json()) as TimerResponse
  ).timer;

test("Fokus-Modus: one quest in view, stopwatch on from the logged time, done brings the next", async ({
  page,
  request,
}) => {
  const date = await today(request);
  const campaign = await plan(request, {
    title: "Buch schreiben",
    why: "Mein Wissen weitergeben",
  });
  // No planned duration: the stopwatch runs without a target.
  const chapter = await plan(request, {
    title: "Kapitel schreiben",
    parentId: campaign.id,
    scheduledDate: date,
  });
  await plan(request, { title: "Einkaufen", scheduledDate: date });
  // Twenty minutes worked on it before: the stopwatch counts on from there.
  const logged = 20 * 60_000;
  const end = Date.now() - 60_000;
  expect(
    (
      await request.post(`${API_URL}/work-logs`, {
        data: {
          kind: "todo",
          targetId: chapter.id,
          startedAt: new Date(end - logged).toISOString(),
          endedAt: new Date(end).toISOString(),
        },
      })
    ).status(),
  ).toBe(201);

  await page.goto("/");
  await page.getByRole("link", { name: "Fokus-Modus", exact: true }).click();
  await expect(page).toHaveURL(/#\/fokus$/);
  await expect(page).toHaveTitle("Fokus · Habit Tracker");
  // The view stands alone: no navigation, no timer bar.
  await expect(page.getByRole("navigation")).toHaveCount(0);

  const heading = page.getByRole("heading", { level: 1 });
  const stopwatch = page.getByRole("timer", { name: "Gearbeitete Zeit" });
  await expect(heading).toHaveText("Kapitel schreiben");
  await expect(page.getByText("Buch schreiben", { exact: true })).toBeVisible();
  await expect(page.getByText("Mein Wissen weitergeben")).toBeVisible();
  await expect(stopwatch).toHaveText("00:00");
  // What comes after it is not previewed.
  await expect(page.getByText("Einkaufen")).toHaveCount(0);

  await page.getByRole("button", { name: "Starten", exact: true }).click();
  await expect(page.getByText("Läuft", { exact: true })).toBeVisible();
  await expect(stopwatch).toHaveText(/^20:\d\d$/);
  await expect(page.getByRole("complementary")).toHaveCount(0);
  expect(await timer(request)).toMatchObject({
    state: "running",
    title: "Kapitel schreiben",
    targetMinutes: null,
  });

  await page.getByRole("button", { name: "Pausieren", exact: true }).click();
  await expect(page.getByText("Pausiert", { exact: true })).toBeVisible();
  // Paused within seconds: the stretch stays in view, it does not jump back.
  // The label shows at once; the server has it once its write is through.
  await expect.poll(async () => (await timer(request))?.state).toBe("paused");
  const paused = await timer(request);
  expect(paused!.elapsedMilliseconds).toBeGreaterThan(logged);
  expect(paused!.elapsedMilliseconds).toBeLessThan(logged + 60_000);
  await expect(stopwatch).toHaveText(/^20:\d\d$/);

  await page
    .getByRole("button", { name: "Kapitel schreiben erledigen", exact: true })
    .click();
  await expect(heading).toHaveText("Einkaufen");
  await expect(stopwatch).toHaveText("00:00");
  expect(await timer(request)).toBeNull();

  await page
    .getByRole("button", { name: "Einkaufen erledigen", exact: true })
    .click();
  await expect(heading).toHaveText("Alles erledigt");
  await page.getByRole("link", { name: "Zurück zu Heute" }).click();
  await expect(page).toHaveURL(/#\/heute$/);
  await expect(page.getByRole("navigation")).toBeVisible();
});

test("Fokus-Modus: 'Später' puts a quest behind the rest; keys start it and lead back", async ({
  page,
  request,
}) => {
  const date = await today(request);
  for (const title of ["Erstes", "Zweites", "Drittes"])
    await plan(request, { title, scheduledDate: date });
  await page.goto("/#/fokus");
  const heading = page.getByRole("heading", { level: 1 });
  await expect(heading).toHaveText("Erstes");

  await page.getByRole("button", { name: "Später", exact: true }).click();
  // Shown at once; the server has the new order once its write is through.
  await expect(heading).toHaveText("Zweites");
  const order = async () =>
    (
      (await (await request.get(`${API_URL}/day-planner/today`)).json()) as {
        items: { title: string }[];
      }
    ).items.map(({ title }) => title);
  await expect.poll(order).toEqual(["Zweites", "Drittes", "Erstes"]);

  // Space starts the stopwatch when no control has the focus, once the
  // write of the order is through (the buttons are free again).
  await expect(
    page.getByRole("button", { name: "Später", exact: true }),
  ).toBeEnabled();
  await page.locator("main").focus();
  await page.keyboard.press("Space");
  await expect(page.getByText("Läuft", { exact: true })).toBeVisible();
  // Shown at once; the server has it once the start is written.
  await expect
    .poll(async () => (await timer(request))?.title)
    .toBe("Zweites");

  await page.keyboard.press("Escape");
  await expect(page).toHaveURL(/#\/heute$/);
  // Back in the app, the running stopwatch shows in the bar again.
  await expect(
    page.getByRole("complementary", { name: "Aktuelle Stoppuhr" }),
  ).toContainText("Zweites");
});
