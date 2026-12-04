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
