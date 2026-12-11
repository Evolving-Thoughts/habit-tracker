import { mount } from "@vue/test-utils";
import { describe, expect, it, vi } from "vitest";
import { defineComponent, h, nextTick, ref } from "vue";
import {
  clearClickGuard,
  HELD_CLASS,
  LIFT_VIBRATION_MS,
  pressesControl,
  useSortable,
  type DropTarget,
} from "./useSortable";
import { onCardClick } from "../utils/card-click";

type Handlers = {
  onStart: (event: { item: HTMLElement }) => void;
  onChoose: (event: { item: HTMLElement; originalEvent?: Event }) => void;
  onUnchoose: (event: { item: HTMLElement }) => void;
  onEnd: (event: Record<string, unknown>) => void;
};
const sortables: Handlers[] = [];
vi.mock("sortablejs", () => ({
  default: {
    create: (_element: HTMLElement, options: Handlers) => {
      sortables.push(options);
      return { destroy: () => undefined };
    },
  },
}));

/** A list whose entries are fragments, as `<template v-for>` renders them. */
const List = defineComponent({
  setup() {
    const container = ref<HTMLElement | null>(null);
    const items = ref(["A", "B", "C"]);
    useSortable(container, {
      item: "[data-key]",
      onMove: (from, to) => {
        const next = [...items.value];
        const [entry] = next.splice(from, 1);
        next.splice(to, 0, entry!);
        items.value = next;
      },
    });
    return () =>
      h(
        "div",
        { ref: container },
        items.value.map((title) =>
          // A keyed fragment: Vue keeps it between two text anchors.
          h("template", { key: title }, [h("p", { "data-key": title }, title)]),
        ),
      );
  },
});

describe("useSortable", () => {
  it("moves a card of a fragment list without leaving a copy behind", async () => {
    const wrapper = mount(List, { attachTo: document.body });
    await nextTick();
    const handlers = sortables.at(-1)!;
    const list = wrapper.element as HTMLElement;
    const last = list.querySelector<HTMLElement>('[data-key="C"]')!;

    // What SortableJS does: lift the card and move its node to the top.
    handlers.onStart({ item: last });
    list.insertBefore(last, list.firstChild);
    handlers.onEnd({
      item: last,
      from: list,
      to: list,
      oldIndex: 2,
      newIndex: 0,
      oldDraggableIndex: 2,
      newDraggableIndex: 0,
    });
    await nextTick();

    expect(
      [...list.querySelectorAll("[data-key]")].map((node) => node.textContent),
    ).toEqual(["C", "A", "B"]);
    wrapper.unmount();
  });

  it("rises and buzzes as soon as a finger has held a card long enough", async () => {
    const vibrate = vi.fn(() => true);
    Object.defineProperty(navigator, "vibrate", {
      configurable: true,
      value: vibrate,
    });
    const wrapper = mount(List, { attachTo: document.body });
    await nextTick();
    const card = (wrapper.element as HTMLElement).querySelector<HTMLElement>(
      '[data-key="A"]',
    )!;
    const handlers = sortables.at(-1)!;
    const touch = new PointerEvent("pointerdown", { pointerType: "touch" });
    handlers.onChoose({ item: card, originalEvent: touch });
    expect(card.classList.contains(HELD_CLASS)).toBe(true);
    expect(vibrate).toHaveBeenCalledWith(LIFT_VIBRATION_MS);
    handlers.onUnchoose({ item: card });
    expect(card.classList.contains(HELD_CLASS)).toBe(false);

    // A mouse press drags as soon as it moves: no sign, no buzz.
    vibrate.mockClear();
    const mouse = new PointerEvent("pointerdown", { pointerType: "mouse" });
    handlers.onChoose({ item: card, originalEvent: mouse });
    expect(card.classList.contains(HELD_CLASS)).toBe(false);
    expect(vibrate).not.toHaveBeenCalled();

    // Without the API (desktop browsers, iOS) holding works all the same.
    Reflect.deleteProperty(navigator, "vibrate");
    expect(() =>
      handlers.onChoose({ item: card, originalEvent: touch }),
    ).not.toThrow();
    wrapper.unmount();
  });
});

