import type { APIRequestContext } from "@playwright/test";
import { expect, test } from "./fixtures";
import { API_URL } from "./environment";

/* "#" tags in the quick add (docs/voice-input.md, "Getippt mit „#“"). */

type Quest = {
  title: string;
  parentId: number | null;
  categoryId: number | null;
};
async function quests(request: APIRequestContext): Promise<Quest[]> {
  return (await (await request.get(`${API_URL}/todos`)).json()) as Quest[];
}
type Category = { id: number; name: string };

test("quick add in Heute: # suggests a category, # with a new name creates one", async ({
  page,
  request,
}) => {
  const made = await request.post(`${API_URL}/categories`, {
    data: { name: "Arbeit", color: "pine" },
  });
  expect(made.ok()).toBeTruthy();
  const { id: arbeit } = (await made.json()) as { id: number };

  await page.goto("/");
  const row = page.locator(".quick-add").first();
  const field = row.getByRole("combobox", {
    name: "Quest für heute hinzufügen",
  });

  await field.pressSequentially("Bugfixen #ar");
  const list = row.getByRole("listbox", { name: "Kategorien und Kampagnen" });
  await expect(list.getByRole("option").first()).toContainText("Arbeit");
  await field.press("Enter");
  await expect(field).toHaveValue("Bugfixen #Arbeit ");
  await expect(list).toHaveCount(0);
  await expect(
    row.getByRole("button", { name: "Kategorie: Arbeit, entfernen" }),
  ).toBeVisible();
  await field.press("Enter");
  await expect
    .poll(async () => quests(request))
    .toContainEqual(
      expect.objectContaining({ title: "Bugfixen", categoryId: arbeit }),
    );

  await field.pressSequentially("Kartons packen #umzug");
  await expect(list.getByRole("option")).toHaveText([
    "Neue Kategorie „Umzug“",
    "Neue Kampagne „Umzug“",
  ]);
  await field.press("Enter");
  await field.press("Enter");
  await expect
    .poll(async () => {
      const categories = (await (
        await request.get(`${API_URL}/categories`)
      ).json()) as Category[];
      const umzug = categories.find((category) => category.name === "Umzug");
      return umzug
        ? (await quests(request)).some(
            (quest) =>
              quest.title === "Kartons packen" && quest.categoryId === umzug.id,
          )
        : false;
    })
    .toBe(true);
});
