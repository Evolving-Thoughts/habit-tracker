import { test, expect } from "./fixtures";
import {
  cardMenu,
  createTodo,
  today,
  visit,
  list,
  openView,
  showResolved,
} from "./helpers";
import { API_URL } from "./environment";

test("Questlog: create, persist, rename, complete/reopen and confirmed delete", async ({
  page,
  request,
  isMobile,
}) => {
  await visit(page, "Questlog");
  await createTodo(page, "NestJS lernen");
  await page.reload();
  await openView(page, "Questlog");
  await expect(
    page.getByRole("heading", { name: "NestJS lernen", exact: true }),
  ).toBeVisible();
  await page
    .getByRole("button", { name: "NestJS lernen bearbeiten", exact: true })
    .click();
  const dialog = page.getByRole("dialog");
  // Touch screens keep the keyboard closed until a field is tapped.
  await expect(
    isMobile ? dialog : dialog.locator('[name="title"]'),
  ).toBeFocused();
  // The Questlog edits in the shared editor, with Warum and Gehört zu.
  await expect(dialog.getByLabel("Gehört zu · optional")).toBeVisible();
  await dialog.locator('[name="title"]').fill("TypeScript lernen");
  await dialog.getByRole("button", { name: "Speichern", exact: true }).click();
  await expect(dialog).not.toBeVisible();
  await expect(
    page.getByRole("button", {
      name: "TypeScript lernen bearbeiten",
      exact: true,
    }),
  ).toBeFocused();
  await page
    .getByRole("button", { name: "TypeScript lernen erledigen", exact: true })
    .click();
  await expect(
    page.getByRole("heading", { name: "TypeScript lernen", exact: true }),
  ).toHaveCount(0);
  // The tick folds the item away and offers the same undo as Today.
  await expect(
    page
      .getByRole("status")
      .filter({ hasText: "„TypeScript lernen“ erledigt" }),
  ).toBeVisible();
  await expect(
    page.getByRole("button", { name: "1 erledigt", exact: true }),
  ).toHaveAttribute("aria-expanded", "false");
  await openView(page, "Heute");
  await showResolved(page);
  await expect(
    page.getByRole("button", {
      name: "TypeScript lernen wieder öffnen",
      exact: true,
    }),
  ).toBeVisible();
  expect((await list(request, "todos"))[0]).toMatchObject({
    title: "TypeScript lernen",
    completed: true,
    scheduledDate: null,
    completedAt: expect.any(String),
    plannedDurationMinutes: 30,
  });
  await page
    .getByRole("button", {
      name: "TypeScript lernen wieder öffnen",
      exact: true,
    })
    .click();
  // click() waits for the DOM action, not for the asynchronous PATCH/reload.
  // An unscheduled reopened Todo must disappear from Today before the next step.
  await expect(
    page.getByRole("heading", { name: "TypeScript lernen", exact: true }),
  ).toHaveCount(0);
  await openView(page, "Questlog");
  await page
    .getByRole("button", { name: "TypeScript lernen bearbeiten", exact: true })
    .click();
  await dialog.locator('[data-test="request-delete"]').click();
  await dialog.locator('[data-test="cancel-delete"]').click();
  await expect(dialog.locator('[data-test="request-delete"]')).toBeVisible();
  expect(await list(request, "todos")).toHaveLength(1);
  await dialog.locator('[data-test="request-delete"]').click();
  await dialog.locator('[data-test="confirm-delete"]').click();
  await expect(dialog).not.toBeVisible();
  await expect(page.locator(".create-button")).toBeFocused();
  expect(await list(request, "todos")).toEqual([]);
});

test("Today: create scheduled Quest, edit, complete/reopen and delete", async ({
  page,
  request,
}) => {
  const date = await today(request);
  await visit(page, "Heute");
  await createTodo(page, "Heute schreiben", date);
  await expect(
    page.getByRole("heading", { name: "Heute schreiben", exact: true }),
  ).toBeVisible();
  await page
    .getByRole("button", { name: "Heute schreiben bearbeiten", exact: true })
    .click();
  const dialog = page.getByRole("dialog");
  await dialog.locator('[name="duration"]').fill("45");
  await dialog.getByRole("button", { name: "Speichern", exact: true }).click();
  await expect(dialog).not.toBeVisible();
  expect((await list(request, "todos"))[0]).toMatchObject({
    plannedDurationMinutes: 45,
  });
  await page
    .getByRole("button", { name: "Heute schreiben erledigen", exact: true })
    .click();
  await showResolved(page);
  await expect(
    page.getByRole("button", {
      name: "Heute schreiben wieder öffnen",
      exact: true,
    }),
  ).toBeVisible();
  await page
    .getByRole("button", { name: "Heute schreiben wieder öffnen", exact: true })
    .click();
  await page
    .getByRole("button", { name: "Heute schreiben bearbeiten", exact: true })
    .click();
  await dialog.locator('[data-test="request-delete"]').click();
  await dialog.locator('[data-test="confirm-delete"]').click();
  await expect(dialog).not.toBeVisible();
  await expect(
    page.getByRole("heading", { name: "Heute schreiben", exact: true }),
  ).toHaveCount(0);
  expect(await list(request, "todos")).toEqual([]);
});

