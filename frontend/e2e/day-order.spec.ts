import {
  berlinTime,
  cardMenu,
  dragCard,
  fieldDate,
  openView,
  today,
  daysAfter,
} from "./helpers";
import { test, expect } from "./fixtures";
import { API_URL } from "./environment";
import type { APIRequestContext, Page } from "@playwright/test";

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
const menuButton = (page: Page, title: string) =>
  page.getByRole("button", { name: `Aktionen für ${title}`, exact: true });

test("Heute: sort the day with Nach oben in the menu; the head becomes the focus and it persists", async ({
  page,
  request,
}) => {
  const date = await today(request);
  for (const title of ["Erstes", "Zweites", "Drittes"])
    await plan(request, { title, scheduledDate: date });
  await page.goto("/");
  await expect(page.locator("#focus-title")).toHaveText("Erstes");
  expect(await shownOrder(page)).toEqual(["Erstes", "Zweites", "Drittes"]);

  await cardMenu(page, "Drittes", "Drittes nach oben");
  await expect(
    page.getByRole("status").filter({ hasText: "Drittes" }),
  ).toHaveText("„Drittes“ steht jetzt an Stelle 2 von 3.");
  // The keyboard stays on the moved card's menu button.
  await expect(menuButton(page, "Drittes")).toBeFocused();
  await cardMenu(page, "Drittes", "Drittes nach oben");
  await expect(page.locator("#focus-title")).toHaveText("Drittes");
  await expect
    .poll(() => storedOrder(request))
    .toEqual(["Drittes", "Erstes", "Zweites"]);

  await page.reload();
  await expect(page.locator("#focus-title")).toHaveText("Drittes");
  expect(await shownOrder(page)).toEqual(["Drittes", "Erstes", "Zweites"]);
});

test("Heute: a fixed appointment can be dragged onto the focus card and stays there after reload", async ({
  page,
  request,
}, info) => {
  test.skip(info.project.name !== "chromium", "Mouse drag");
  const date = await today(request);
  await page.clock.install({ time: berlinTime(date, "08:00") });
  for (const [title, timeOfDay] of [
    ["Transporter", "10:00"],
    ["Meeting", "14:30"],
    ["Texte", null],
  ]) {
    await plan(request, { title, scheduledDate: date, timeOfDay });
  }
  await page.goto("/");
  await expect(page.locator("#focus-title")).toHaveText("Texte");
  await dragCard(page, card(page, "Transporter"), page.locator(".focus"));
  await expect(page.locator("#focus-title")).toHaveText("Transporter");
  await expect
    .poll(() => storedOrder(request))
    .toEqual(["Transporter", "Texte", "Meeting"]);
  await page.reload();
  await expect(page.locator("#focus-title")).toHaveText("Transporter");
});

test("Heute: drag a quest by its card above another one; a click opens the editor", async ({
  page,
  request,
}, info) => {
  test.skip(
    info.project.name !== "chromium",
    "Dragging is covered with the mouse; phones use the same code path by touch.",
  );
  const date = await today(request);
  for (const title of ["Erstes", "Zweites", "Drittes", "Viertes"])
    await plan(request, { title, scheduledDate: date });
  await page.goto("/");
  await expect(page.locator("#focus-title")).toHaveText("Erstes");

  // No grip: the card itself drags, from anywhere but its controls.
  await expect(page.locator(".order .sort-handle")).toHaveCount(0);
  await dragCard(page, card(page, "Viertes"), card(page, "Zweites"));

  await expect
    .poll(() => storedOrder(request))
    .toEqual(["Erstes", "Viertes", "Zweites", "Drittes"]);
  expect(await shownOrder(page)).toEqual([
    "Erstes",
    "Viertes",
    "Zweites",
    "Drittes",
  ]);

  // A short click on the same spot is no drag: it opens the editor.
  const meta = card(page, "Drittes").locator("h3");
  const box = (await meta.boundingBox())!;
  await page.mouse.click(box.x + box.width - 6, box.y + box.height / 2);
  await expect(
    page.getByRole("dialog", { name: "Quest bearbeiten" }),
  ).toBeVisible();
});

test("Heute: quick add puts a quest at the end or at the head of today", async ({
  page,
  request,
}) => {
  const date = await today(request);
  await plan(request, { title: "Schon da", scheduledDate: date });
  await page.goto("/");
  const field = page.getByRole("textbox", {
    name: "Quest für heute hinzufügen",
  });

  await field.fill("Hinten dran");
  await field.press("Enter");
  await expect(field).toHaveValue("");
  await expect
    .poll(() => shownOrder(page))
    .toEqual(["Schon da", "Hinten dran"]);

  // The small toggle beside the field; the choice holds on this device.
  const top = page.getByRole("button", { name: "Oben einfügen", exact: true });
  await top.click();
  await expect(top).toHaveAttribute("aria-pressed", "true");
  await field.fill("Ganz vorn");
  await field.press("Enter");
  await expect(page.locator("#focus-title")).toHaveText("Ganz vorn");
  expect(await storedOrder(request)).toEqual([
    "Ganz vorn",
    "Schon da",
    "Hinten dran",
  ]);
});

