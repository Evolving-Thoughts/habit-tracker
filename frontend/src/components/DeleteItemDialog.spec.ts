import { enableAutoUnmount, flushPromises, mount } from "@vue/test-utils";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { deleteHabit, deleteTodo, getHabit } from "../api/day-planner.api";
import { aHabit } from "../test/builders";
import { getDeletionPreview } from "../api/todo-hierarchy.api";
import DeleteItemDialog from "./DeleteItemDialog.vue";

vi.mock("../api/day-planner.api", () => ({
  deleteTodo: vi.fn(async () => undefined),
  deleteHabit: vi.fn(async () => undefined),
  getHabit: vi.fn(),
}));
vi.mock("../api/todo-hierarchy.api", () => ({
  getDeletionPreview: vi.fn(),
}));
enableAutoUnmount(afterEach);

const preview = {
  confirmationToken: "t".repeat(64),
  todos: [
    { id: 1, title: "Buch", parentId: null, completed: false },
    { id: 2, title: "Kapitel", parentId: 1, completed: true },
  ],
  timers: [],
};

describe("DeleteItemDialog", () => {
  beforeEach(() => {
    vi.resetAllMocks();
    vi.mocked(getDeletionPreview).mockResolvedValue(preview);
  });

  it("shows what goes with a quest and deletes exactly that after Ja, löschen", async () => {
    const wrapper = mount(DeleteItemDialog, {
      props: {
        target: { kind: "todo", id: 1, title: "Buch" },
        returnFocus: () => null,
      },
    });
    await flushPromises();
    expect(wrapper.text()).toContain("2 Quests werden gelöscht.");
    expect(wrapper.text()).toContain("„Buch“ wirklich löschen?");
    expect(deleteTodo).not.toHaveBeenCalled();
    await wrapper.get('[data-test="confirm-delete"]').trigger("click");
    await flushPromises();
    expect(deleteTodo).toHaveBeenCalledWith(1, "t".repeat(64));
    expect(wrapper.emitted("deleted")).toEqual([[]]);
  });

  it("names a campaign as one, apart from the quests that go with it", async () => {
    const wrapper = mount(DeleteItemDialog, {
      props: {
        target: { kind: "todo", id: 1, title: "Buch", campaign: true },
        returnFocus: () => null,
      },
    });
    await flushPromises();
    expect(wrapper.get("h2").text()).toBe("Kampagne löschen");
    expect(wrapper.text()).toContain(
      "Die Kampagne und 1 Quest werden gelöscht.",
    );
  });

  it("deletes a whole daily after saying so", async () => {
    const wrapper = mount(DeleteItemDialog, {
      props: {
        target: { kind: "habit", id: 10, title: "Joggen" },
        returnFocus: () => null,
      },
    });
    await flushPromises();
    expect(getDeletionPreview).not.toHaveBeenCalled();
    expect(wrapper.get("h2").text()).toBe("Daily löschen");
    expect(wrapper.text()).toContain("Das ganze Daily verschwindet");
    await wrapper.get('[data-test="confirm-delete"]').trigger("click");
    await flushPromises();
    expect(deleteHabit).toHaveBeenCalledWith(10);
    expect(wrapper.emitted("deleted")).toEqual([[]]);
  });

  it("names up to three Dailies that keep the cue as their own words, then how many more", async () => {
    vi.mocked(getHabit).mockResolvedValue(
      aHabit({
        id: 10,
        title: "Zähneputzen",
        followers: ["Dehnen", "Tagesplan", "Wasser", "Lesen"].map(
          (title, id) => ({ id, title }),
        ),
      }),
    );
    const wrapper = mount(DeleteItemDialog, {
      props: {
        target: { kind: "habit", id: 10, title: "Zähneputzen" },
        returnFocus: () => null,
      },
    });
    await flushPromises();
    expect(getHabit).toHaveBeenCalledWith(10);
    expect(
      wrapper.findAll("[data-test='kept-cue'] li").map((line) => line.text()),
    ).toEqual([
      "„Dehnen“ behält „nach Zähneputzen“ als eigene Worte.",
      "„Tagesplan“ behält „nach Zähneputzen“ als eigene Worte.",
      "„Wasser“ behält „nach Zähneputzen“ als eigene Worte.",
      "und 1 weitere.",
    ]);
  });

  it("closes with Nicht löschen and deletes nothing", async () => {
    const wrapper = mount(DeleteItemDialog, {
      props: {
        target: { kind: "todo", id: 1, title: "Buch" },
        returnFocus: () => null,
      },
    });
    await flushPromises();
    await wrapper.get("[data-cancel-delete]").trigger("click");
    expect(wrapper.emitted("close")).toEqual([[]]);
    expect(deleteTodo).not.toHaveBeenCalled();
  });
});