test("scheduling a Questlog Quest moves it into Today", async ({
  page,
  request,
}) => {
  const date = await today(request);
  await visit(page, "Questlog");
  await createTodo(page, "Geplantes Quest");
  await page
    .getByRole("button", { name: "Geplantes Quest bearbeiten", exact: true })
    .click();
  const dialog = page.getByRole("dialog");
  await dialog.locator('[name="scheduledDate"]').fill(date);
  await dialog.getByRole("button", { name: "Speichern", exact: true }).click();
  await expect(dialog).not.toBeVisible();
  await expect(
    page.getByRole("heading", { name: "Geplantes Quest", exact: true }),
  ).toHaveCount(0);
  await openView(page, "Heute");
  await expect(
    page.getByRole("heading", { name: "Geplantes Quest", exact: true }),
  ).toBeVisible();
});

test("invalid Quest creation stays open without writing; Escape returns to plus", async ({
  page,
  request,
}) => {
  await visit(page, "Questlog");
  await page.locator(".create-button").click();
  const dialog = page.getByRole("dialog");
  await dialog
    .getByRole("button", { name: "Quest erstellen", exact: true })
    .click();
  await expect(dialog.getByRole("alert")).toBeVisible();
  expect(await list(request, "todos")).toEqual([]);
  await page.keyboard.press("Escape");
  await expect(dialog).not.toBeVisible();
  await expect(page.locator(".create-button")).toBeFocused();
});

test("switching back to Questlog before reopen finishes refreshes it after the write", async ({
  page,
  request,
  context,
  browserName,
}) => {
  test.skip(
    browserName === "webkit",
    "context.route fängt Anfragen des Service Workers nur in Chromium ab",
  );
  const created = await request.post(`${API_URL}/todos`, {
    data: { title: "Verzögertes Quest" },
  });
  expect(created.status()).toBe(201);
  const todo = (await created.json()) as { id: number };
  expect(
    (
      await request.patch(`${API_URL}/todos/${todo.id}`, {
        data: { completed: true },
      })
    ).status(),
  ).toBe(200);
  await visit(page, "Heute");
  await showResolved(page);
  let release!: () => void;
  let entered!: () => void;
  const gate = new Promise<void>((resolve) => {
    release = resolve;
  });
  const started = new Promise<void>((resolve) => {
    entered = resolve;
  });
  // A controlled PWA fetch is owned by the Service Worker. Page routing cannot
  // delay its network request; context routing covers worker and frame requests.
  await page.waitForFunction(() => navigator.serviceWorker.controller !== null);
  await context.route(`**/todos/${todo.id}`, async (route) => {
    if (route.request().method() !== "PATCH") {
      await route.continue();
      return;
    }
    entered();
    await gate;
    await route.continue();
  });
  try {
    await page
      .getByRole("button", {
        name: "Verzögertes Quest wieder öffnen",
        exact: true,
      })
      .click();
    await started;
    await openView(page, "Questlog");
    // Prove that the newly mounted Dump first reads the old completed state.
    await expect(
      page.getByText("Dein Questlog ist leer.", { exact: true }),
    ).toBeVisible();
    release();
    await expect(
      page.getByRole("button", {
        name: "Verzögertes Quest bearbeiten",
        exact: true,
      }),
    ).toBeVisible();
    expect((await list(request, "todos"))[0]).toMatchObject({
      completed: false,
      completedAt: null,
      scheduledDate: null,
    });
  } finally {
    release();
    await context.unrouteAll({ behavior: "wait" });
  }
});

test("Questlog: a quest becomes a Daily in its editor, another goes from its menu", async ({
  page,
  request,
}) => {
  await visit(page, "Questlog");
  await createTodo(page, "Morgens lesen");
  await createTodo(page, "Altpapier");

  await page
    .getByRole("button", { name: "Morgens lesen bearbeiten", exact: true })
    .click();
  const dialog = page.getByRole("dialog");
  await dialog.getByRole("radio", { name: "Daily", exact: true }).check();
  await expect(dialog.locator('[name="title"]')).toHaveValue("Morgens lesen");
  await expect(dialog).toContainText("die Quest „Morgens lesen“ wird gelöscht");
  await dialog
    .getByRole("button", { name: "Als Daily speichern", exact: true })
    .click();
  await expect(dialog).not.toBeVisible();
  expect((await list(request, "habits")).map((habit: { title: string }) => habit.title)).toEqual([
    "Morgens lesen",
  ]);
  expect((await list(request, "todos")).map((todo: { title: string }) => todo.title)).toEqual([
    "Altpapier",
  ]);

  await cardMenu(page, "Altpapier", "Altpapier löschen");
  await expect(dialog).toContainText("„Altpapier“ wirklich löschen?");
  await dialog.getByRole("button", { name: "Ja, löschen", exact: true }).click();
  await expect(dialog).not.toBeVisible();
  expect(await list(request, "todos")).toEqual([]);
});
