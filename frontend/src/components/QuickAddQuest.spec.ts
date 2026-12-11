import { enableAutoUnmount, flushPromises, mount } from "@vue/test-utils";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createCategory, getCategories } from "../api/categories.api";
import { createTodo, reorderDay } from "../api/day-planner.api";
import { getTodoHierarchy } from "../api/todo-hierarchy.api";
import { forgetQuestParseContext } from "../composables/useQuestParseContext";
import { aHierarchyTodo, aTodo } from "../test/builders";
import { MicStub, dictate } from "../test/mic-stub";
import { colorOfName } from "../utils/category-mark";
import AppIcon from "./AppIcon.vue";
import QuickAddQuest from "./QuickAddQuest.vue";

vi.mock("../api/day-planner.api", () => ({
  createTodo: vi.fn(),
  reorderDay: vi.fn(),
}));
vi.mock("../api/categories.api", () => ({
  getCategories: vi.fn(),
  createCategory: vi.fn(),
}));
vi.mock("../api/todo-hierarchy.api", () => ({ getTodoHierarchy: vi.fn() }));

enableAutoUnmount(afterEach);

const created = aTodo({
  id: 7,
  title: "Kapitel schreiben",
  scheduledDate: "2026-10-02",
});
const order = [
  { type: "todo" as const, id: 1 },
  { type: "habit" as const, id: 20 },
];

function mountField() {
  const wrapper = mount(QuickAddQuest, {
    props: { date: "2026-10-02", order },
  });
  const type = async (text: string) => {
    await wrapper.get('input[name="quickTitle"]').setValue(text);
    await wrapper.get("form").trigger("submit");
    await flushPromises();
  };
  return { wrapper, type };
}