describe("useSortable: a long press without a drag", () => {
  /** A list that reports a held card, as the campaign board does. */
  function holdList(onHold: (item: HTMLElement) => void) {
    return defineComponent({
      setup() {
        const container = ref<HTMLElement | null>(null);
        useSortable(container, {
          item: "[data-key]",
          onMove: () => undefined,
          onHold,
        });
        return () =>
          h("div", { ref: container }, [h("p", { "data-key": "A" }, "A")]);
      },
    });
  }
  const touch = () => new PointerEvent("pointerdown", { pointerType: "touch" });

  it("reports a card a finger held and let go without moving, and opens nothing", async () => {
    const onHold = vi.fn();
    const wrapper = mount(holdList(onHold), { attachTo: document.body });
    await nextTick();
    const card = (wrapper.element as HTMLElement).querySelector<HTMLElement>(
      '[data-key="A"]',
    )!;
    const handlers = sortables.at(-1)!;
    handlers.onChoose({ item: card, originalEvent: touch() });
    handlers.onUnchoose({ item: card });
    expect(onHold).toHaveBeenCalledWith(card);

    // The click the release may bring is no tap on the card.
    const open = vi.fn();
    card.addEventListener("click", (event) => onCardClick(event, open));
    card.click();
    expect(open).not.toHaveBeenCalled();
    wrapper.unmount();
  });

  it("leaves a drag a drag, and a mouse press a click", async () => {
    const onHold = vi.fn();
    const wrapper = mount(holdList(onHold), { attachTo: document.body });
    await nextTick();
    const card = (wrapper.element as HTMLElement).querySelector<HTMLElement>(
      '[data-key="A"]',
    )!;
    const handlers = sortables.at(-1)!;
    // Held, then moved: the card was carried.
    handlers.onChoose({ item: card, originalEvent: touch() });
    handlers.onStart({ item: card });
    handlers.onUnchoose({ item: card });
    handlers.onEnd({ item: card, from: card.parentElement, to: card.parentElement });
    // A mouse press that never moved: an ordinary click, no hold.
    handlers.onChoose({
      item: card,
      originalEvent: new PointerEvent("pointerdown", { pointerType: "mouse" }),
    });
    handlers.onUnchoose({ item: card });
    expect(onHold).not.toHaveBeenCalled();
    wrapper.unmount();
  });
});

describe("useSortable with drop targets", () => {
  /** A list beside a lane that takes its cards (a day calendar, say). */
  function targetList(target: DropTarget, onMove = vi.fn()) {
    return defineComponent({
      setup() {
        const container = ref<HTMLElement | null>(null);
        useSortable(container, {
          item: "[data-key]",
          onMove,
          dropTarget: [target],
        });
        return () =>
          h("div", [
            h("div", { ref: container }, [
              h("p", { "data-key": "A" }, "A"),
              h("p", { "data-key": "B" }, "B"),
            ]),
            h("div", { "data-lane": "" }, "Kalender"),
          ]);
      },
    });
  }

  it("ends a drag on Escape where it began, and tells the target", async () => {
    const onMove = vi.fn();
    const target = {
      selector: "[data-lane]",
      onDrop: vi.fn(),
      onCancel: vi.fn(),
    } satisfies DropTarget;
    const wrapper = mount(targetList(target, onMove), {
      attachTo: document.body,
    });
    await nextTick();
    const handlers = sortables.at(-1)!;
    const list = wrapper.element.firstElementChild as HTMLElement;
    const card = list.querySelector<HTMLElement>('[data-key="B"]')!;
    const released = vi.fn();
    document.addEventListener("pointerup", released);

    handlers.onStart({ item: card });
    list.insertBefore(card, list.firstChild);
    window.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape" }));
    expect(released).toHaveBeenCalled();
    handlers.onEnd({
      item: card,
      from: list,
      to: list,
      oldIndex: 1,
      newIndex: 0,
      oldDraggableIndex: 1,
      newDraggableIndex: 0,
    });

    expect(onMove).not.toHaveBeenCalled();
    expect(target.onDrop).not.toHaveBeenCalled();
    expect(target.onCancel).toHaveBeenCalledWith(card);
    expect([...list.children].map((node) => node.textContent)).toEqual([
      "A",
      "B",
    ]);
    document.removeEventListener("pointerup", released);
    wrapper.unmount();
  });
});

describe("pressesControl", () => {
  function card(): HTMLElement {
    const article = document.createElement("article");
    article.innerHTML = `
      <h3><button data-edit-button>Steuer</button></h3>
      <button class="ring">○</button>
      <p class="meta"><span>30 Min.</span></p>`;
    return article;
  }

  it("lets a press on the title lift the card, like one on the card itself", () => {
    const article = card();
    expect(pressesControl(article.querySelector("h3 button"), article)).toBe(
      false,
    );
    expect(pressesControl(article.querySelector(".meta span"), article)).toBe(
      false,
    );
  });

  it("keeps the card's other controls to their own tap", () => {
    const article = card();
    expect(pressesControl(article.querySelector(".ring"), article)).toBe(true);
  });
});

