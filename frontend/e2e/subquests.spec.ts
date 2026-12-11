import { cardMenu, dropCardOn, openView, pick } from "./helpers";
import { test, expect } from "./fixtures";
import { API_URL } from "./environment";
import type { APIRequestContext, Locator, Page } from "@playwright/test";

/**
 * Unter-Quests: made and ticked in the editor of their quest, released
 * from there, and made from other quests by the card's menu or, in the
 * Questlog, by dropping a card onto another.
 */
type Todo = {
  id: number;
  parentId: number | null;
  completed: boolean;
  campaign: { id: number } | null;
};
const create = async (
  request: APIRequestContext,
  title: string,
  extra: Record<string, unknown> = {},
) => {
  const response = await request.post(`${API_URL}/todos`, {
    data: { title, plannedDurationMinutes: 30, ...extra },
  });
  expect(response.status()).toBe(201);
  return (await response.json()) as Todo;
};
const read = async (request: APIRequestContext, id: number) =>
  (await (await request.get(`${API_URL}/todos/${id}`)).json()) as Todo;
const children = async (request: APIRequestContext, parentId: number) => {
  const tree = (await (
    await request.get(`${API_URL}/todos/hierarchy`)
  ).json()) as (Todo & { title: string })[];
  return tree.filter((todo) => todo.parentId === parentId);
};
const openCampaign = async (page: Page, id: number) => {
  await page.goto(`/#/kampagnen?kampagne=${id}`);
  await expect(page.locator("#campaign-detail-title")).toBeVisible();
};
const editRow = async (page: Page, id: number, title: string) => {
  await page
    .locator(`[data-todo-id="${id}"]`)
    .getByRole("button", { name: `${title} bearbeiten`, exact: true })
    .click();
  return page.getByRole("dialog");
};
const toast = (page: Page) => page.locator(".undo-toast");
const questlogRow = (page: Page, title: string): Locator =>
  page
    .locator(".dump-list > li[data-todo-id]")
    .filter({ has: page.getByRole("heading", { name: title, exact: true }) });

test("Editor: adds Unter-Quests with Enter, ticks one and opens it", async ({
  page,
  request,
}) => {
  const buch = await create(request, "Buch", { color: "berry" });
  const kapitel = await create(request, "Kapitel", { parentId: buch.id });
  await openCampaign(page, buch.id);
  const dialog = await editRow(page, kapitel.id, "Kapitel");
  // The dialog's main step stands out from Abbrechen (one rule outweighed it once).
  const fill = (name: string) =>
    dialog
      .getByRole("button", { name, exact: true })
      .evaluate((button) => getComputedStyle(button).backgroundColor);
  expect(await fill("Speichern")).not.toBe(await fill("Abbrechen"));
  const section = dialog.getByRole("region", { name: "Unter-Quests" });
  const field = section.getByRole("textbox", { name: "Unter-Quest hinzufügen" });

  await field.fill("Gliederung");
  await field.press("Enter");
  await expect(section.getByText("Gliederung", { exact: true })).toBeVisible();
  // The field stays for the next one.
  await expect(field).toBeFocused();
  await expect(field).toHaveValue("");
  await field.fill("Entwurf");
  await section.getByRole("button", { name: "Unter-Quest anlegen" }).click();
  await expect(section).toContainText("0 von 2 erledigt");
  await expect
    .poll(async () => (await children(request, kapitel.id)).map((t) => t.title))
    .toEqual(["Gliederung", "Entwurf"]);
  // It takes the campaign along with the tree.
  const [gliederung] = await children(request, kapitel.id);
  expect((await read(request, gliederung!.id)).campaign?.id).toBe(buch.id);

  await section
    .getByRole("button", { name: "Gliederung erledigen", exact: true })
    .click();
  await expect(section).toContainText("1 von 2 erledigt");
  await expect.poll(async () => (await read(request, gliederung!.id)).completed).toBe(true);
  await expect(toast(page)).toContainText("„Gliederung“ erledigt");
  await toast(page).getByRole("button", { name: "Rückgängig", exact: true }).click();
  await expect.poll(async () => (await read(request, gliederung!.id)).completed).toBe(false);
  await expect(section).toContainText("0 von 2 erledigt");

  // "›" opens the Unter-Quest in the same dialog; its card leads back.
  await section
    .getByRole("button", { name: "Entwurf bearbeiten", exact: true })
    .click();
  await expect(dialog.locator('[name="title"]')).toHaveValue("Entwurf");
  const above = dialog.getByRole("region", { name: "Unter-Quest von" });
  await expect(above).toContainText("Buch");
  await expect(dialog.getByLabel("Kampagne · optional")).toHaveCount(0);
  await above.getByRole("button", { name: "Kapitel", exact: true }).click();
  await expect(dialog.locator('[name="title"]')).toHaveValue("Kapitel");
});