describe("QuickAddQuest", () => {
  beforeEach(() => {
    localStorage.clear();
    vi.resetAllMocks();
    vi.mocked(createTodo).mockResolvedValue(created);
    vi.mocked(reorderDay).mockResolvedValue(undefined);
    vi.mocked(getTodoHierarchy).mockResolvedValue([]);
    vi.mocked(getCategories).mockResolvedValue([]);
    forgetQuestParseContext();
  });

  it("plans a quest for the day and lets it join the end", async () => {
    const { wrapper, type } = mountField();
    await type("  Kapitel schreiben ");

    expect(createTodo).toHaveBeenCalledWith({
      title: "Kapitel schreiben",
      scheduledDate: "2026-10-02",
      timeOfDay: null,
      plannedDurationMinutes: null,
    });
    expect(reorderDay).not.toHaveBeenCalled();
    expect(wrapper.emitted("created")).toHaveLength(1);
    expect(
      wrapper.get<HTMLInputElement>('input[name="quickTitle"]').element.value,
    ).toBe("");
  });

  it("makes an appointment of a time it reads, on the field's day or today", async () => {
    const { type } = mountField();
    await type("Zahnarzt um 13 Uhr");
    expect(createTodo).toHaveBeenLastCalledWith(
      expect.objectContaining({
        title: "Zahnarzt",
        scheduledDate: "2026-10-02",
        timeOfDay: "13:00",
      }),
    );
    // From the Questlog a time alone plans it for today.
    vi.useFakeTimers({
      now: new Date("2026-11-26T09:00:00Z"),
      toFake: ["Date"],
    });
    try {
      const questlog = mount(QuickAddQuest, { props: { date: null } });
      await questlog.get('input[name="quickTitle"]').setValue("Anruf 15:30");
      await questlog.get("form").trigger("submit");
      await flushPromises();
      expect(createTodo).toHaveBeenLastCalledWith(
        expect.objectContaining({
          title: "Anruf",
          scheduledDate: "2026-11-26",
          timeOfDay: "15:30",
        }),
      );
    } finally {
      vi.useRealTimers();
    }
  });

  it("puts a quest into the Questlog at the head or the end, as chosen", async () => {
    const wrapper = mount(QuickAddQuest, {
      props: { date: null, label: "Quest ins Questlog hinzufügen" },
    });
    const field = wrapper.get('input[name="quickTitle"]');
    expect(field.attributes("aria-label")).toBe(
      "Quest ins Questlog hinzufügen",
    );
    await field.setValue("Steuern");
    await wrapper.get("form").trigger("submit");
    await flushPromises();
    expect(createTodo).toHaveBeenLastCalledWith({
      title: "Steuern",
      scheduledDate: null,
      timeOfDay: null,
      plannedDurationMinutes: null,
      backlogPlace: "bottom",
    });
    await wrapper.get('[aria-label="Oben einfügen"]').trigger("click");
    await field.setValue("Fenster putzen");
    await wrapper.get("form").trigger("submit");
    await flushPromises();
    expect(createTodo).toHaveBeenLastCalledWith(
      expect.objectContaining({ backlogPlace: "top" }),
    );
    // The server places it; no day is sorted.
    expect(reorderDay).not.toHaveBeenCalled();
    expect(wrapper.emitted("created")).toHaveLength(2);
  });

  it("names its two small toggles and which one holds", () => {
    const { wrapper } = mountField();
    const group = wrapper.get('[role="group"]');
    expect(group.attributes("aria-label")).toBe("Neue Quests einfügen");
    expect(
      group
        .findAll("button")
        .map((button) => [
          button.attributes("aria-label"),
          button.attributes("aria-pressed"),
        ]),
    ).toEqual([
      ["Oben einfügen", "false"],
      ["Unten einfügen", "true"],
    ]);
  });

  it("puts the quest in front of the day's order when asked", async () => {
    const { wrapper, type } = mountField();
    await wrapper.get('button[aria-label="Oben einfügen"]').trigger("click");
    expect(
      wrapper
        .get('button[aria-label="Oben einfügen"]')
        .attributes("aria-pressed"),
    ).toBe("true");
    await type("Kapitel schreiben");

    expect(reorderDay).toHaveBeenCalledWith([
      { type: "todo", id: 7 },
      ...order,
    ]);
    expect(wrapper.emitted("created")).toHaveLength(1);
  });

  it("hides its toggles where the view shows the choice once, and still follows it", async () => {
    const wrapper = mount(QuickAddQuest, {
      props: { date: "2026-10-02", order, placeToggle: false },
    });
    expect(wrapper.find('[role="group"]').exists()).toBe(false);
    const shown = mountField().wrapper;
    await shown.get('button[aria-label="Oben einfügen"]').trigger("click");
    await wrapper.get('input[name="quickTitle"]').setValue("Kapitel schreiben");
    await wrapper.get("form").trigger("submit");
    await flushPromises();
    expect(reorderDay).toHaveBeenCalledWith([
      { type: "todo", id: 7 },
      ...order,
    ]);
  });

  it("names its day and joins the end of a day without an order", async () => {
    const wrapper = mount(QuickAddQuest, {
      props: {
        date: "2026-11-19",
        label: "Quest für Donnerstag, 19. Nov. hinzufügen",
      },
    });
    await wrapper.get('button[aria-label="Oben einfügen"]').trigger("click");
    const field = wrapper.get('input[name="quickTitle"]');
    expect(field.attributes("aria-label")).toBe(
      "Quest für Donnerstag, 19. Nov. hinzufügen",
    );
    expect(field.attributes("placeholder")).toBe("Quest hinzufügen …");

    await field.setValue("Geschenk kaufen");
    await wrapper.get("form").trigger("submit");
    await flushPromises();
    expect(createTodo).toHaveBeenCalledWith(
      expect.objectContaining({ scheduledDate: "2026-11-19" }),
    );
    expect(reorderDay).not.toHaveBeenCalled();
    expect(wrapper.emitted("created")).toHaveLength(1);
  });

  it("ignores an empty line", async () => {
    const { wrapper, type } = mountField();
    await type("   ");
    expect(createTodo).not.toHaveBeenCalled();
    expect(wrapper.emitted("created")).toBeUndefined();
  });

  it("keeps the text and says why when creating fails", async () => {
    vi.mocked(createTodo).mockRejectedValueOnce(new Error("Offline"));
    const { wrapper, type } = mountField();
    await type("Kapitel schreiben");

    expect(wrapper.get('[role="alert"]').text()).toBe("Offline");
    expect(
      wrapper.get<HTMLInputElement>('input[name="quickTitle"]').element.value,
    ).toBe("Kapitel schreiben");
    expect(wrapper.emitted("created")).toBeUndefined();
  });

  it("stays open while it saves: the next quest can be typed and follows", async () => {
    let finish!: () => void;
    vi.mocked(createTodo).mockImplementationOnce(
      () => new Promise((resolve) => (finish = () => resolve(created))),
    );
    const { wrapper } = mountField();
    const field = wrapper.get<HTMLInputElement>('input[name="quickTitle"]');
    await field.setValue("Kapitel schreiben");
    await wrapper.get("form").trigger("submit");
    await flushPromises();
    expect(field.element.disabled).toBe(false);
    expect(field.element.value).toBe("");
    await field.setValue("Wäsche");
    await wrapper.get("form").trigger("submit");
    await flushPromises();
    expect(createTodo).toHaveBeenCalledTimes(1);
    finish();
    await flushPromises();
    expect(
      vi.mocked(createTodo).mock.calls.map(([input]) => input.title),
    ).toEqual(["Kapitel schreiben", "Wäsche"]);
    expect(wrapper.emitted("created")).toHaveLength(2);
  });

  it("still shows the new quest when only sorting it to the top fails", async () => {
    vi.mocked(reorderDay).mockRejectedValueOnce(new Error("Offline"));
    const { wrapper, type } = mountField();
    await wrapper.get('button[aria-label="Oben einfügen"]').trigger("click");
    await type("Kapitel schreiben");

    expect(wrapper.emitted("created")).toHaveLength(1);
    expect(wrapper.get('[role="alert"]').text()).toBe("Offline");
  });

  describe("below a campaign (the campaign board)", () => {
    const parent = { id: 1, categoryId: 11 };

    it("creates the quest below the field's campaign, with its category", async () => {
      const wrapper = mount(QuickAddQuest, {
        props: { date: null, parent, placeToggle: false },
      });
      await wrapper.get('input[name="quickTitle"]').setValue("Gliederung");
      await wrapper.get("form").trigger("submit");
      await flushPromises();

      expect(createTodo).toHaveBeenCalledWith({
        title: "Gliederung",
        scheduledDate: null,
        timeOfDay: null,
        plannedDurationMinutes: null,
        parentId: 1,
        categoryId: 11,
        backlogPlace: "bottom",
      });
    });

    it("lets a campaign without a category leave it to the server", async () => {
      const wrapper = mount(QuickAddQuest, {
        props: { date: "2026-10-02", parent: { id: 1, categoryId: null } },
      });
      await wrapper.get('input[name="quickTitle"]').setValue("Gliederung");
      await wrapper.get("form").trigger("submit");
      await flushPromises();

      expect(createTodo).toHaveBeenCalledWith({
        title: "Gliederung",
        scheduledDate: "2026-10-02",
        timeOfDay: null,
        plannedDurationMinutes: null,
        parentId: 1,
      });
    });
  });

  describe("day and duration in the text", () => {
    // Tuesday, 24 Nov 2026, in Berlin: "morgen" is Wednesday the 25th.
    beforeEach(() => {
      vi.useFakeTimers({ toFake: ["Date"] });
      vi.setSystemTime(new Date("2026-11-24T10:00:00Z"));
    });
    afterEach(() => vi.useRealTimers());

    function mountWithMic(date: string | null = "2026-11-24") {
      return mount(QuickAddQuest, {
        props: { date, order },
        global: { stubs: { MicButton: MicStub } },
      });
    }
    const chips = (wrapper: ReturnType<typeof mountWithMic>) =>
      wrapper.findAll(".parse-chip").map((chip) => ({
        text: chip.text(),
        name: chip.attributes("aria-label"),
      }));

    it("shows what it read as chips and plans the quest for that day, with its duration", async () => {
      const wrapper = mountWithMic();
      await wrapper.get('button[aria-label="Oben einfügen"]').trigger("click");
      const field = wrapper.get('input[name="quickTitle"]');
      await field.setValue("Steuererklärung morgen 30 Minuten");
      expect(chips(wrapper)).toEqual([
        { text: "morgen", name: "Tag: morgen, entfernen" },
        { text: "30 Min.", name: "Dauer: 30 Min., entfernen" },
      ]);
      // The text stays as typed until it is added.
      expect((field.element as HTMLInputElement).value).toBe(
        "Steuererklärung morgen 30 Minuten",
      );

      await wrapper.get("form").trigger("submit");
      await flushPromises();
      expect(createTodo).toHaveBeenCalledWith({
        title: "Steuererklärung",
        scheduledDate: "2026-11-25",
        timeOfDay: null,
        plannedDurationMinutes: 30,
      });
      // Another day than this row's: its order is not touched.
      expect(reorderDay).not.toHaveBeenCalled();
      expect(wrapper.get(".quick-add__notice").text()).toBe(
        "Für morgen eingeplant.",
      );
      expect(wrapper.findAll(".parse-chip")).toHaveLength(0);
    });

    it("keeps a discarded chip's words in the title and the row's day", async () => {
      const wrapper = mountWithMic();
      const field = wrapper.get('input[name="quickTitle"]');
      await field.setValue("Wäsche morgen");
      await wrapper
        .get('[aria-label="Tag: morgen, entfernen"]')
        .trigger("click");
      expect(wrapper.findAll(".parse-chip")).toHaveLength(0);
      expect((field.element as HTMLInputElement).value).toBe("Wäsche morgen");
      // Typing on does not bring the chip back.
      await field.setValue("Wäsche morgen abholen");
      expect(wrapper.findAll(".parse-chip")).toHaveLength(0);

      await wrapper.get("form").trigger("submit");
      await flushPromises();
      expect(createTodo).toHaveBeenCalledWith(
        expect.objectContaining({
          title: "Wäsche morgen abholen",
          scheduledDate: "2026-11-24",
        }),
      );
    });

    it("says a day typed into the Questlog plans the quest out of it", async () => {
      const wrapper = mountWithMic(null);
      await wrapper
        .get('input[name="quickTitle"]')
        .setValue("Rasen mähen am 3.12.");
      expect(chips(wrapper)).toEqual([
        {
          text: "→ Do., 3.12.",
          name: "Tag: Do., 3.12., plant sie ein statt ins Questlog, entfernen",
        },
      ]);
      await wrapper.get("form").trigger("submit");
      await flushPromises();
      // Planned for the day, so no place in the Questlog is asked for.
      expect(createTodo).toHaveBeenCalledWith({
        title: "Rasen mähen",
        scheduledDate: "2026-12-03",
        timeOfDay: null,
        plannedDurationMinutes: null,
      });
    });

    it("takes a duration alone and keeps the row's day", async () => {
      const wrapper = mountWithMic();
      await wrapper
        .get('input[name="quickTitle"]')
        .setValue("Lesen eine halbe Stunde");
      await wrapper.get("form").trigger("submit");
      await flushPromises();
      expect(createTodo).toHaveBeenCalledWith(
        expect.objectContaining({
          title: "Lesen",
          scheduledDate: "2026-11-24",
          plannedDurationMinutes: 30,
        }),
      );
      expect(wrapper.get(".quick-add__notice").text()).toBe("");
    });

    it("puts dictated text into the field, after what is typed", async () => {
      const wrapper = mountWithMic();
      const field = wrapper.get<HTMLInputElement>('input[name="quickTitle"]');
      expect(wrapper.getComponent(MicStub).props()).toMatchObject({
        mode: "short",
        placement: "field",
        label: "Quest diktieren",
      });
      await dictate(wrapper, "Steuererklärung morgen 30 Minuten");
      expect(field.element.value).toBe("Steuererklärung morgen 30 Minuten");
      expect(wrapper.findAll(".parse-chip")).toHaveLength(2);

      await field.setValue("Steuer  ");
      await dictate(wrapper, "sortieren");
      expect(field.element.value).toBe("Steuer sortieren");
    });
  });
  describe("campaign and category in the text", () => {
    beforeEach(() => {
      vi.useFakeTimers({ toFake: ["Date"] });
      vi.setSystemTime(new Date("2026-11-24T10:00:00Z"));
      vi.mocked(getTodoHierarchy).mockResolvedValue([
        aHierarchyTodo({
          id: 1,
          title: "Buch schreiben",
          icon: "book",
          color: "pine",
          isCampaign: true,
          categoryId: 11,
        }),
        aHierarchyTodo({ id: 2, title: "Kapitel 3", parentId: 1 }),
        // Done: no longer a place for new quests.
        aHierarchyTodo({
          id: 3,
          title: "Umzug",
          color: "plum",
          isCampaign: true,
          completed: true,
        }),
        // A loose quest is no campaign.
        aHierarchyTodo({ id: 4, title: "Steuer" }),
      ]);
      vi.mocked(getCategories).mockResolvedValue([
        { id: 10, name: "Sport", color: "pine" },
        { id: 11, name: "Schreiben" },
      ]);
    });
    afterEach(() => vi.useRealTimers());

    function mountAt(date: string | null = "2026-11-24") {
      return mount(QuickAddQuest, {
        props: { date, order },
        global: { stubs: { MicButton: MicStub } },
      });
    }
    async function typeIn(
      wrapper: ReturnType<typeof mountAt>,
      text: string,
    ): Promise<void> {
      await wrapper.get('input[name="quickTitle"]').setValue(text);
      await flushPromises();
    }
    const chipNames = (wrapper: ReturnType<typeof mountAt>) =>
      wrapper
        .findAll(".parse-chip")
        .map((chip) => chip.attributes("aria-label"));

    it("shows the campaign as a chip and creates the quest below it, with its category", async () => {
      const wrapper = mountAt();
      await typeIn(
        wrapper,
        "Kapitel 4 gliedern Kampagne Buch schreiben morgen",
      );
      expect(chipNames(wrapper)).toEqual([
        "Kampagne: Buch schreiben, entfernen",
        "Tag: morgen, entfernen",
      ]);
      const chip = wrapper.get('[data-kind="campaign"]');
      expect(chip.text()).toBe("Kampagne: Buch schreiben");
      // Its own symbol and the name, never its colour alone.
      expect(chip.findComponent(AppIcon).props("name")).toBe("book");

      await wrapper.get("form").trigger("submit");
      await flushPromises();
      expect(createTodo).toHaveBeenCalledWith({
        title: "Kapitel 4 gliedern",
        scheduledDate: "2026-11-25",
        timeOfDay: null,
        plannedDurationMinutes: null,
        parentId: 1,
        categoryId: 11,
      });
    });

    // Which category wins is told in useQuestFromText.spec.ts (`placeFromText`).
    it("shows a named category beside the campaign, with its colour mark", async () => {
      const wrapper = mountAt();
      await typeIn(
        wrapper,
        "Laufen gehen für Buch schreiben in der Kategorie Sport",
      );
      expect(chipNames(wrapper)).toEqual([
        "Kampagne: Buch schreiben, entfernen",
        "Kategorie: Sport, entfernen",
      ]);
      expect(
        wrapper
          .get('[data-kind="category"] .parse-chip__mark')
          .attributes("style"),
      ).toContain("--mark: var(--color-mark-pine)");
    });

    it("keeps a quest under a campaign in the Questlog, so its chip moves nothing", async () => {
      const wrapper = mountAt(null);
      await typeIn(
        wrapper,
        "Gliederung Kategorie Schreiben Kampagne Buch schreiben",
      );
      expect(wrapper.findAll(".parse-chip").map((chip) => chip.text())).toEqual(
        ["Kategorie: Schreiben", "Kampagne: Buch schreiben"],
      );
      await wrapper.get("form").trigger("submit");
      await flushPromises();
      expect(createTodo).toHaveBeenCalledWith({
        title: "Gliederung",
        scheduledDate: null,
        timeOfDay: null,
        plannedDurationMinutes: null,
        parentId: 1,
        categoryId: 11,
        backlogPlace: "bottom",
      });
    });

    it("names only open campaigns, never a done one or a loose quest", async () => {
      const wrapper = mountAt();
      // The done "Umzug" is no match: the name is offered as a new one.
      await typeIn(wrapper, "Kisten Kampagne Umzug");
      expect(chipNames(wrapper)).toEqual([
        "Neue Kampagne: Umzug, wird beim Anlegen erstellt, entfernen",
      ]);
      await typeIn(wrapper, "Belege für Steuer");
      expect(wrapper.findAll(".parse-chip")).toHaveLength(0);
    });

    it("loads the lists once a text could name one, once for every field", async () => {
      const first = mountAt();
      const second = mountAt("2026-11-25");
      await typeIn(first, "Wäsche morgen");
      expect(getTodoHierarchy).not.toHaveBeenCalled();
      await typeIn(first, "Wäsche Kategorie");
      await typeIn(first, "Wäsche Kategorie Sport");
      await typeIn(second, "Laufen Kategorie Sport");
      expect(getTodoHierarchy).toHaveBeenCalledTimes(1);
      expect(getCategories).toHaveBeenCalledTimes(1);
      expect(chipNames(second)).toEqual(["Kategorie: Sport, entfernen"]);
    });

    it("adds the quest without names when the lists cannot be read", async () => {
      vi.mocked(getTodoHierarchy).mockRejectedValue(new Error("Offline"));
      const wrapper = mountAt();
      await typeIn(wrapper, "Kapitel Kampagne Buch schreiben");
      expect(wrapper.findAll(".parse-chip")).toHaveLength(0);
      await wrapper.get("form").trigger("submit");
      await flushPromises();
      expect(createTodo).toHaveBeenCalledWith(
        expect.objectContaining({ title: "Kapitel Kampagne Buch schreiben" }),
      );
      expect(wrapper.find('[role="alert"]').exists()).toBe(false);
    });

    describe("a name that matches none", () => {
      const campaignRow = (
        id: number,
        title: string,
        categoryId: number | null,
      ) => ({
        ...created,
        id,
        title,
        scheduledDate: null,
        color: colorOfName(title),
        categoryId,
      });
      const firstCall = (fn: (...args: never[]) => unknown) =>
        vi.mocked(fn).mock.invocationCallOrder[0]!;

      it("offers a new category as a chip apart from a match and creates it first", async () => {
        vi.mocked(createCategory).mockResolvedValue({
          id: 12,
          name: "Haushalt",
        });
        const changed = vi.fn();
        window.addEventListener("timer-data-changed", changed);
        const wrapper = mountAt();
        await typeIn(wrapper, "Wäsche waschen Kategorie Haushalt morgen");
        expect(chipNames(wrapper)).toEqual([
          "Neue Kategorie: Haushalt, wird beim Anlegen erstellt, entfernen",
          "Tag: morgen, entfernen",
        ]);
        const chip = wrapper.get('[data-kind="category"]');
        expect(chip.text()).toBe("Neue Kategorie: Haushalt");
        expect(chip.attributes("data-new")).toBe("");
        expect(chip.classes()).toContain("parse-chip--new");
        // A plus instead of the mark: never colour alone.
        expect(chip.findComponent(AppIcon).props("name")).toBe("plus");
        expect(chip.find(".parse-chip__mark").exists()).toBe(false);

        await wrapper.get("form").trigger("submit");
        await flushPromises();
        expect(createCategory).toHaveBeenCalledWith("Haushalt");
        expect(createTodo).toHaveBeenCalledTimes(1);
        expect(createTodo).toHaveBeenCalledWith({
          title: "Wäsche waschen",
          scheduledDate: "2026-11-25",
          timeOfDay: null,
          plannedDurationMinutes: null,
          categoryId: 12,
        });
        expect(firstCall(createCategory)).toBeLessThan(firstCall(createTodo));
        expect(changed).toHaveBeenCalled();
        window.removeEventListener("timer-data-changed", changed);
        expect(wrapper.find('[role="alert"]').exists()).toBe(false);
      });

      it("creates a new campaign as the field Kampagne does, then the quest below it, both with the category named", async () => {
        vi.mocked(createTodo).mockResolvedValueOnce(
          campaignRow(50, "Neue Wohnung", 10),
        );
        const wrapper = mountAt();
        await typeIn(
          wrapper,
          "Kisten packen Kampagne neue Wohnung Kategorie Sport",
        );
        expect(chipNames(wrapper)).toEqual([
          "Neue Kampagne: Neue Wohnung, wird beim Anlegen erstellt, entfernen",
          "Kategorie: Sport, entfernen",
        ]);
        await wrapper.get("form").trigger("submit");
        await flushPromises();
        expect(createTodo).toHaveBeenNthCalledWith(1, {
          title: "Neue Wohnung",
          scheduledDate: null,
          timeOfDay: null,
          plannedDurationMinutes: null,
          color: colorOfName("Neue Wohnung"),
          categoryId: 10,
        });
        expect(createTodo).toHaveBeenNthCalledWith(2, {
          title: "Kisten packen",
          scheduledDate: "2026-11-24",
          timeOfDay: null,
          plannedDurationMinutes: null,
          parentId: 50,
          categoryId: 10,
        });
        expect(createCategory).not.toHaveBeenCalled();
      });

      it("gives a new campaign without a category none, and its quest neither", async () => {
        vi.mocked(createTodo).mockResolvedValueOnce(
          campaignRow(50, "Umzug", null),
        );
        const wrapper = mountAt();
        await typeIn(wrapper, "Kisten Kampagne Umzug");
        await wrapper.get("form").trigger("submit");
        await flushPromises();
        expect(createTodo).toHaveBeenNthCalledWith(1, {
          title: "Umzug",
          scheduledDate: null,
          timeOfDay: null,
          plannedDurationMinutes: null,
          color: colorOfName("Umzug"),
        });
        expect(createTodo).toHaveBeenNthCalledWith(2, {
          title: "Kisten",
          scheduledDate: "2026-11-24",
          timeOfDay: null,
          plannedDurationMinutes: null,
          parentId: 50,
        });
      });

      it("creates no quest when the category fails, and keeps the text", async () => {
        vi.mocked(createCategory).mockRejectedValue(
          new Error("Diese Kategorie gibt es bereits."),
        );
        const wrapper = mountAt();
        await typeIn(wrapper, "Wäsche Kategorie Haushalt");
        await wrapper.get("form").trigger("submit");
        await flushPromises();
        expect(wrapper.get('[role="alert"]').text()).toBe(
          "Die Kategorie „Haushalt“ konnte nicht angelegt werden, die Quest ist nicht erstellt. Diese Kategorie gibt es bereits.",
        );
        expect(createTodo).not.toHaveBeenCalled();
        expect(
          wrapper.get<HTMLInputElement>('input[name="quickTitle"]').element
            .value,
        ).toBe("Wäsche Kategorie Haushalt");
        expect(wrapper.emitted("created")).toBeUndefined();
      });

      it("knows a category created before a failed campaign and never creates it twice", async () => {
        vi.mocked(createCategory).mockImplementation(async () => {
          // From now on the server's list has it too.
          vi.mocked(getCategories).mockResolvedValue([
            { id: 12, name: "Haushalt" },
          ] as never);
          return { id: 12, name: "Haushalt" } as never;
        });
        vi.mocked(createTodo).mockRejectedValueOnce(new Error("Offline"));
        const wrapper = mountAt();
        await typeIn(wrapper, "Kisten Kampagne Umzug Kategorie Haushalt");
        await wrapper.get("form").trigger("submit");
        await flushPromises();
        expect(wrapper.get('[role="alert"]').text()).toBe(
          "Die Kampagne „Umzug“ konnte nicht angelegt werden, die Quest ist nicht erstellt. Offline",
        );
        expect(createTodo).toHaveBeenCalledTimes(1);
        // The category exists now: the same text names it.
        expect(chipNames(wrapper)).toEqual([
          "Neue Kampagne: Umzug, wird beim Anlegen erstellt, entfernen",
          "Kategorie: Haushalt, entfernen",
        ]);

        vi.mocked(createTodo).mockResolvedValueOnce(
          campaignRow(50, "Umzug", 12),
        );
        await wrapper.get("form").trigger("submit");
        await flushPromises();
        expect(createCategory).toHaveBeenCalledTimes(1);
        expect(createTodo).toHaveBeenLastCalledWith(
          expect.objectContaining({
            title: "Kisten",
            parentId: 50,
            categoryId: 12,
          }),
        );
      });

      it("offers nothing new while the lists are unknown", async () => {
        vi.mocked(getCategories).mockRejectedValue(new Error("Offline"));
        const wrapper = mountAt();
        await typeIn(wrapper, "Wäsche Kategorie Haushalt");
        expect(wrapper.findAll(".parse-chip")).toHaveLength(0);
      });
    });
  });
});

