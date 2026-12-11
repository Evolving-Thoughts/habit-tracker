import {
  expect,
  type APIRequestContext,
  type Locator,
  type Page,
} from "@playwright/test";
import { API_URL } from "./environment";
export async function today(request: APIRequestContext): Promise<string> {
  const result = await request.get(`${API_URL}/day-planner/today`);
  expect(result.ok()).toBeTruthy();
  return ((await result.json()) as { date: string }).date;
}
export function daysAfter(date: string, days: number): string {
  const result = new Date(`${date}T12:00:00Z`);
  result.setUTCDate(result.getUTCDate() + days);
  return result.toISOString().slice(0, 10);
}
const SHORT_MONTHS = [
  "Jan.",
  "Feb.",
  "März",
  "Apr.",
  "Mai",
  "Juni",
  "Juli",
  "Aug.",
  "Sept.",
  "Okt.",
  "Nov.",
  "Dez.",
];
const WEEKDAYS = [
  "Sonntag",
  "Montag",
  "Dienstag",
  "Mittwoch",
  "Donnerstag",
  "Freitag",
  "Samstag",
];
/** "7. Okt.", as the calendar writes dates. */
export function shortDate(date: string): string {
  return `${Number(date.slice(8, 10))}. ${SHORT_MONTHS[Number(date.slice(5, 7)) - 1]}`;
}
/** "Mittwoch, 7. Okt." */
export function dayLabel(date: string): string {
  return `${WEEKDAYS[new Date(`${date}T12:00:00Z`).getUTCDay()]}, ${shortDate(date)}`;
}
/** "07.10.2026", as a date field shows its day. */
export function fieldDate(date: string): string {
  const [year, month, day] = date.split("-");
  return `${day}.${month}.${year}`;
}
/** The Kalender's title button: the day it shows, as `data-date`. */
export function calendarDate(page: Page): Locator {
  return page.locator(".calendar-view__title-button");
}
/**
 * Goes to a day in the Kalender the way a person does: the title opens the
 * month, the arrows step to the right one, a tap picks the day.
 */
export async function pickCalendarDate(page: Page, date: string) {
  await calendarDate(page).click();
  const picker = page.getByRole("dialog", { name: "Datum wählen" });
  const grid = picker.getByRole("grid");
  const target = date.slice(0, 7);
  for (let step = 0; step < 240; step += 1) {
    const month = (await grid.getAttribute("data-month")) ?? target;
    if (month === target) break;
    await picker
      .getByRole("button", {
        name: month < target ? "Nächster Monat" : "Voriger Monat",
      })
      .click();
  }
  await grid.locator(`[data-date="${date}"]`).click();
  await expect(calendarDate(page)).toHaveAttribute("data-date", date);
}
/** Opens a view; on phones the rarer views sit behind Mehr. */
export async function openView(page: Page, name: string) {
  const navigation = page.getByRole("navigation", { name: "Ansichten" });
  const target = navigation.getByRole("link", { name, exact: true });
  await expect(navigation).toBeVisible();
  if (!(await target.isVisible()))
    await navigation.getByRole("button", { name: "Mehr", exact: true }).click();
  const href = (await target.getAttribute("href"))?.split("?")[0];
  await target.click();
  // The views load on demand: the route, and with it the view, changes only
  // once its code is there. Until then the old view is still on screen.
  // (The URL, not the link: the Fokus-Modus hides the tab bar on a phone.)
  if (href)
    await expect(page).toHaveURL(
      (url) => url.hash.split("?")[0] === href,
    );
}
/**
 * Opens a group of Einstellungen: on a wide screen it is chosen in the list
 * at the side, on a phone its card opens in place.
 */