test("Heute: appointments sit in the list by their time and move along with the rest, keeping it", async ({
  page,
  request,
}) => {
  const date = await today(request);
  // Noon in the browser, whatever the hour the suite runs at.
  await page.clock.install({ time: berlinTime(date, "12:00") });
  await plan(request, {
    title: "Zahnarzt",
    scheduledDate: date,
    timeOfDay: "23:58",
  });
  await plan(request, { title: "Aufräumen", scheduledDate: date });
  await plan(request, { title: "Einkaufen", scheduledDate: date });
  await page.goto("/");

  // In the list with its time, an anchor of the order: cards drop next to it,
  // it never lifts itself.
  const appointment = card(page, "Zahnarzt");
  await expect(appointment).toHaveClass(/today-view__appointment/);
  await expect(appointment).toContainText("23:58");
  await expect(appointment).toHaveAttribute("data-sort-key", /todo-/);

  // "Auf morgen" before ‹ › in the head, on every width.
  await page
    .getByRole("button", { name: "Offenes auf morgen verschieben", exact: true })
    .click();
  const dialog = page.getByRole("dialog");
  await expect(dialog).toContainText(
    "3 offene Einträge wandern auf morgen und reihen sich dort hinten ein. Termine behalten ihre Uhrzeit.",
  );
  await dialog
    .getByRole("button", { name: "Auf morgen verschieben", exact: true })
    .click();
  await expect(dialog).not.toBeVisible();
  // The entries move one after another: wait until all are through.
  const stored = async () =>
    Object.fromEntries(
      (
        (await (await request.get(`${API_URL}/todos`)).json()) as {
          title: string;
          scheduledDate: string;
          timeOfDay: string | null;
        }[]
      ).map((todo) => [todo.title, [todo.scheduledDate, todo.timeOfDay]]),
    );
  await expect.poll(stored).toEqual({
    Zahnarzt: [daysAfter(date, 1), "23:58"],
    Aufräumen: [daysAfter(date, 1), null],
    Einkaufen: [daysAfter(date, 1), null],
  });

  // An appointment never stands in for an empty order: it waits in the list.
  await plan(request, {
    title: "Zahnarzt",
    scheduledDate: date,
    timeOfDay: "23:58",
  });
  await page.reload();
  await expect(page.locator("#focus-title")).toHaveCount(0);
  await expect(
    page.locator(
      ".order [data-sort-key]:not(.today-view__appointment):not([data-sort-anchor])",
    ),
  ).toHaveCount(0);
  await expect(page.locator(".today-view__empty")).toContainText(
    "Nächster Termin: 23:58 Zahnarzt.",
  );
  await expect(appointment).toBeVisible();
});

test("Quest forms plan a day; only an appointment gets a time", async ({
  page,
  request,
}) => {
  const date = await today(request);
  // Noon in the browser, so 23:57 is still ahead whenever the suite runs.
  await page.clock.install({ time: berlinTime(date, "12:00") });
  await page.goto("/");
  await openView(page, "Questlog");
  await page.locator(".create-button").click();
  const dialog = page.getByRole("dialog");
  await dialog.locator('[name="title"]').fill("Steuerberater");
  // The time waits behind "Termin (feste Uhrzeit)", and needs a day.
  const appointment = dialog.getByRole("button", { name: /^Termin/ });
  await expect(appointment).toHaveAttribute("aria-expanded", "false");
  await appointment.click();
  await expect(dialog.locator('[name="timeOfDay"]')).toBeDisabled();
  await dialog.getByRole("button", { name: "Heute", exact: true }).click();
  await expect(dialog.locator('[name="scheduledDate"]')).toHaveValue(
    fieldDate(date),
  );
  await dialog.locator('[name="timeOfDay"]').fill("23:57");
  await dialog
    .getByRole("button", { name: "Quest erstellen", exact: true })
    .click();
  await expect(dialog).not.toBeVisible();

  const [todo] = (await (await request.get(`${API_URL}/todos`)).json()) as {
    scheduledDate: string;
    timeOfDay: string;
  }[];
  expect(todo).toMatchObject({ scheduledDate: date, timeOfDay: "23:57" });
  await openView(page, "Heute");
  // An appointment waits in the list, with its time, until its turn.
  await expect(card(page, "Steuerberater")).toContainText("23:57");
});