describe("QuickAddQuest: # tags", () => {
  beforeEach(() => {
    localStorage.clear();
    vi.resetAllMocks();
    forgetQuestParseContext();
    vi.mocked(createTodo).mockResolvedValue(created);
    vi.mocked(getTodoHierarchy).mockResolvedValue([
      aHierarchyTodo({
        id: 1,
        title: "Buch schreiben",
        isCampaign: true,
        categoryId: null,
      }),
    ]);
    vi.mocked(getCategories).mockResolvedValue([
      { id: 10, name: "Arbeit", color: "pine" },
      { id: 11, name: "Release" },
    ]);
  });

  function mountTags() {
    const wrapper = mount(QuickAddQuest, {
      props: { date: "2026-11-24", order },
      global: { stubs: { MicButton: MicStub } },
    });
    const input = wrapper.get<HTMLInputElement>('input[name="quickTitle"]');
    const typeIn = async (text: string) => {
      await input.setValue(text);
      await flushPromises();
    };
    const rows = () =>
      wrapper.findAll('[role="option"]').map((row) => row.text());
    return { wrapper, input, typeIn, rows };
  }

  it("suggests categories and campaigns after a #, filtered as it is typed", async () => {
    const { input, typeIn, rows } = mountTags();
    await typeIn("Bugfixen #");
    expect(rows()).toEqual([
      "ArbeitKategorie",
      "ReleaseKategorie",
      "Buch schreibenKampagne",
    ]);
    expect(input.attributes("aria-expanded")).toBe("true");
    await typeIn("Bugfixen #re");
    expect(rows()).toEqual([
      "ReleaseKategorie",
      "Neue Kategorie „Re“",
      "Neue Kampagne „Re“",
    ]);
  });

  it("writes the picked name into the field and shows it as a chip", async () => {
    const { wrapper, input, typeIn } = mountTags();
    await typeIn("Kapitel #bu");
    await input.trigger("keydown", { key: "Enter" });
    await flushPromises();
    expect(input.element.value).toBe("Kapitel #Buch schreiben ");
    await input.trigger("keyup", { key: "Enter" });
    expect(wrapper.find('[role="listbox"]').exists()).toBe(false);
    expect(wrapper.get('[data-kind="campaign"]').text()).toContain(
      "Buch schreiben",
    );
    expect(createTodo).not.toHaveBeenCalled();
  });

  it("adds the quest with the tagged category on Enter once the name is typed out", async () => {
    const { wrapper, typeIn } = mountTags();
    await typeIn("Bugfixen #Arbeit");
    expect(wrapper.find('[role="listbox"]').exists()).toBe(false);
    await wrapper.get("form").trigger("submit");
    await flushPromises();
    expect(createTodo).toHaveBeenCalledWith(
      expect.objectContaining({ title: "Bugfixen", categoryId: 10 }),
    );
  });

  it("offers a new name as category or campaign and creates the chosen one", async () => {
    vi.mocked(createCategory).mockResolvedValue({ id: 12, name: "Umzug" });
    const { wrapper, input, typeIn, rows } = mountTags();
    await typeIn("Kartons packen #umzug");
    expect(rows()).toEqual(["Neue Kategorie „Umzug“", "Neue Kampagne „Umzug“"]);
    await input.trigger("keydown", { key: "Enter" });
    await flushPromises();
    expect(input.element.value).toBe("Kartons packen #Umzug ");
    // The caret now stands after the new name: the list stays shut.
    await input.trigger("keyup", { key: "Enter" });
    expect(wrapper.find('[role="listbox"]').exists()).toBe(false);
    expect(wrapper.get('[data-kind="category"]').attributes("data-new")).toBe(
      "",
    );
    await wrapper.get("form").trigger("submit");
    await flushPromises();
    expect(createCategory).toHaveBeenCalledWith("Umzug");
    expect(createTodo).toHaveBeenCalledWith(
      expect.objectContaining({ title: "Kartons packen", categoryId: 12 }),
    );
  });

  it("wanders with the arrows and closes on Escape until a new tag", async () => {
    const { wrapper, input, typeIn } = mountTags();
    await typeIn("Bugfixen #");
    await input.trigger("keydown", { key: "ArrowDown" });
    const active = wrapper.get(".tag-list__option--active");
    expect(active.text()).toContain("Release");
    expect(input.attributes("aria-activedescendant")).toBe(
      active.attributes("id"),
    );
    await input.trigger("keydown", { key: "Escape" });
    expect(wrapper.find('[role="listbox"]').exists()).toBe(false);
    await typeIn("Bugfixen #ar");
    expect(wrapper.find('[role="listbox"]').exists()).toBe(false);
    await typeIn("Bugfixen #ar #");
    expect(wrapper.find('[role="listbox"]').exists()).toBe(true);
  });
});
