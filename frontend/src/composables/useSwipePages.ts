import { computed, onBeforeUnmount, reactive, watch, type Ref } from "vue";
import {
  followOffset,
  swipeAxis,
  swipeOf,
  type SwipeDirection,
  type SwipePoint,
} from "../utils/swipe";
import { useMediaQuery } from "./useMediaQuery";
import { HELD_CLASS } from "./useSortable";

/**
 * Where a swipe never starts: fields and the notes editor keep the finger
 * for the caret, dialogs and menus for themselves, and whatever is marked
 * `data-no-swipe` (the day calendar's dragged edges).
 */
export const NO_SWIPE = [
  "input",
  "textarea",
  "select",
  '[contenteditable]:not([contenteditable="false"])',
  "dialog",
  '[role="menu"]',
  "[data-no-swipe]",
].join(", ");

/** A card lifted by a long press, or one SortableJS is moving. */
const CARD_DRAG = `.${HELD_CLASS}, .sortable-chosen, .sortable-fallback`;

function scrollsSideways(element: Element): boolean {
  if (element.scrollWidth <= element.clientWidth + 1) return false;
  const { overflowX } = getComputedStyle(element);
  return overflowX === "auto" || overflowX === "scroll";
}

/**
 * Whether a finger coming down on `target` keeps its horizontal moves away
 * from paging (`NO_SWIPE`, or inside a sideways scroller up to `root`). The
 * scroller `edge` (the Plan's board) is the exception: it pages past its
 * edges.
 */
export function ignoredStart(
  target: EventTarget | null,
  root: Element,
  edge: Element | null = null,
): boolean {
  if (!(target instanceof Element) || target.closest(NO_SWIPE)) return true;
  if (edge?.contains(target)) return false;
  for (
    let element: Element | null = target;
    element && root.contains(element);
    element = element.parentElement
  )
    if (scrollsSideways(element)) return true;
  return false;
}

type Phase = "idle" | "drag" | "back" | "enter";

/** How long the page takes to settle back (`--spring`) or in (`--ease-out`). */
const SETTLE_MS = { back: 420, enter: 240 } as const;

/**
 * Blättern per Wischen: a horizontal swipe on `root` does what the view's
 * ‹ › buttons do (`page`), for a finger or a pen only; the rules of the
 * gesture are `utils/swipe.ts`. While the finger moves sideways the page
 * follows it a little, then it settles back or the next page settles in
 * from the side it came from; with reduced motion the page only fades a
 * little. Bind `surface` to what moves: the page's content, never an
 * element holding something fixed (the plus button). Screen readers and
 * keys keep the buttons.
 */
export function useSwipePages(
  root: Ref<HTMLElement | null>,
  options: {
    /** The step one page that way; null where there is none. */
    page: (direction: SwipeDirection) => (() => unknown) | null;
    /** Whether swiping pages now; always without. */
    active?: () => boolean;
    /**
     * A sideways scroller that pages only when the finger overscrolls past
     * its edges (the Plan's board, the Kalender's week); every other one
     * keeps its swipes.
     */
    edge?: () => HTMLElement | null;
  },
) {
  const reducedMotion = useMediaQuery("(prefers-reduced-motion: reduce)");
  const shown = reactive({ x: 0, opacity: 1, phase: "idle" as Phase });

  let points: SwipePoint[] = [];
  let ignored = false;
  let edge: { atStart: boolean; atEnd: boolean } | undefined;
  let settling: ReturnType<typeof setTimeout> | undefined;

  function settle(phase: "back" | "enter"): void {
    clearTimeout(settling);
    shown.phase = phase;
    shown.x = 0;
    shown.opacity = 1;
    settling = setTimeout(() => (shown.phase = "idle"), SETTLE_MS[phase]);
  }

  function pointOf(touch: Touch, event: TouchEvent): SwipePoint {
    return { x: touch.clientX, y: touch.clientY, t: event.timeStamp };
  }

  /** Whether a step that way pages from where the gesture began. */
  function pages(direction: SwipeDirection): boolean {
    if (edge && !(direction === "next" ? edge.atEnd : edge.atStart))
      return false;
    return options.page(direction) !== null;
  }

  function stop(): void {
    points = [];
    if (shown.phase === "drag") settle("back");
  }

  function onStart(event: TouchEvent): void {
    points = [];
    const touch = event.touches[0];
    if (!root.value || event.touches.length !== 1 || !touch) return;
    if (options.active && !options.active()) return;
    const board = options.edge?.() ?? null;
    ignored =
      ignoredStart(event.target, root.value, board) ||
      !!document.querySelector(CARD_DRAG);
    edge =
      board && event.target instanceof Node && board.contains(event.target)
      ? {
          atStart: board.scrollLeft <= 1,
          atEnd: board.scrollLeft >= board.scrollWidth - board.clientWidth - 1,
        }
      : undefined;
    if (!ignored) points = [pointOf(touch, event)];
  }

  function onMove(event: TouchEvent): void {
    const touch = event.touches[0];
    if (!points.length || !touch) return;
    if (event.touches.length !== 1 || document.querySelector(CARD_DRAG))
      return stop();
    points.push(pointOf(touch, event));
    const axis = swipeAxis(points);
    if (axis === "vertical") return stop();
    if (axis !== "horizontal") return;
    const dx = touch.clientX - points[0]!.x;
    const toward = pages(dx < 0 ? "next" : "prev");
    shown.phase = "drag";
    if (reducedMotion.value) {
      shown.x = 0;
      shown.opacity =
        1 - Math.min(Math.abs(dx) / window.innerWidth, 0.5) * (toward ? 0.4 : 0.1);
    } else {
      shown.x = followOffset(dx, toward);
    }
  }

  function onEnd(event: TouchEvent): void {
    const touch = event.changedTouches[0];
    if (!points.length) return;
    if (touch) points.push(pointOf(touch, event));
    const direction = swipeOf({ points, width: window.innerWidth, edge });
    points = [];
    const step = direction && pages(direction) ? options.page(direction) : null;
    if (!direction || !step) {
      // A tap never moved the page: nothing to settle.
      if (shown.phase === "drag") settle("back");
      return;
    }
    // The next page comes in from the side the finger went to.
    clearTimeout(settling);
    shown.phase = "drag";
    shown.x = reducedMotion.value ? 0 : direction === "next" ? 24 : -24;
    shown.opacity = 0.6;
    void step();
    requestAnimationFrame(() => requestAnimationFrame(() => settle("enter")));
  }

  const listeners = [
    ["touchstart", onStart],
    ["touchmove", onMove],
    ["touchend", onEnd],
    ["touchcancel", stop],
  ] as const;
  function listen(element: HTMLElement | null, on: boolean): void {
    for (const [name, listener] of listeners)
      if (on)
        element?.addEventListener(name, listener as EventListener, {
          passive: true,
        });
      else element?.removeEventListener(name, listener as EventListener);
  }
  watch(
    root,
    (element, before) => {
      listen(before ?? null, false);
      listen(element, true);
    },
    { immediate: true, flush: "sync" },
  );
  onBeforeUnmount(() => {
    listen(root.value, false);
    clearTimeout(settling);
  });

  /** What moves: bind with `v-bind` on the page's content. */
  const surface = computed(() => ({
    class: "swipe-surface",
    "data-swipe": shown.phase,
    style: {
      translate: shown.x ? `${shown.x}px 0` : undefined,
      opacity: shown.opacity < 1 ? String(shown.opacity) : undefined,
    },
  }));

  return { surface };
}
