import { test, expect } from "./fixtures";
import { daysAfter, swipe, today } from "./helpers";

/*
 * Blättern per Wischen: on the phone a horizontal swipe does what ‹ › do,
 * with real touch input. Left goes forward in time, right goes back.
 */
test.beforeEach(({}, info) => {
  test.skip(
    info.project.name !== "mobile-chromium",
    "Wischen gibt es am Handy.",
  );
});

test("Heute: a swipe left shows tomorrow, a swipe right comes back, up and down only scrolls", async ({
  page,
  request,
}) => {
  const date = await today(request);
  await page.goto("/");
  const heading = page.locator(".today-view h1");
  await expect(heading).not.toHaveText("Heute");
  const width = page.viewportSize()!.width;
  const box = (await heading.boundingBox())!;
  const y = box.y + box.height / 2;

  await swipe(page, { x: width - 80, y }, { x: 80, y });
  await expect(page).toHaveURL(new RegExp(`tag=${daysAfter(date, 1)}`));
  await expect(page.locator(".today-view__relation")).toHaveText("Morgen");

  await swipe(page, { x: 80, y }, { x: width - 80, y });
  await expect(page).not.toHaveURL(/tag=/);
  await expect(page.locator(".today-view__relation")).toHaveCount(0);

  await swipe(page, { x: width / 2, y: y + 300 }, { x: width / 2 - 20, y });
  await expect(page).not.toHaveURL(/tag=/);
});

test("Plan: a swipe between the columns only scrolls, one on past the last day shows the next days", async ({
  page,
  request,
}) => {
  const date = await today(request);
  await page.goto("/#/plan");
  const board = page.locator(".plan-view__board");
  const todayColumn = page.locator(`.plan-day[data-date="${date}"]`);
  await expect(todayColumn).toBeInViewport({ ratio: 1 });
  const width = page.viewportSize()!.width;
  const head = (await todayColumn.locator(".plan-day__header").boundingBox())!;
  const y = head.y + head.height / 2;

  await swipe(page, { x: width - 80, y }, { x: 80, y });
  await expect(page).toHaveURL(/#\/plan$/);

  // A swipe's snap glides on for a while and would undo a jump made
  // meanwhile: each step waits until the board stands still.
  const settled = async () => {
    let last = -1;
    await expect
      .poll(
        async () => {
          const now = await board.evaluate((element) => element.scrollLeft);
          const still = now === last;
          last = now;
          return still;
        },
        { intervals: [250] },
      )
      .toBe(true);
  };
  await settled();
  await board.evaluate((element) =>
    element.scrollTo({ left: element.scrollWidth, behavior: "instant" }),
  );
  await settled();
  await expect(page.locator(".plan-day").last()).toBeInViewport({ ratio: 1 });
  // Only a board standing at its very end pages on (useSwipePages' edge).
  expect(
    await board.evaluate(
      (element) =>
        element.scrollLeft >= element.scrollWidth - element.clientWidth - 1,
    ),
  ).toBe(true);
  await swipe(page, { x: width - 80, y }, { x: 60, y });
  const next = daysAfter(date, 7);
  await expect(page).toHaveURL(new RegExp(`ab=${next}$`));
  await expect(page.locator(".plan-day").first()).toHaveAttribute(
    "data-date",
    next,
  );
});
