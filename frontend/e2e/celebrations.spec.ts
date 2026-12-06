import { test, expect } from "./fixtures";
import { API_URL } from "./environment";
import { today } from "./helpers";

test.use({ celebrations: true });

test("Tag geschafft: the last tick of the day brings the moment once, undoing and ticking again does not", async ({
  page,
  request,
}) => {
  const date = await today(request);
  const response = await request.post(`${API_URL}/todos`, {
    data: { title: "Steuer abschicken", scheduledDate: date },
  });
  expect(response.status()).toBe(201);

  await page.goto("/");
  const tick = page.getByRole("button", {
    name: "Steuer abschicken erledigen",
    exact: true,
  });
  await tick.click();

  const moment = page.getByRole("dialog", { name: "Tag geschafft" });
  await expect(moment).toBeVisible();
  await expect(moment).toHaveAttribute("data-moment", "day");
  await expect(
    moment.getByText("Alles erledigt, was heute dran war."),
  ).toBeVisible();
  const next = moment.getByRole("button", { name: "Weiter", exact: true });
  await expect(next).toBeFocused();
  await next.click();
  await expect(moment).toHaveCount(0);

  const state = await (
    await request.get(`${API_URL}/celebrations/today`)
  ).json();
  expect(state.day).toEqual({ kind: "shown" });

  // Undone and done again: the day counts again, the moment stays spent.
  const toast = page.locator(".undo-toast");
  await toast.getByRole("button", { name: "Rückgängig", exact: true }).click();
  await expect(tick).toBeVisible();
  await tick.click();
  await expect(toast).toBeVisible();
  // Longer than the check waits after a change.
  await page.waitForTimeout(1_500);
  await expect(page.locator("dialog.moment")).toHaveCount(0);
});

test("Rückblick: a completed campaign's look back opens again from its page, without spending its moment", async ({
  page,
  request,
}) => {
  const post = async (data: object) => {
    const response = await request.post(`${API_URL}/todos`, { data });
    expect(response.status()).toBe(201);
    return ((await response.json()) as { id: number }).id;
  };
  // Completing the campaign also completes today; only its moment is asked here.
  expect(
    (
      await request.put(`${API_URL}/celebrations/settings`, {
        data: { dayDone: false, workGoalReached: false, campaignDone: true },
      })
    ).status(),
  ).toBe(200);
  const book = await post({
    title: "Buch schreiben",
    color: "berry",
    plannedDurationMinutes: 30,
  });
  const chapter = await post({
    title: "Kapitel eins",
    parentId: book,
    plannedDurationMinutes: 30,
  });
  for (const id of [chapter, book])
    expect(
      (
        await request.patch(`${API_URL}/todos/${id}`, {
          data: { completed: true },
        })
      ).ok(),
    ).toBeTruthy();

  await page.goto(`/#/kampagnen?kampagne=${book}`);
  await page.getByRole("button", { name: "Rückblick", exact: true }).click();
  const moment = page.getByRole("dialog", { name: "Kampagne abgeschlossen" });
  await expect(moment).toBeVisible();
  await expect(moment).toContainText("Buch schreiben");
  await expect(moment).toContainText("1 Quest");
  await expect(
    moment.getByRole("button", { name: "Als Bild speichern" }),
  ).toBeVisible();
  await moment.getByRole("button", { name: "Weiter", exact: true }).click();
  await expect(moment).toHaveCount(0);

  // Looking back spent nothing: the moment is still the first time.
  const claim = await request.post(
    `${API_URL}/celebrations/campaigns/${book}`,
    { data: {} },
  );
  expect(((await claim.json()) as { claimed: boolean }).claimed).toBe(true);
});