describe("useSortable with targets among its own items", () => {
  /** Two rows; the second takes a card in the middle half of its height. */
  function mountNesting(onDrop = vi.fn(), onMove = vi.fn()) {
    const Nesting = defineComponent({
      setup() {
        const container = ref<HTMLElement | null>(null);
        useSortable(container, {
          item: "[data-key]",
          onMove,
          dropTarget: { selector: "[data-key]", band: 0.5, onDrop },
        });
        return () =>
          h("ul", { ref: container }, [
            h("li", { "data-key": "A" }, "A"),
            h("li", { "data-key": "B" }, "B"),
          ]);
      },
    });
    const wrapper = mount(Nesting, { attachTo: document.body });
    return { wrapper, onDrop, onMove };
  }
  const options = () => sortables.at(-1)! as unknown as Record<string, unknown>;

  it("sorts only near an item's edges and takes the card in its middle", async () => {
    const { wrapper, onDrop, onMove } = mountNesting();
    await nextTick();
    expect(options()).toMatchObject({
      invertSwap: true,
      invertedSwapThreshold: 0.5,
    });
    const [a, b] = [...(wrapper.element as HTMLElement).querySelectorAll<HTMLElement>("li")];
    b!.getBoundingClientRect = () =>
      ({ top: 100, bottom: 140, height: 40 }) as DOMRect;
    const at = vi.fn(() => b);
    document.elementFromPoint = at as never;
    const move = (y: number) =>
      document.dispatchEvent(
        new MouseEvent("mousemove", { clientX: 10, clientY: y }),
      );

    sortables.at(-1)!.onStart({ item: a! });
    move(102);
    expect(b!.classList).not.toContain("drop-target--over");
    move(120);
    expect(b!.classList).toContain("drop-target--over");
    sortables.at(-1)!.onEnd({
      item: a,
      from: wrapper.element,
      to: wrapper.element,
      oldIndex: 0,
      newIndex: 0,
      oldDraggableIndex: 0,
      newDraggableIndex: 0,
    });
    expect(onDrop).toHaveBeenCalledWith(a, b, { x: 10, y: 120 });
    expect(onMove).not.toHaveBeenCalled();
    wrapper.unmount();
  });

  it("never lands a card on itself", async () => {
    const { wrapper, onDrop } = mountNesting();
    await nextTick();
    const [a] = [...(wrapper.element as HTMLElement).querySelectorAll<HTMLElement>("li")];
    a!.getBoundingClientRect = () =>
      ({ top: 0, bottom: 40, height: 40 }) as DOMRect;
    document.elementFromPoint = (() => a) as never;
    sortables.at(-1)!.onStart({ item: a! });
    document.dispatchEvent(new MouseEvent("mousemove", { clientY: 20 }));
    expect(a!.classList).not.toContain("drop-target--over");
    expect(a!.classList).not.toContain("drop-target--refused");
    sortables.at(-1)!.onEnd({ item: a, from: wrapper.element, to: wrapper.element });
    expect(onDrop).not.toHaveBeenCalled();
    wrapper.unmount();
  });

  it("lifts an item by its handle alone, at once for a finger", async () => {
    const Handled = defineComponent({
      setup() {
        const container = ref<HTMLElement | null>(null);
        useSortable(container, {
          item: "[data-key]",
          handle: ".grip",
          onMove: vi.fn(),
        });
        return () =>
          h("ul", { ref: container }, [
            h("li", { "data-key": "A" }, [h("button", { class: "grip" })]),
          ]);
      },
    });
    const wrapper = mount(Handled, { attachTo: document.body });
    await nextTick();
    expect(options()).toMatchObject({ handle: ".grip", delay: 0 });
    const filter = options().filter as (
      event: { target: EventTarget },
      item: HTMLElement,
    ) => boolean;
    const item = wrapper.element.querySelector("li")!;
    expect(filter({ target: item.querySelector(".grip")! }, item)).toBe(false);
    wrapper.unmount();
  });
});

describe("clearClickGuard", () => {
  it("sends one quiet click that no listener of the page sees", () => {
    vi.useFakeTimers();
    const seen = vi.fn();
    document.addEventListener("click", seen);
    const guard = vi.fn((event: Event) => event.stopImmediatePropagation());
    document.addEventListener("click", guard, true);
    clearClickGuard();
    expect(guard).not.toHaveBeenCalled();
    vi.runAllTimers();
    expect(guard).toHaveBeenCalledTimes(1);
    document.removeEventListener("click", guard, true);
    clearClickGuard();
    vi.runAllTimers();
    expect(seen).not.toHaveBeenCalled();
    document.removeEventListener("click", seen);
    vi.useRealTimers();
  });
});