export async function openSettingsGroup(page: Page, title: string) {
  const name = new RegExp(`^${title}`);
  const side = page.getByRole("navigation", { name: "Gruppen der Einstellungen" });
  const toggle = page.getByRole("button", { name });
  await expect(side.or(toggle.first())).toBeVisible();
  if (await side.isVisible()) {
    const link = side.getByRole("link", { name });
    await link.click();
    await expect(link).toHaveAttribute("aria-current", "true");
    return;
  }
  if ((await toggle.getAttribute("aria-expanded")) === "false")
    await toggle.click();
  await expect(toggle).toHaveAttribute("aria-expanded", "true");
}
/** Opens Kalender (Monat by default) and waits until it has loaded. */
export async function openCalendar(
  page: Page,
  mode: "Monat" | "Woche" | "Tag" = "Monat",
) {
  await openView(page, "Kalender");
  const view = page.locator(".calendar-view");
  const loading = view.getByRole("status", { name: "Kalender wird geladen" });
  await expect(view).toBeVisible();
  await expect(loading).toHaveCount(0);
  if (mode !== "Monat") {
    await view.getByRole("button", { name: mode, exact: true }).click();
    await expect(
      view.getByRole("button", { name: mode, exact: true }),
    ).toHaveAttribute("aria-pressed", "true");
    await expect(loading).toHaveCount(0);
  }
  return view;
}
/** Picks Alle, Todos or Habits in the calendar filter. */
export async function filterCalendar(
  page: Page,
  label: "Alle" | "Quests" | "Dailies",
) {
  const menuButton = page
    .locator(".calendar-view")
    .getByRole("button", { name: /^Einträge: / });
  await menuButton.click();
  await expect(menuButton).toHaveAttribute("aria-expanded", "true");
  await page
    .getByRole("menu", { name: "Einträge" })
    .getByRole("menuitemradio", { name: label, exact: true })
    .click();
  await expect(page.getByRole("menu", { name: "Einträge" })).toHaveCount(0);
  await expect(menuButton).toHaveAccessibleName(`Einträge: ${label}`);
}
/** Today folds finished items away; this unfolds them. */
export async function showResolved(page: Page) {
  const toggle = page.getByRole("button", { name: /\d+ abgeschlossen/ });
  if ((await toggle.getAttribute("aria-expanded")) !== "true")
    await toggle.click();
}
export async function visit(
  page: Page,
  view: "Heute" | "Questlog" | "Dailies",
) {
  await page.goto("/");
  await openView(page, view);
  await expect(page.locator(CREATE)).toBeEnabled();
}
/**
 * Picks an option of a combobox ("Kampagne", "Kategorie", "Unter-Quest von") the
 * way a keyboard does: type part of its name, Enter on the first match.
 */
export async function pick(field: Locator, text: string) {
  await field.fill(text);
  await field.press("Enter");
  await expect(field).toHaveAttribute("aria-expanded", "false");
}
/**
 * What creates an entry: the plus button, or "Neue Quest" in Heute's head
 * beside its day calendar (from 64rem), where no plus button floats.
 */
const CREATE = ".create-button, .today-view__create";
/**
 * The plus button, in reach: on a phone it steps aside while the page
 * scrolls down, and a short scroll up brings it back.
 */
export async function plusButton(page: Page): Promise<Locator> {
  const plus = page.locator(CREATE);
  if (await plus.evaluate((button) => button.hasAttribute("data-hidden"))) {
    await page.evaluate(() => window.scrollBy(0, -120));
    await expect(plus).not.toHaveAttribute("data-hidden");
  }
  return plus;
}
export async function createTodo(
  page: Page,
  title: string,
  /** YYYY-MM-DD; without it the quest goes to the Questlog. */
  date?: string,
) {
  await (await plusButton(page)).click();
  const dialog = page.getByRole("dialog");
  // The dialog opens on "Quest" (Questlog, Heute); Dailies opens on "Daily".
  await dialog.getByRole("radio", { name: "Quest", exact: true }).check();
  await dialog.locator('[name="title"]').fill(title);
  if (date) await dialog.locator('[name="scheduledDate"]').fill(date);
  await dialog.locator('[name="duration"]').fill("30");
  await dialog
    .getByRole("button", { name: "Quest erstellen", exact: true })
    .click();
  await expect(dialog).not.toBeVisible();
}
export async function createHabit(
  page: Page,
  title: string,
  type: "interval" | "fixed_weekdays" | "weekly_target" = "interval",
  startDate?: string,
) {
  await (await plusButton(page)).click();
  const dialog = page.getByRole("dialog");
  await dialog.getByRole("radio", { name: "Daily", exact: true }).check();
  await dialog.locator('[name="title"]').fill(title);
  if (startDate) await dialog.locator('[name="startDate"]').fill(startDate);
  await dialog.locator('[name="scheduleType"]').selectOption(type);
  if (type === "interval")
    await dialog.locator('[name="intervalDays"]').fill("2");
  if (type === "fixed_weekdays") {
    await dialog.getByLabel("Montag", { exact: true }).check();
    await dialog.getByLabel("Donnerstag", { exact: true }).check();
  }
  if (type === "weekly_target")
    await dialog.locator('[name="weeklyTarget"]').fill("3");
  await dialog
    .getByRole("button", { name: "Daily erstellen", exact: true })
    .click();
  await expect(dialog).not.toBeVisible();
}
export async function list(
  request: APIRequestContext,
  resource: "habits" | "todos",
) {
  const response = await request.get(`${API_URL}/${resource}`);
  expect(response.ok()).toBeTruthy();
  return response.json();
}

/**
 * A step of the timer bar: a round button beside the time on wide screens,
 * an entry of the bar's menu on a phone.
 */
