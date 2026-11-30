import { mount } from "@vue/test-utils";
import { describe, expect, it, vi } from "vitest";
import { defineComponent, h, nextTick, ref } from "vue";
import type { BoardDrop } from "../utils/day-move";
import { useBoardList, type BoardPlace } from "./useBoardList";
import type { useSortable } from "./useSortable";

type SortableOptions = Parameters<typeof useSortable>[1];
const lists = vi.hoisted(() => [] as SortableOptions[]);
vi.mock("./useSortable", () => ({
  useSortable: (_list: unknown, options: SortableOptions) =>
    void lists.push(options),
}));

function setup(place: BoardPlace, busy = false) {
  lists.length = 0;
  const dropped: BoardDrop[] = [];
  const shown = ref(place);
  const wrapper = mount(
    defineComponent({
      setup() {
        const list = ref<HTMLElement | null>(null);
        useBoardList(list, {
          place: () => shown.value,
          busy: () => busy,
          onDrop: (drop) => dropped.push(drop),
        });
        return () => h("ol", { ref: list });
      },
    }),
  );
  return { wrapper, dropped, shown, options: lists[0]! };
}

/** A quest card as every board card carries it (`dragData`). */
function card(): HTMLElement {
  const item = document.createElement("li");
  item.dataset.todoId = "4";
  return item;
}

describe("useBoardList", () => {
  it("names its list on the element, and follows a change", async () => {
    const { wrapper, shown } = setup({ date: "2026-11-18" });
    await nextTick();
    expect(wrapper.get("ol").attributes("data-date")).toBe("2026-11-18");
    shown.value = "questlog";
    await nextTick();
    expect(wrapper.get("ol").attributes("data-date")).toBeUndefined();
    expect(wrapper.get("ol").attributes("data-questlog")).toBe("");
  });

  it("hands a drop over as a board drop, read from the list it landed in", async () => {
    const { wrapper, dropped, options } = setup({ date: "2026-11-18" });
    await nextTick();
    options.onMove(0, 1, {
      item: card(),
      list: wrapper.get("ol").element as HTMLElement,
      index: 1,
    });
    expect(dropped).toEqual([
      { kind: "day", drop: { todoId: 4, toDate: "2026-11-18", index: 1 } },
    ]);
  });

  it("takes nothing while busy, and a source list neither takes nor sorts", () => {
    const busy = setup({ date: "2026-11-18" }, true);
    expect(busy.options.accepts?.()).toBe(false);
    const source = setup("source");
    expect(source.options.accepts?.()).toBe(false);
    expect(source.options.sort).toBe(false);
  });
});