test("Editor: Lösen puts an Unter-Quest directly into its campaign, and back", async ({
  page,
  request,
}) => {
  const buch = await create(request, "Buch", { color: "berry" });
  const kapitel = await create(request, "Kapitel", { parentId: buch.id });
  const szene = await create(request, "Szene", { parentId: kapitel.id });
  await openCampaign(page, buch.id);
  const dialog = await editRow(page, szene.id, "Szene");
  await dialog
    .getByRole("region", { name: "Unter-Quest von" })
    .getByRole("button", { name: "Lösen", exact: true })
    .click();
  await expect(dialog.getByLabel("Kampagne · optional")).toHaveValue("Buch");
  await expect.poll(async () => (await read(request, szene.id)).parentId).toBe(buch.id);
  await expect(toast(page)).toContainText("„Szene“ gelöst");
  await toast(page).getByRole("button", { name: "Rückgängig", exact: true }).click();
  await expect.poll(async () => (await read(request, szene.id)).parentId).toBe(kapitel.id);
});

test("Card menu: Unter eine Quest legen …", async ({ page, request, isMobile }) => {
  await create(request, "Steuer");
  const belege = await create(request, "Belege sammeln");
  await page.goto("/");
  await openView(page, "Questlog");
  await cardMenu(page, "Belege sammeln", "Belege sammeln unter eine Quest legen");
  const dialog = page.getByRole("dialog");
  const parent = dialog.getByRole("combobox", { name: "Unter-Quest von" });
  await expect(isMobile ? dialog : parent).toBeFocused();
  await pick(parent, "Steuer");
  await dialog.getByRole("button", { name: "Darunter legen", exact: true }).click();
  await expect(dialog).not.toBeVisible();
  await expect.poll(async () => (await read(request, belege.id)).parentId).not.toBeNull();
  await expect(toast(page)).toContainText("„Belege sammeln“ liegt jetzt unter „Steuer“");
  // Steuer holds a quest now: it is worked on as a campaign, off the Questlog.
  await expect(questlogRow(page, "Steuer")).toHaveCount(0);
  await toast(page).getByRole("button", { name: "Rückgängig", exact: true }).click();
  await expect.poll(async () => (await read(request, belege.id)).parentId).toBeNull();
  await expect(questlogRow(page, "Steuer")).toHaveCount(1);
});

test("Questlog: a card dropped onto the middle of another goes below it", async ({
  page,
  request,
}, info) => {
  test.skip(
    !["chromium", "webkit"].includes(info.project.name),
    "Dragging is covered with the mouse; phones use the same code path by touch.",
  );
  const steuer = await create(request, "Steuer");
  const belege = await create(request, "Belege sammeln");
  await page.goto("/");
  await openView(page, "Questlog");
  const target = questlogRow(page, "Steuer");
  await expect(target).toHaveAttribute("data-nest-label", "Unter „Steuer“ legen");
  await dropCardOn(page, questlogRow(page, "Belege sammeln"), target);
  await expect.poll(async () => (await read(request, belege.id)).parentId).toBe(steuer.id);
  await expect(page.locator(".questlog__status")).toHaveText(
    "„Belege sammeln“ liegt jetzt unter „Steuer“.",
  );
  await toast(page).getByRole("button", { name: "Rückgängig", exact: true }).click();
  await expect.poll(async () => (await read(request, belege.id)).parentId).toBeNull();
});
