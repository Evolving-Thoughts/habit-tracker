import type { APIRequestContext, Locator, Page } from "@playwright/test";
import { test, expect } from "./fixtures";
import { API_URL } from "./environment";
import { openSettingsGroup, openView } from "./helpers";
import type { WorkPlan } from "../src/types/celebrations";

const workPlan = async (request: APIRequestContext) =>
  (await (await request.get(`${API_URL}/work-plan`)).json()) as WorkPlan;
const monday = async (request: APIRequestContext) => {
  const plan = await workPlan(request);
  return {
    hours: plan.workHours.find((range) => range.weekday === "monday"),
    goal: plan.workGoals?.find((goal) => goal.weekday === "monday"),
  };
};

async function openWorkPlan(page: Page) {
  await page.goto("/#/einstellungen?abschnitt=arbeitszeit");
  const section = page.locator("#abschnitt-arbeitszeit");
  await expect(
    section.getByRole("heading", { name: "Arbeitszeit und Arbeitsziel" }),
  ).toBeVisible();
  return section;
}

/** Drags a handle of the double slider to a minute of the day. */
async function dragHandle(page: Page, handle: Locator, to: number) {
  const box = (await handle.boundingBox())!;
  // A native range runs its thumb's middle from half a thumb in to half a
  // thumb before the end (the thumb is 1.5rem wide).
  const thumb = 24;
  const at = (minute: number) =>
    box.x + thumb / 2 + ((box.width - thumb) * minute) / 1440;
  const from = Number(await handle.inputValue());
  const y = box.y + box.height / 2;
  await page.mouse.move(at(from), y);
  await page.mouse.down();
  await page.mouse.move(at(to), y, { steps: 8 });
  await page.mouse.up();
}

test("Einstellungen: groups open with a summary, the search finds a setting or says it has none", async ({
  page,
  isMobile,
}) => {
  await page.goto("/");
  await openView(page, "Einstellungen");
  const titles = [
    "Planen und Ziele",
    "Kategorien",
    "Fokus",
    "Benachrichtigungen",
    "Feiern und Töne",
    "Darstellung und Eingabe",
    "Kalender und Daten",
    "Konto",
  ];
  if (isMobile) {
    const toggles = page.locator(".settings-group__toggle");
    await expect(toggles).toHaveCount(titles.length);
    for (const [index, title] of titles.entries())
      await expect(toggles.nth(index)).toHaveAccessibleName(new RegExp(`^${title}`));
    await expect(page.getByRole("button", { name: /^Konto/ })).toContainText(
      "browser@example.test",
    );
  } else {
    const side = page.getByRole("navigation", { name: "Gruppen der Einstellungen" });
    await expect(side.getByRole("link")).toHaveCount(titles.length);
  }

  await openSettingsGroup(page, "Fokus");
  await expect(page.getByRole("region", { name: "Fokus-Sperre" })).toBeVisible();
  await expect(page.getByRole("region", { name: "Erinnerungen bei Ablenkung" })).toBeVisible();
  if (!isMobile) await expect(page).toHaveURL(/gruppe=fokus/);

  const search = page.getByRole("searchbox", { name: "Einstellung suchen" });
  await search.fill("Mikrofon");
  await expect(page.getByRole("switch", { name: "Spracheingabe" })).toBeVisible();
  await expect(page.getByRole("region", { name: "Fokus-Sperre" })).toBeHidden();

  await search.fill("Wetterbericht");
  await expect(page.getByRole("status").filter({ hasText: "Keine Einstellung" })).toHaveText(
    "Keine Einstellung zu „Wetterbericht“",
  );
  await search.fill("");
  await expect(page.getByText("Keine Einstellung zu")).toHaveCount(0);
});

test("Arbeitszeit: typed times give the day its goal, dragging moves it by quarter hours", async ({
  page,
  request,
}) => {
  const section = await openWorkPlan(page);
  const from = section.getByRole("combobox", { name: "Montag von" });
  const to = section.getByRole("combobox", { name: "Montag bis" });
  const goal = section.getByRole("textbox", { name: "Montag, Ziel in Stunden" });
  const sum = section.locator('[data-test="work-plan-sum"]');

  // A free day has no × and an empty track.
  await expect(section.getByRole("button", { name: "Montag frei machen" })).toHaveCount(0);
  await from.fill("09:00");
  await from.press("Enter");
  await expect(to).toHaveValue("17:00");
  await expect(goal).toHaveValue("8");
  await expect(sum).toContainText("8 Std. geplant");
  await expect
    .poll(() => monday(request))
    .toEqual({
      hours: { weekday: "monday", from: "09:00", to: "17:00" },
      goal: { weekday: "monday", minutes: 480, custom: false },
    });

  // Any minute can be typed; the goal follows.
  await to.fill("17:20");
  await to.press("Enter");
  await expect(goal).toHaveValue("8:20");

  // Dragging snaps to quarter hours, the sum follows live.
  const end = section.getByRole("slider", { name: "Montag, Ende" });
  await dragHandle(page, end, 18 * 60);
  await expect(to).toHaveValue("18:00");
  await expect(goal).toHaveValue("9");
  await expect(sum).toContainText("9 Std. geplant");
  await expect
    .poll(async () => (await monday(request)).hours)
    .toEqual({ weekday: "monday", from: "09:00", to: "18:00" });

  // The arrow keys move by a quarter hour.
  const start = section.getByRole("slider", { name: "Montag, Beginn" });
  await start.focus();
  await page.keyboard.press("ArrowLeft");
  await expect(from).toHaveValue("08:45");
  await expect(goal).toHaveValue("9,25");
});

test("Arbeitszeit: a typed goal stays when the time moves, emptied it follows again, × frees the day", async ({
  page,
  request,
}) => {
  const section = await openWorkPlan(page);
  const from = section.getByRole("combobox", { name: "Montag von" });
  const goal = section.getByRole("textbox", { name: "Montag, Ziel in Stunden" });
  await from.fill("09:00");
  await from.press("Enter");
  await expect(goal).toHaveValue("8");

  await goal.fill("6");
  await goal.blur();
  await expect
    .poll(async () => (await monday(request)).goal)
    .toEqual({ weekday: "monday", minutes: 360, custom: true });

  await section.getByRole("slider", { name: "Montag, Ende" }).focus();
  await page.keyboard.press("ArrowRight");
  await expect(section.getByRole("combobox", { name: "Montag bis" })).toHaveValue("17:15");
  await expect(goal).toHaveValue("6");
  await expect
    .poll(() => monday(request))
    .toEqual({
      hours: { weekday: "monday", from: "09:00", to: "17:15" },
      goal: { weekday: "monday", minutes: 360, custom: true },
    });

  await goal.fill("");
  await goal.blur();
  await expect(goal).toHaveValue("8,25");
  await expect
    .poll(async () => (await monday(request)).goal)
    .toEqual({ weekday: "monday", minutes: 495, custom: false });

  // Monday for every workday, then free again.
  await section.getByRole("button", { name: "Montag für alle Werktage übernehmen" }).click();
  await expect(section.locator('[data-test="work-plan-sum"]')).toContainText(
    "41,3 Std. geplant",
  );
  await section.getByRole("button", { name: "Montag frei machen" }).click();
  await expect(from).toHaveValue("");
  await expect(goal).toHaveValue("");
  await expect
    .poll(() => monday(request))
    .toEqual({ hours: undefined, goal: undefined });
  expect((await workPlan(request)).workHours).toHaveLength(4);
});
