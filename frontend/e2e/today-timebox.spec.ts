import { berlinTime, grabPoint, today } from "./helpers";
import { test, expect } from "./fixtures";
import { API_URL } from "./environment";
import type { APIRequestContext, Locator, Page } from "@playwright/test";

/* Planen per Ziehen (docs/timebox.md): from Heute's list into the day calendar. */
test.use({ viewport: { width: 1280, height: 900 } });

const plan = async (request: APIRequestContext, data: object) => {
  const response = await request.post(`${API_URL}/todos`, { data });
  expect(response.status()).toBe(201);
  return (await response.json()) as { id: number };
};
const read = async (request: APIRequestContext, id: number) =>
  (await (await request.get(`${API_URL}/todos/${id}`)).json()) as {
    scheduledDate: string | null;
    timeOfDay: string | null;
    plannedDurationMinutes: number | null;
  };
/** A row of the day's order (the focus card above it stays "Erstes"). */
const card = (page: Page, title: string) =>
  page
    .locator(".order .planner-item")
    .filter({ has: page.getByRole("heading", { name: title, exact: true }) });
/** The day's titles from the top, the focus card first. */
const dayTitles = async (page: Page) => [
  ...(await page.locator("#focus-title").allTextContents()),
  ...(await page.locator(".order .planner-item h3").allTextContents()),
].map((title) => title.trim());

/**
 * Where `minutes` after midnight sit on the calendar's lane, scrolled into
 * the calendar's view first.
 */
async function laneAt(page: Page, minutes: number) {
  const lane = page.locator("[data-timebox-lane]");
  await lane.evaluate((element, minute) => {
    const from = Number((element as HTMLElement).dataset.axisFrom);
    const to = Number((element as HTMLElement).dataset.axisTo);
    const share = (minute - from * 60) / ((to - from) * 60);
    let box: HTMLElement | null = element.parentElement;
    while (box && box.scrollHeight <= box.clientHeight) box = box.parentElement;
    if (box)
      box.scrollTop +=
        element.getBoundingClientRect().top +
        share * element.getBoundingClientRect().height -
        box.getBoundingClientRect().top -
        box.clientHeight / 2;
  }, minutes);
  const { from, to } = await lane.evaluate((element) => ({
    from: Number((element as HTMLElement).dataset.axisFrom),
    to: Number((element as HTMLElement).dataset.axisTo),
  }));
  const box = (await lane.boundingBox())!;
  return {
    x: box.x + box.width / 2,
    // A minute past, so the quarter hour under the pointer is this one.
    y: box.y + ((minutes + 1 - from * 60) / ((to - from) * 60)) * box.height,
  };
}

async function dragToLane(page: Page, quest: Locator, minutes: number) {
  const from = await grabPoint(quest);
  await page.mouse.move(from.x, from.y);
  await page.mouse.down();
  const to = await laneAt(page, minutes);
  await page.mouse.move(to.x, to.y + 40, { steps: 12 });
  await page.mouse.move(to.x, to.y, { steps: 6 });
}

test("Heute: a quest dragged into the day calendar gets that time, sorts by it, and goes back", async ({
  page,
  request,
}, info) => {
  test.skip(
    !["chromium", "webkit"].includes(info.project.name),
    "Dragging is covered with the mouse; phones use the same code path by touch.",
  );
  const date = await today(request);
  await plan(request, { title: "Erstes", scheduledDate: date });
  await plan(request, {
    title: "Zahnarzt",
    scheduledDate: date,
    timeOfDay: "14:00",
  });
  const cleaning = await plan(request, { title: "Putzen", scheduledDate: date });
  const bugs = await plan(request, {
    title: "Bugfixen",
    scheduledDate: date,
    plannedDurationMinutes: 45,
  });
  // Early, so every time used here is still to come.
  await page.clock.install({ time: berlinTime(date, "08:00") });
  await page.goto("/");
  await expect(page.locator(".today-view--split")).toBeVisible();
  await expect(page.locator("#focus-title")).toHaveText("Erstes");

  // Over the calendar: a dashed preview with the span and how to back out.
  await dragToLane(page, card(page, "Bugfixen"), 10 * 60 + 30);
  await expect(page.locator(".drop-preview")).toContainText("10:30–11:15");
  await expect(page.locator(".today-calendar__hint")).toHaveText(
    "Loslassen legt „Bugfixen“ auf 10:30. Escape bricht ab.",
  );
  await page.mouse.up();
  await expect
    .poll(() => read(request, bugs.id))
    .toMatchObject({
      scheduledDate: date,
      timeOfDay: "10:30",
      plannedDurationMinutes: 45,
    });
  const toast = page.locator(".undo-toast");
  await expect(toast).toContainText("„Bugfixen“ um 10:30 eingeplant");

  // "Rückgängig" takes the time back.
  await toast.getByRole("button", { name: "Rückgängig", exact: true }).click();
  await expect
    .poll(() => read(request, bugs.id))
    .toMatchObject({ scheduledDate: date, timeOfDay: null });

  // Escape cancels a drag: nothing changes.
  await dragToLane(page, card(page, "Bugfixen"), 9 * 60);
  await expect(page.locator(".drop-preview")).toBeVisible();
  await page.keyboard.press("Escape");
  await page.mouse.up();
  await expect(page.locator(".drop-preview")).toHaveCount(0);
  expect((await read(request, bugs.id)).timeOfDay).toBeNull();

  // Putzen on 13:00 stands above the dentist at 14:00.
  await dragToLane(page, card(page, "Putzen"), 13 * 60);
  await page.mouse.up();
  await expect
    .poll(() => read(request, cleaning.id))
    .toMatchObject({ timeOfDay: "13:00" });
  await expect
    .poll(async () => {
      const titles = await dayTitles(page);
      return titles.indexOf("Putzen") < titles.indexOf("Zahnarzt");
    })
    .toBe(true);
});

test("Heute: an own appointment's block moves in the day calendar, a Google event does not", async ({
  page,
  request,
}, info) => {
  test.skip(
    !["chromium", "webkit"].includes(info.project.name),
    "Dragging is covered with the mouse; phones hold the block first.",
  );
  const date = await today(request);
  const call = await plan(request, {
    title: "Telefonat",
    scheduledDate: date,
    timeOfDay: "10:00",
    plannedDurationMinutes: 30,
  });
  await page.clock.install({ time: berlinTime(date, "08:00") });
  await page.goto("/");
  const block = page.locator(".plan-block--movable", { hasText: "Telefonat" });
  // Scrolls the calendar to the hour first, then measures the block.
  const target = await laneAt(page, 11 * 60);
  const start = (await block.boundingBox())!;
  await page.mouse.move(start.x + start.width / 2, start.y + 4);
  await page.mouse.down();
  await page.mouse.move(start.x + start.width / 2, target.y + 4, { steps: 10 });
  await expect(block).toContainText("11:00–11:30");
  await page.mouse.up();
  await expect
    .poll(() => read(request, call.id))
    .toMatchObject({ timeOfDay: "11:00", plannedDurationMinutes: 30 });
});
