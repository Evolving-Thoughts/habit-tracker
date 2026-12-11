import type { APIRequestContext } from "@playwright/test";
import { API_URL } from "./environment";
import { test, expect } from "./fixtures";
import { cardMenu, visit } from "./helpers";

const plan = async (request: APIRequestContext, data: object) => {
  const response = await request.post(`${API_URL}/todos`, { data });
  expect(response.status()).toBe(201);
  return (await response.json()) as { id: number };
};
/** Titles of the Questlog in its stored order. */
const storedQuestlog = async (request: APIRequestContext) => {
  const response = await request.get(`${API_URL}/todos/backlog`);
  expect(response.ok()).toBeTruthy();
  return ((await response.json()) as { title: string }[]).map(
    ({ title }) => title,
  );
};

test("Questlog: sorted by campaign, each group folds, here and in the Plan's column", async ({
  page,
  request,
}, info) => {
  const book = await plan(request, { title: "Buch schreiben" });
  // Stored order mixes the groups.
  await plan(request, { title: "Kapitel", parentId: book.id });
  await plan(request, { title: "Einkaufen" });
  await plan(request, { title: "Lektorat", parentId: book.id });

  await visit(page, "Questlog");
  const heads = page.locator("main h2 .quest-group__toggle");
  await expect(heads).toHaveCount(2);
  await expect(heads.nth(0)).toContainText("Buch schreiben");
  await expect(heads.nth(1)).toContainText("Ohne Kampagne");
  await expect(page.locator("main li[data-todo-id] h3")).toHaveText([
    "Kapitel",
    "Lektorat",
    "Einkaufen",
  ]);

  // Sorting stays within the group; the whole order is stored grouped.
  await cardMenu(page, "Kapitel", "Kapitel nach unten");
  await expect
    .poll(() => storedQuestlog(request))
    .toEqual(["Lektorat", "Kapitel", "Einkaufen"]);
  await page
    .getByRole("button", { name: "Aktionen für Kapitel", exact: true })
    .click();
  await expect(
    page.getByRole("menuitem", { name: "Kapitel nach unten", exact: true }),
  ).toHaveCount(0);
  await page.keyboard.press("Escape");

  // Folded, the group's quests are gone, also after a reload.
  const bookHead = page.getByRole("button", { name: /Buch schreiben/ });
  await bookHead.click();
  await expect(bookHead).toHaveAttribute("aria-expanded", "false");
  await expect(page.locator("main li[data-todo-id] h3")).toHaveText([
    "Einkaufen",
  ]);
  await page.reload();
  await expect(page.locator("main li[data-todo-id] h3")).toHaveText([
    "Einkaufen",
  ]);

  // The Plan's column shares the fold (on the desktop board; a phone
  // reaches the same column behind its chip).
  if (info.project.name !== "chromium") return;
  await page.goto("/#/plan");
  const column = page.locator("aside.plan-questlog");
  const columnHead = column.getByRole("button", { name: /Buch schreiben/ });
  await expect(columnHead).toHaveAttribute("aria-expanded", "false");
  await expect(column.locator("li[data-todo-id]")).toHaveCount(1);
  await columnHead.click();
  await expect(column.locator("li[data-todo-id] h4")).toHaveText([
    "Lektorat",
    "Kapitel",
    "Einkaufen",
  ]);
});
