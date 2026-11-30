import { cardMenu, daysAfter, today } from "./helpers";
import { test, expect } from "./fixtures";
import { API_URL } from "./environment";
import type { APIRequestContext } from "@playwright/test";

type Todo = {
  id: number;
  scheduledDate: string | null;
  postponed: { count: number } | null;
};

const read = async (request: APIRequestContext, id: number) =>
  (await (await request.get(`${API_URL}/todos/${id}`)).json()) as Todo;

/**
 * A quest put off on the three days before today: planned three days ago,
 * then moved on day by day (PATCH, which may set a past day) to today.
 */
async function putOffThreeTimes(
  request: APIRequestContext,
  title: string,
  date: string,
): Promise<number> {
  const created = await request.post(`${API_URL}/todos`, {
    data: { title, scheduledDate: daysAfter(date, -3) },
  });
  expect(created.status()).toBe(201);
  const { id } = (await created.json()) as Todo;
  for (const days of [-2, -1, 0]) {
    const moved = await request.patch(`${API_URL}/todos/${id}`, {
      data: { scheduledDate: daysAfter(date, days) },
    });
    expect(moved.ok()).toBeTruthy();
  }
  expect((await read(request, id)).postponed?.count).toBe(3);
  return id;
}

test("Heute: an often postponed quest shows it, asks before Morgen and helps to start with 5 minutes", async ({
  page,
  request,
}) => {
  const date = await today(request);
  const id = await putOffThreeTimes(request, "Steuer sortieren", date);
  await page.goto("/");
  await expect(page.locator("#focus-title")).toHaveText("Steuer sortieren");
  await expect(page.getByText("zum 3. Mal verschoben")).toBeVisible();

  await cardMenu(page, "Steuer sortieren", "Steuer sortieren auf morgen");
  const question = page.getByRole("dialog", {
    name: "„Steuer sortieren“ zum 4. Mal verschieben?",
  });
  await expect(question).toBeVisible();
  // The very first question also offers to stop asking.
  await expect(
    question.getByRole("button", { name: "Nicht mehr nachfragen" }),
  ).toBeVisible();

  await question.getByRole("button", { name: "Ja, heute machen" }).click();
  const reasons = page.getByRole("dialog", {
    name: "Was hat dich bisher abgehalten?",
  });
  await expect(reasons).toBeVisible();
  await reasons.getByRole("button", { name: "Keine Lust" }).click();
  await reasons.getByRole("button", { name: "Nur 5 Minuten" }).click();
  await expect(page.getByRole("dialog")).toHaveCount(0);

  // The stopwatch runs with a Soll of 5 minutes; the quest stays on today.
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
  expect((await read(request, id)).scheduledDate).toBe(date);
});

test("Heute: „Trotzdem auf morgen“ moves it on after all", async ({
  page,
  request,
}) => {
  const date = await today(request);
  const id = await putOffThreeTimes(request, "Ablage", date);
  await page.goto("/");
  await expect(page.locator("#focus-title")).toHaveText("Ablage");

  await cardMenu(page, "Ablage", "Ablage auf morgen");
  const question = page.getByRole("dialog", {
    name: "„Ablage“ zum 4. Mal verschieben?",
  });
  await question.getByRole("button", { name: "Trotzdem auf morgen" }).click();
  await expect(page.getByRole("dialog")).toHaveCount(0);
  await expect
    .poll(async () => (await read(request, id)).scheduledDate)
    .toBe(daysAfter(date, 1));
});
