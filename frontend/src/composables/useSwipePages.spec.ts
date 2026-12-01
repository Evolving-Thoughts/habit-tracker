import { mount } from "@vue/test-utils";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { defineComponent, h, ref } from "vue";
import type { SwipeDirection } from "../utils/swipe";
import { ignoredStart, useSwipePages } from "./useSwipePages";

/*
 * A page with a field, a card lifted by a long press, a strip that scrolls
 * sideways and a board that pages at its edges. jsdom has no `Touch`, so
 * the touches are plain objects on a plain event.
 */
function mountPage(
  options: { pages?: SwipeDirection[]; withEdge?: boolean } = {},
) {
  const paged: SwipeDirection[] = [];
  const allowed = options.pages ?? ["next", "prev"];
  const Page = defineComponent({
    setup() {
      const root = ref<HTMLElement | null>(null);
      const board = ref<HTMLElement | null>(null);
      const { surface } = useSwipePages(root, {
        page: (direction) =>
          allowed.includes(direction) ? () => paged.push(direction) : null,
        edge: options.withEdge ? () => board.value : undefined,
      });
      return () =>
        h("main", { ref: root }, [
          h("div", { ...surface.value, class: ["content", surface.value.class] }, [
            h("p", { class: "text" }, "Inhalt"),
            h("input", { name: "title" }),
            h("div", { class: "strip" }, [h("span", { class: "chip" })]),
            h("div", { ref: board, class: "board" }, [
              h("section", { class: "column" }),
            ]),
          ]),
        ]);
    },
  });
  const wrapper = mount(Page, { attachTo: document.body });
  return { wrapper, paged, content: () => wrapper.get(".content") };
}

/** How far the content is shifted sideways, in px; null when it is not. */
function shiftX(content: { element: Element }): number | null {
  const translate = (content.element as HTMLElement).style.translate;
  return translate ? parseFloat(translate) : null;
}

function touch(
  target: Element,
  type: string,
  x: number,
  y: number,
  t: number,
): void {
  const point = { clientX: x, clientY: y };
  const event = new Event(type, { bubbles: true });
  Object.defineProperties(event, {
    touches: { value: type === "touchend" ? [] : [point] },
    changedTouches: { value: [point] },
    timeStamp: { value: t },
  });
  target.dispatchEvent(event);
}

/** A finger from (x, y) to (toX, toY) in `ms`, in 16 ms steps; `end` lifts it. */
function swipe(
  target: Element,
  [x, y]: [number, number],
  [toX, toY]: [number, number],
  ms = 240,
  end = true,
): void {
  touch(target, "touchstart", x, y, 0);
  const steps = Math.round(ms / 16);
  for (let step = 1; step <= steps; step += 1)
    touch(
      target,
      "touchmove",
      x + ((toX - x) * step) / steps,
      y + ((toY - y) * step) / steps,
      (ms * step) / steps,
    );
  if (end) touch(target, "touchend", toX, toY, ms);
}

/** Makes `element` scroll sideways, standing at `scrollLeft` of `range`. */
function scrollsSideways(element: HTMLElement, scrollLeft = 0, range = 300) {
  element.style.overflowX = "auto";
  Object.defineProperties(element, {
    scrollWidth: { value: 375 + range, configurable: true },
    clientWidth: { value: 375, configurable: true },
    scrollLeft: { value: scrollLeft, configurable: true, writable: true },
  });
}

