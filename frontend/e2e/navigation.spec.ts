import { openSettingsGroup, openView, today } from "./helpers";
import { test, expect } from "./fixtures";
import { API_URL } from "./environment";

test("views have their own address: Back returns and a reload stays", async ({
  page,
}) => {
  await page.goto("/");
  await expect(page).toHaveURL(/#\/heute$/);
  await expect(page).toHaveTitle("Heute · Habit Tracker");

  await openView(page, "Questlog");
  await expect(page).toHaveURL(/#\/questlog$/);
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("Questlog");
  await expect(page.locator("main")).toBeFocused();

  await openView(page, "Kampagnen");
  await expect(page).toHaveTitle("Kampagnen · Habit Tracker");
  await page.reload();
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("Kampagnen");

  await page.goBack();
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("Questlog");
  await page.goBack();
  await expect(page).toHaveURL(/#\/heute$/);
});

test("Heute stays alive: back from the Fokus-Modus it is there at once, with what changed meanwhile", async ({
  page,
  request,
}) => {
  const date = await today(request);
  const ids: number[] = [];
  for (const title of ["Erste Quest", "Zweite Quest"]) {
    const response = await request.post(`${API_URL}/todos`, {
      data: { title, scheduledDate: date },
    });
    expect(response.status()).toBe(201);
    ids.push(((await response.json()) as { id: number }).id);
  }
  await page.goto("/");
  await expect(page.locator("#focus-title")).toHaveText("Erste Quest");
  // Half typed: only a view that was kept, not built again, still has it.
  const quickAdd = page.locator('.today-view input[name="quickTitle"]');
  await quickAdd.fill("Halb getippt");

  await page
    .locator(".focus")
    .getByRole("link", { name: "Fokus-Modus", exact: true })
    .click();
  await expect(page).toHaveURL(/#\/fokus$/);
  await expect(page.locator(".today-view")).toHaveCount(0);
  // Done elsewhere (another device) while the Fokus-Modus is open.
  const done = await request.patch(`${API_URL}/todos/${ids[0]}`, {
    data: { completed: true },
  });
  expect(done.ok()).toBeTruthy();

  await page.locator(".focus-view__back").click();
  await expect(page).toHaveURL(/#\/heute$/);
  await expect(quickAdd).toHaveValue("Halb getippt");
  // It loaded again quietly on its return: the next quest is up.
  await expect(page.locator("#focus-title")).toHaveText("Zweite Quest");
  await expect(
    page.getByRole("status", { name: "Tagesplan wird geladen" }),
  ).toHaveCount(0);
});

test("an unknown address opens Heute", async ({ page }) => {
  await page.goto("/#/gibt-es-nicht");
  await expect(page).toHaveURL(/#\/heute$/);
  await expect(page.locator(".today-view")).toBeVisible();
});

test.describe("wide navigation", () => {
  test.skip(
    ({ isMobile }) => isMobile,
    "Die obere Leiste gibt es erst ab 56rem; das Handy behält die Tab-Leiste.",
  );

  test("from 56rem every view is a labelled tab, in groups, and Einstellungen is the gear at the end", async ({
    page,
  }) => {
    await page.setViewportSize({ width: 896, height: 768 });
    await page.goto("/");
    const navigation = page.getByRole("navigation", { name: "Ansichten" });
    await expect(
      navigation.getByRole("button", { name: "Mehr", exact: true }),
    ).toBeHidden();
    await expect(navigation.locator(".tab-bar__inner > :visible")).toHaveText([
      "Heute",
      "Fokus",
      "Kalender",
      "Plan",
      "Questlog",
      "Kampagnen",
      "Dailies",
      "Wochenrückblick",
      "Das Beste",
      "Befehle",
      "Einstellungen",
    ]);
    // Kategorien is a section of Einstellungen now, not a view of its own.
    await expect(
      navigation.getByRole("link", { name: "Kategorien" }),
    ).toHaveCount(0);

    const gear = navigation.getByRole("link", {
      name: "Einstellungen",
      exact: true,
    });
    await expect(gear).toHaveAttribute("title", "Einstellungen (,)");
    await gear.click();
    await expect(page).toHaveURL(/#\/einstellungen$/);
    await expect(gear).toHaveAttribute("aria-current", "page");
  });

  test("the bar never overflows; the tabs get their icons from 75rem", async ({
    page,
  }) => {
    await page.goto("/");
    const navigation = page.getByRole("navigation", { name: "Ansichten" });
    for (const width of [896, 1024, 1199, 1200, 1280, 1440]) {
      await page.setViewportSize({ width, height: 800 });
      await expect(
        navigation.getByRole("button", { name: "Mehr", exact: true }),
      ).toBeHidden();
      for (const name of ["Wochenrückblick", "Das Beste", "Einstellungen"])
        await expect(
          navigation.getByRole("link", { name, exact: true }),
        ).toBeVisible();
      await expect(
        navigation.getByRole("button", { name: /Befehle/ }),
      ).toBeVisible();
      await expect(
        navigation.getByRole("link", { name: "Heute" }).locator("svg"),
      ).toBeVisible({ visible: width >= 1200 });
      const fit = await page.evaluate(() => {
        const inner = document.querySelector<HTMLElement>(".tab-bar__inner")!;
        const box = inner.getBoundingClientRect();
        const items = [...inner.querySelectorAll<HTMLElement>("a, button")]
          .map((item) => item.getBoundingClientRect())
          .filter((rect) => rect.width > 0 && rect.top < box.bottom);
        return {
          inner: inner.scrollWidth <= inner.clientWidth,
          items: items.every(
            (rect) =>
              rect.left >= box.left - 0.5 && rect.right <= box.right + 0.5,
          ),
          labels: [
            ...inner.querySelectorAll<HTMLElement>("a > span, button > span"),
          ]
            // Wider than 1px: the visually hidden name of an icon button is not a label.
            .filter((label) => label.getBoundingClientRect().width > 1)
            .every((label) => label.scrollWidth <= label.clientWidth),
          page: document.documentElement.scrollWidth <= window.innerWidth,
        };
      });
      expect(fit, `${width}px`).toEqual({
        inner: true,
        items: true,
        labels: true,
        page: true,
      });
    }
  });
});

test("the old address of Kategorien opens its section in Einstellungen, and Back leaves it", async ({
  page,
}) => {
  await page.goto("/");
  await expect(page).toHaveURL(/#\/heute$/);
  await page.goto("/#/kategorien");
  await expect(page).toHaveURL(/#\/einstellungen\?abschnitt=kategorien$/);
  // Kategorien is a group of its own: its one setting's title takes the
  // focus (hidden to the eye, the group already names it).
  const card = page.locator("#abschnitt-kategorien");
  await expect(card.getByRole("heading", { name: "Kategorien", level: 3 })).toBeFocused();
  await expect(card).toBeInViewport();
  // Not under the fixed bar at the top of wide screens.
  const titleTop = await card.evaluate(
    (element) => element.getBoundingClientRect().top,
  );
  const barBottom = await page
    .getByRole("navigation", { name: "Ansichten" })
    .evaluate((bar) => {
      const box = bar.getBoundingClientRect();
      return box.top < 1 ? box.bottom : 0;
    });
  expect(titleTop).toBeGreaterThanOrEqual(barBottom);
  await expect(page.getByLabel("Neue Kategorie")).toBeVisible();

  await page.goBack();
  await expect(page).toHaveURL(/#\/heute$/);
});

test("a view opens at its top, and Back returns to where the page was", async ({
  page,
}) => {
  await page.goto("/");
  await openView(page, "Einstellungen");
  await expect(page.getByRole("heading", { name: "Einstellungen", level: 1 })).toBeVisible();
  // A long group, so the page has somewhere to scroll on a phone too.
  await openSettingsGroup(page, "Planen und Ziele");
  // The page is held at its top while it loads; scroll once that is over.
  await expect(page.locator("html[data-scroll-hold]")).toHaveCount(0);
  await page.evaluate(() => window.scrollTo(0, document.body.scrollHeight));
  await expect.poll(() => page.evaluate(() => window.scrollY)).toBeGreaterThan(
    100,
  );
  const scrolled = await page.evaluate(() => window.scrollY);

  await openView(page, "Kalender");
  await expect(page.locator(".calendar-view")).toBeVisible();
  await expect(
    page.getByRole("status", { name: "Kalender wird geladen" }),
  ).toHaveCount(0);
  // Still at the top once the view has loaded, the title in full view.
  await expect.poll(() => page.evaluate(() => window.scrollY)).toBe(0);

  await page.goBack();
  await expect(page).toHaveURL(/#\/einstellungen(\?|$)/);
  await expect
    .poll(() => page.evaluate(() => window.scrollY))
    .toBeGreaterThan(scrolled - 10);
});

test("phone: four tabs and Mehr, no command button and no shortcut settings", async ({
  page,
  isMobile,
}) => {
  test.skip(!isMobile, "Gilt nur für die Tab-Leiste des Handys.");
  await page.goto("/");
  const navigation = page.getByRole("navigation", { name: "Ansichten" });
  await expect(
    navigation.getByRole("button", { name: "Mehr", exact: true }),
  ).toBeVisible();
  await expect(
    navigation.getByRole("button", { name: /Befehle/ }),
  ).toBeHidden();
  await openView(page, "Einstellungen");
  await expect(page.getByRole("button", { name: /^Konto/ })).toBeVisible();
  await expect(page.getByRole("switch", { name: "Tastenkürzel" })).toHaveCount(
    0,
  );
});
