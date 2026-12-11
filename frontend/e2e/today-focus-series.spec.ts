import { today } from "./helpers";
import { test, expect } from "./fixtures";
import { API_URL } from "./environment";
import type { APIRequestContext, Locator, Page } from "@playwright/test";

const plan = async (request: APIRequestContext, data: object) => {
  const response = await request.post(`${API_URL}/todos`, { data });
  expect(response.status()).toBe(201);
  return (await response.json()) as { id: number };
};
/** Titles of the day's order as shown: the focus card first, then the rows. */
const shownOrder = async (page: Page) => [
  await page.locator("#focus-title").innerText(),
  ...(await page.locator(".order .planner-item h3").allInnerTexts()),
];
/** The order the server has stored, by title. */
const storedOrder = async (request: APIRequestContext) =>
  (
    (await (await request.get(`${API_URL}/day-planner/today`)).json()) as {
      items: { title: string }[];
    }
  ).items.map(({ title }) => title);
/** A row of the day's order, by its title. */
const card = (page: Page, title: string) =>
  page
    .locator(".order .planner-item")
    .filter({ has: page.getByRole("heading", { name: title, exact: true }) });
const stopwatch = (page: Page, name: string) =>
  page.getByRole("button", { name, exact: true });

/** Drags the focus card by its title's right end onto the lower part of `onto`. */
async function dragFocusBelow(page: Page, onto: Locator): Promise<void> {
  const title = (await page.locator("#focus-title").boundingBox())!;
  const target = (await onto.boundingBox())!;
  await page.mouse.move(title.x + title.width - 6, title.y + title.height / 2);
  await page.mouse.down();
  await page.mouse.move(target.x + target.width / 2, target.y + 8, {
    steps: 12,
  });
  await page.mouse.move(
    target.x + target.width / 2,
    target.y + target.height - 4,
    { steps: 6 },
  );
  await page.mouse.up();
}

test("Heute: a quest whose stopwatch was started and paused can be dragged down, and stays there", async ({
  page,
  request,
}, info) => {
  test.skip(info.project.name !== "chromium", "Mouse drag");
  const date = await today(request);
  for (const title of ["Erstes", "Zweites", "Drittes"])
    await plan(request, { title, scheduledDate: date });
  await page.goto("/");
  await expect(page.locator("#focus-title")).toHaveText("Erstes");

  // Started on its row, "Zweites" comes up as the focus card once.
  await stopwatch(page, "Stoppuhr für Zweites starten").click();
  await expect(page.locator("#focus-title")).toHaveText("Zweites");
  await expect
    .poll(() => storedOrder(request))
    .toEqual(["Zweites", "Erstes", "Drittes"]);
  await stopwatch(page, "Stoppuhr für Zweites läuft, pausieren").click();
  await expect(
    stopwatch(page, "Stoppuhr für Zweites fortsetzen"),
  ).toBeVisible();

  // Paused, it does not hold the top: sorted below "Erstes", it stays there.
  await dragFocusBelow(page, card(page, "Erstes"));
  await expect(page.locator("#focus-title")).toHaveText("Erstes");
  await expect
    .poll(() => storedOrder(request))
    .toEqual(["Erstes", "Zweites", "Drittes"]);

  await page.reload();
  await expect(page.locator("#focus-title")).toHaveText("Erstes");
  expect(await shownOrder(page)).toEqual(["Erstes", "Zweites", "Drittes"]);
  // The paused stopwatch waits at its quest.
  await expect(
    card(page, "Zweites").getByRole("button", {
      name: "Stoppuhr für Zweites fortsetzen",
      exact: true,
    }),
  ).toBeVisible();
});

test("Heute: the quests of a Questreihe stand indented under their quest", async ({
  page,
  request,
}) => {
  const date = await today(request);
  const campaign = await plan(request, { title: "Neue Wohnung", color: "berry" });
  await plan(request, { title: "Einkaufen", scheduledDate: date });
  const move = await plan(request, {
    title: "Umzug",
    parentId: campaign.id,
    scheduledDate: date,
  });
  for (const title of ["Kisten packen", "Putzen"])
    await plan(request, { title, parentId: move.id, scheduledDate: date });
  await plan(request, { title: "Lesen", scheduledDate: date });
  await page.goto("/");
  await expect(page.locator("#focus-title")).toHaveText("Einkaufen");
  expect(await shownOrder(page)).toEqual([
    "Einkaufen",
    "Umzug",
    "Kisten packen",
    "Putzen",
    "Lesen",
  ]);

  const left = async (title: string) =>
    (await card(page, title).boundingBox())!.x;
  const parent = await left("Umzug");
  for (const title of ["Kisten packen", "Putzen"]) {
    await expect(card(page, title)).toHaveClass(/day-rows__chained/);
    expect(await left(title)).toBeGreaterThan(parent);
  }
  await expect(card(page, "Umzug")).not.toHaveClass(/day-rows__chained/);
  await expect(card(page, "Lesen")).not.toHaveClass(/day-rows__chained/);
  expect(await left("Lesen")).toBe(parent);
});