describe("useSwipePages", () => {
  beforeEach(() => {
    vi.useFakeTimers();
    vi.stubGlobal("innerWidth", 375);
  });
  afterEach(() => {
    vi.useRealTimers();
    vi.unstubAllGlobals();
    document.body.innerHTML = "";
  });

  it("pages forward on a swipe left and back on a swipe right", () => {
    const { wrapper, paged } = mountPage();
    const text = wrapper.get(".text").element;
    swipe(text, [300, 400], [120, 405]);
    swipe(text, [80, 400], [260, 395]);
    expect(paged).toEqual(["next", "prev"]);
  });

  it("leaves a vertical scroll, a short move and a field alone", () => {
    const { wrapper, paged } = mountPage();
    swipe(wrapper.get(".text").element, [200, 600], [190, 200]);
    swipe(wrapper.get(".text").element, [200, 400], [170, 400], 400);
    swipe(wrapper.get("input").element, [300, 400], [100, 400]);
    expect(paged).toEqual([]);
  });

  it("leaves a card held by a long press alone", () => {
    const { wrapper, paged } = mountPage();
    const card = document.createElement("div");
    card.className = "card-drag--held";
    wrapper.get(".content").element.append(card);
    swipe(card, [300, 400], [100, 400]);
    expect(paged).toEqual([]);
  });

  it("leaves a strip that scrolls sideways its own swipes", () => {
    const { wrapper, paged } = mountPage();
    scrollsSideways(wrapper.get<HTMLElement>(".strip").element);
    swipe(wrapper.get(".chip").element, [300, 400], [100, 400]);
    expect(paged).toEqual([]);
  });

  it("follows the finger a little while it moves, then settles back", async () => {
    const { wrapper, content } = mountPage();
    swipe(wrapper.get(".text").element, [300, 400], [240, 400], 160, false);
    await wrapper.vm.$nextTick();
    expect(content().attributes("data-swipe")).toBe("drag");
    expect(shiftX(content())).toBe(-20);
    touch(wrapper.get(".text").element, "touchend", 240, 400, 400);
    await wrapper.vm.$nextTick();
    expect(content().attributes("data-swipe")).toBe("back");
    expect(shiftX(content())).toBeNull();
    vi.advanceTimersByTime(420);
    await wrapper.vm.$nextTick();
    expect(content().attributes("data-swipe")).toBe("idle");
  });

  it("only hints at a side without a page, and does not page there", async () => {
    const { wrapper, paged, content } = mountPage({ pages: ["next"] });
    swipe(wrapper.get(".text").element, [80, 400], [260, 400], 240, false);
    await wrapper.vm.$nextTick();
    expect(shiftX(content())).toBe(16);
    touch(wrapper.get(".text").element, "touchend", 260, 400, 240);
    expect(paged).toEqual([]);
  });

  it("brings the next page in from the side the finger went to", async () => {
    const { wrapper, content } = mountPage();
    const frames: FrameRequestCallback[] = [];
    vi.stubGlobal("requestAnimationFrame", (callback: FrameRequestCallback) =>
      frames.push(callback),
    );
    swipe(wrapper.get(".text").element, [300, 400], [120, 400]);
    await wrapper.vm.$nextTick();
    expect(shiftX(content())).toBe(24);
    frames.shift()!(0);
    frames.shift()!(0);
    await wrapper.vm.$nextTick();
    expect(content().attributes("data-swipe")).toBe("enter");
    expect(shiftX(content())).toBeNull();
  });

  describe("a board that pages at its edges", () => {
    it("pages when overscrolled past its last column, not between columns", () => {
      const { wrapper, paged } = mountPage({ withEdge: true });
      const board = wrapper.get<HTMLElement>(".board").element;
      const column = wrapper.get(".column").element;
      scrollsSideways(board, 150);
      swipe(column, [300, 400], [100, 400]);
      expect(paged).toEqual([]);
      board.scrollLeft = 300;
      swipe(column, [300, 400], [100, 400]);
      expect(paged).toEqual(["next"]);
      board.scrollLeft = 0;
      swipe(column, [80, 400], [280, 400]);
      expect(paged).toEqual(["next", "prev"]);
    });
  });
});

describe("ignoredStart: where a swipe never starts", () => {
  afterEach(() => (document.body.innerHTML = ""));

  function page(html: string): HTMLElement {
    const root = document.createElement("main");
    root.innerHTML = html;
    document.body.append(root);
    return root;
  }

  it.each<[string, string, boolean]>([
    ["plain content pages", '<p id="at">Text</p>', false],
    ["a field keeps the finger", '<input id="at" />', true],
    ["a text area keeps it", '<textarea id="at"></textarea>', true],
    ["the notes editor keeps it", '<div contenteditable="true"><p id="at">Notiz</p></div>', true],
    ["a dialog keeps it", '<dialog open><p id="at">Frage</p></dialog>', true],
    ["an open menu keeps it", '<div role="menu"><button id="at">Löschen</button></div>', true],
    ["the day calendar's dragged edge keeps it", '<span id="at" data-no-swipe></span>', true],
  ])("%s", (_, html, ignored) => {
    const root = page(html);
    expect(ignoredStart(root.querySelector("#at"), root)).toBe(ignored);
  });

  it("lets the board that pages at its edges through, but no other scroller", () => {
    const root = page(
      '<div id="board"><p id="column">Tag</p></div><div id="strip"><span id="chip"></span></div>',
    );
    const board = root.querySelector<HTMLElement>("#board")!;
    const strip = root.querySelector<HTMLElement>("#strip")!;
    scrollsSideways(board);
    scrollsSideways(strip);
    expect(ignoredStart(root.querySelector("#column"), root, board)).toBe(false);
    expect(ignoredStart(root.querySelector("#column"), root)).toBe(true);
    expect(ignoredStart(root.querySelector("#chip"), root, board)).toBe(true);
  });
});