export async function timerBarAction(page: Page, name: string) {
  const bar = page.getByRole("complementary", { name: "Aktuelle Stoppuhr" });
  await expect(bar).toBeVisible();
  const button = bar.getByRole("button", { name, exact: true });
  if (await button.isVisible()) {
    await button.click();
    return;
  }
  await bar
    .getByRole("button", { name: "Weitere Aktionen der Stoppuhr", exact: true })
    .click();
  await page.getByRole("menuitem", { name, exact: true }).click();
}

/**
 * The instant at which Berlin's clock shows `time` on `date`, for
 * `page.clock`: tests set the time of day themselves, so they hold at any
 * hour the suite runs. The server keeps its own clock; only the day must
 * match, which `today()` gives.
 */
export function berlinTime(date: string, time: string): Date {
  const guess = new Date(`${date}T${time}:00Z`);
  const shown = new Intl.DateTimeFormat("en-GB", {
    timeZone: "Europe/Berlin",
    hour: "2-digit",
    minute: "2-digit",
    hourCycle: "h23",
  }).format(guess);
  const minutes = (clock: string) =>
    Number(clock.slice(0, 2)) * 60 + Number(clock.slice(3, 5));
  const offset = (minutes(shown) - minutes(time) + 1440) % 1440;
  return new Date(guess.getTime() - offset * 60_000);
}

/**
 * Minutes since midnight on Berlin's clock on `date`. A test that logs
 * work "ending a minute ago" and reads it back for today holds only once
 * that much of the day has passed.
 */
export function minutesIntoDay(date: string): number {
  return (Date.now() - berlinTime(date, "00:00").getTime()) / 60_000;
}

/** Opens a card's menu "…" and runs the entry with that spoken name. */
export async function cardMenu(
  page: Page,
  title: string,
  entry: string,
): Promise<void> {
  await page
    .getByRole("button", { name: `Aktionen für ${title}`, exact: true })
    .click();
  await page
    .getByRole("menu", { name: title, exact: true })
    .getByRole("menuitem", { name: entry, exact: true })
    .click();
}

/**
 * A point on a card that belongs to no control: the right end of its
 * heading, past the title button. The whole card drags from there.
 */
export async function grabPoint(
  card: Locator,
): Promise<{ x: number; y: number }> {
  // h4 below a campaign's group in the Plan's Questlog column.
  const box = (await card.locator("h3, h4").first().boundingBox())!;
  return { x: box.x + box.width - 6, y: box.y + box.height / 2 };
}

/**
 * Drags a card by its body onto another card's upper edge, in steps as a
 * hand would move: SortableJS decides on the way.
 */
/**
 * Drags `card` onto a place outside its list that takes it, such as
 * "Morgen" in Heute's head, and lets go over its middle.
 */
export async function dropCardOn(
  page: Page,
  card: Locator,
  onto: Locator,
): Promise<void> {
  const from = await grabPoint(card);
  const target = (await onto.boundingBox())!;
  const middle = {
    x: target.x + target.width / 2,
    y: target.y + target.height / 2,
  };
  await page.mouse.move(from.x, from.y);
  await page.mouse.down();
  await page.mouse.move(middle.x, middle.y + 40, { steps: 12 });
  await page.mouse.move(middle.x, middle.y, { steps: 6 });
  await expect(onto).toHaveClass(/drop-target--over/);
  await page.mouse.up();
}

export async function dragCard(
  page: Page,
  card: Locator,
  onto: Locator,
  { above = 2 }: { above?: number } = {},
): Promise<void> {
  const from = await grabPoint(card);
  const target = (await onto.boundingBox())!;
  await page.mouse.move(from.x, from.y);
  await page.mouse.down();
  await page.mouse.move(target.x + target.width / 2, target.y + target.height / 2 + 8, {
    steps: 12,
  });
  await page.mouse.move(target.x + target.width / 2, target.y + above, {
    steps: 6,
  });
  await page.mouse.up();
}

/**
 * A finger swiping from `from` to `to` in about `ms`, as real touch input
 * (Chromium's DevTools protocol): the page sees touch events, as on a phone.
 */
export async function swipe(
  page: Page,
  from: { x: number; y: number },
  to: { x: number; y: number },
  { ms = 240, steps = 12 }: { ms?: number; steps?: number } = {},
): Promise<void> {
  const cdp = await page.context().newCDPSession(page);
  const at = (share: number) => [
    {
      x: from.x + (to.x - from.x) * share,
      y: from.y + (to.y - from.y) * share,
    },
  ];
  await cdp.send("Input.dispatchTouchEvent", {
    type: "touchStart",
    touchPoints: at(0),
  });
  for (let step = 1; step <= steps; step += 1) {
    await page.waitForTimeout(ms / steps);
    await cdp.send("Input.dispatchTouchEvent", {
      type: "touchMove",
      touchPoints: at(step / steps),
    });
  }
  await cdp.send("Input.dispatchTouchEvent", {
    type: "touchEnd",
    touchPoints: [],
  });
  await cdp.detach();
}
