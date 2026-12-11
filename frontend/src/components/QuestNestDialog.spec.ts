import { enableAutoUnmount, flushPromises, mount } from "@vue/test-utils";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { defineComponent, h } from "vue";
import { updateTodo } from "../api/day-planner.api";
import { getTodoHierarchy } from "../api/todo-hierarchy.api";
import { aHierarchyTodo } from "../test/builders";
import { choose } from "../test/combobox";
import QuestNestDialog from "./QuestNestDialog.vue";
import TicksProvider from "./TicksProvider.vue";

vi.mock("../api/day-planner.api", () => ({ updateTodo: vi.fn() }));
vi.mock("../api/todo-hierarchy.api", () => ({ getTodoHierarchy: vi.fn() }));
enableAutoUnmount(afterEach);

const BUCH = { id: 1, title: "Buch", color: "pine", icon: null };
const TREE = [
  aHierarchyTodo({ id: 1, title: "Buch", isCampaign: true, color: "pine" }),
  aHierarchyTodo({ id: 2, title: "Kapitel", parentId: 1, campaign: BUCH }),
  aHierarchyTodo({ id: 3, title: "Szene", parentId: 2, campaign: BUCH }),
  aHierarchyTodo({ id: 4, title: "Zahnarzt" }),
  aHierarchyTodo({ id: 5, title: "Steuer" }),
];

function render(todoId: number, title: string) {
  return mount(
    defineComponent({
      setup: () => () =>
        h(TicksProvider, null, () =>
          h(QuestNestDialog, {
            todoId,
            title,
            returnFocus: () => null,
            onMoved: () => moved(),
          }),
        ),
    }),
    { attachTo: document.body },
  );
}
const moved = vi.fn();
const options = () =>
  [...document.querySelectorAll("#quest-nest-parent ~ ul [role=option]")].map(
    (option) => option.textContent?.trim(),
  );

describe("QuestNestDialog", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.mocked(getTodoHierarchy).mockResolvedValue(TREE);
    vi.mocked(updateTodo).mockResolvedValue(TREE[3]!);
  });

  it("offers open quests that are no campaign, never itself or below it", async () => {
    render(2, "Kapitel");
    await flushPromises();
    expect(options()).toEqual(["Zahnarzt", "Steuer"]);
  });

  it("puts the quest below the chosen one and offers the way back", async () => {
    const wrapper = render(4, "Zahnarzt");
    await flushPromises();
    expect(options()).toContain("Buch › Kapitel › Szene");
    const dialog = wrapper.findComponent(QuestNestDialog);
    await choose(dialog, "#quest-nest-parent", "Szene");
    await dialog.get("form").trigger("submit");
    await flushPromises();
    expect(updateTodo).toHaveBeenCalledWith(4, { parentId: 3 });
    expect(moved).toHaveBeenCalled();
    const toast = wrapper.get(".undo-toast__body");
    expect(toast.text()).toContain("„Zahnarzt“ liegt jetzt unter „Szene“");
    await toast.get("button").trigger("click");
    await flushPromises();
    expect(updateTodo).toHaveBeenLastCalledWith(4, { parentId: null });
  });

  it("asks for a choice before it moves anything", async () => {
    const wrapper = render(4, "Zahnarzt");
    await flushPromises();
    await wrapper.findComponent(QuestNestDialog).get("form").trigger("submit");
    await flushPromises();
    expect(updateTodo).not.toHaveBeenCalled();
    expect(document.body.textContent).toContain("Bitte wähle eine Quest.");
  });
});
