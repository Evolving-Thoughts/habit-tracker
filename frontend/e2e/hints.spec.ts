import { test, expect } from "./fixtures";
import { API_URL } from "./environment";
import {
  berlinTime,
  openSettingsGroup,
  openView,
  plusButton,
  today,
} from "./helpers";

test.use({ hints: true });

const SIMPLE = /Fang klein an: Etwas Kleines jeden Tag/;

test("A hint stands at the decision, explains itself and, once understood, stays away for good", async ({
  page,
  request,
}) => {
  await page.goto("/");
  await expect(page.locator('input[name="quickTitle"]')).toBeVisible();

  async function newDailyTitled(title: string) {
    await (await plusButton(page)).click();
    const dialog = page.getByRole("dialog");
    await dialog.getByRole("radio", { name: "Daily", exact: true }).check();
    await dialog.locator('[name="title"]').fill(title);
    await dialog.locator('[name="title"]').press("Tab");
    return dialog;
  }

  // A title given in "Neues Daily": the one sentence right below it.
  let dialog = await newDailyTitled("Joggen");
  const hint = dialog.locator("[data-hint]");
  await expect(hint).toHaveCount(1);
  await expect(hint).toContainText(SIMPLE);
  await expect(hint).toHaveAttribute("data-hint-id", "start-simple");

  // "Warum?" opens two or three sentences with the source, linked to its DOI.
  const why = hint.getByRole("button", { name: "Warum?" });
  await expect(why).toHaveAttribute("aria-expanded", "false");
  await why.click();
  await expect(why).toHaveAttribute("aria-expanded", "true");
  await expect(hint).toContainText("Steigern kannst du später immer noch.");
  await expect(
    hint.getByRole("link", { name: "Lally u. a., 2010" }),
  ).toHaveAttribute("href", "https://doi.org/10.1002/ejsp.674");

  // "Verstanden" puts it away, and the dialog stays as it was.
  await hint.getByRole("button", { name: "Verstanden" }).click();
  await expect(hint).toHaveCount(0);
  await expect(dialog.locator('[name="title"]')).toHaveValue("Joggen");
  const stored = await request.get(`${API_URL}/hints`);
  expect(await stored.json()).toEqual({
    enabled: true,
    acknowledged: ["start-simple"],
  });
  await dialog.getByRole("button", { name: "Abbrechen" }).click();
  await expect(dialog).not.toBeVisible();

  // After a reload it stays away.
  await page.reload();
  await expect(page.locator('input[name="quickTitle"]')).toBeVisible();
  dialog = await newDailyTitled("Lesen");
  await expect(dialog.locator("[data-hint]")).toHaveCount(0);
  await dialog.getByRole("button", { name: "Abbrechen" }).click();

  // Einstellungen lists it as seen and lets it show again.
  await openView(page, "Einstellungen");
  await openSettingsGroup(page, "Feiern und Töne");
  const item = page.locator('[data-hint-setting="start-simple"]');
  await expect(item).toContainText("Gesehen");
  await item.getByRole("button", { name: /wieder zeigen/ }).click();
  await expect(item).toContainText("Noch nicht");
  await expect(item.getByRole("button", { name: /wieder zeigen/ })).toHaveCount(
    0,
  );
});

test("Heute in the evening with quests left offers the kind restart; the switch turns every hint off", async ({
  page,
  request,
}) => {
  const date = await today(request);
  expect(
    (
      await request.post(`${API_URL}/todos`, {
        data: { title: "Steuer sortieren", scheduledDate: date },
      })
    ).status(),
  ).toBe(201);
  await page.clock.install({ time: berlinTime(date, "20:30") });
  await page.goto("/");
  const hint = page.locator(".today-view [data-hint]");
  await expect(hint).toHaveAttribute("data-hint-id", "kind-restart");
  await expect(hint).toContainText("Nicht alles geschafft ist in Ordnung.");

  await openView(page, "Einstellungen");
  await openSettingsGroup(page, "Feiern und Töne");
  const toggle = page.getByRole("switch", { name: "Hinweise zeigen" });
  await expect(toggle).toHaveAttribute("aria-checked", "true");
  await toggle.click();
  await expect(toggle).toHaveAttribute("aria-checked", "false");

  await openView(page, "Heute");
  await expect(page.locator(".today-view [data-hint]")).toHaveCount(0);
});

test("Setting about the work goal brings the hint on the time goal, once", async ({
  page,
  request,
}) => {
  // The old address of the work goal still leads to it.
  await page.goto("/#/einstellungen?abschnitt=arbeitsziel");
  const section = page.locator("#abschnitt-arbeitszeit");
  const monday = section.getByRole("combobox", { name: "Montag von" });
  await expect(monday).toBeEnabled();
  await expect(section.locator("[data-hint]")).toHaveCount(0);

  // The first step into the days: the sentence stands below them.
  await monday.focus();
  const hint = section.locator("[data-hint]");
  await expect(hint).toHaveAttribute("data-hint-id", "effort-goal");
  await expect(hint).toContainText("Ein Zeitziel liegt ganz bei dir");
  await expect(monday).toHaveValue("");

  // By keyboard; the focus stays in the setting, not on the page.
  await hint.getByRole("button", { name: "Verstanden" }).focus();
  await page.keyboard.press("Enter");
  await expect(hint).toHaveCount(0);
  await expect(section.locator(":focus")).toHaveCount(1);
  const stored = await request.get(`${API_URL}/hints`);
  expect(await stored.json()).toEqual({
    enabled: true,
    acknowledged: ["effort-goal"],
  });
  await expect(
    page.locator('[data-hint-setting="effort-goal"]'),
  ).toContainText("Gesehen");

  await page.reload();
  await expect(monday).toBeEnabled();
  await monday.focus();
  await expect(monday).toBeFocused();
  await expect(section.locator("[data-hint]")).toHaveCount(0);
});
