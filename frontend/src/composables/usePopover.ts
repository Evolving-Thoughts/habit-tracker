import { nextTick, onScopeDispose, readonly, ref, watch, type Ref } from "vue";
import { useOverlay } from "./useOverlayStack";

/** Room kept between a popover and the edge it would touch. */
const EDGE = 8;

/** The visible box a popover has to stay in: the window, cut by scrolling parents. */
function boundsOf(element: HTMLElement): {
  top: number;
  bottom: number;
  left: number;
  right: number;
} {
  // The visible window: without the phone's keyboard, where it is up.
  const viewport = window.visualViewport;
  const top = viewport?.offsetTop ?? 0;
  const bounds = {
    top,
    bottom: top + (viewport?.height ?? window.innerHeight),
    left: 0,
    right: document.documentElement.clientWidth || window.innerWidth,
  };
  for (
    let parent = element.parentElement;
    parent && parent !== document.body;
    parent = parent.parentElement
  ) {
    const style = getComputedStyle(parent);
    if (`${style.overflowX}${style.overflowY}`.replace(/visible/g, "") === "")
      continue;
    const box = parent.getBoundingClientRect();
    bounds.top = Math.max(bounds.top, box.top);
    bounds.bottom = Math.min(bounds.bottom, box.bottom);
    bounds.left = Math.max(bounds.left, box.left);
    bounds.right = Math.min(bounds.right, box.right);
  }
  return bounds;
}

/**
 * A popover under its field (the date and time fields, the Kalender's
 * date): it opens below, or above when there is more room there, and moves
 * sideways so that it stays inside the window and a dialog's sheet. While
 * it is open it places itself again whenever the visible window changes
 * (the phone's keyboard comes or goes, the page scrolls).
 *
 * It also owns how it goes away. Escape (`listeners.keydown` on the field's
 * root) and the phone's Back close it before its dialog, through `close`
 * and `onClose` (the field takes the focus back). Leaving the field and its
 * popover (`listeners.focusout`: Tab, a tap on something else) and a press
 * anywhere outside it put it away quietly, the focus where it went. A
 * control redrawn under the focus (the month's day buttons when the month
 * turns) is no leaving: it stays open and `onRedrawn` gives the focus back.
 */
export function usePopover(
  anchor: Ref<HTMLElement | null>,
  popover: Ref<HTMLElement | null>,
  onClose: () => void = () => {},
  { onRedrawn }: { onRedrawn?: () => void } = {},
) {
  const open = ref(false);
  const above = ref(false);
  /** Pixels the popover moves left (negative) or right to stay inside. */
  const shift = ref(0);

  function close(): void {
    if (!open.value) return;
    open.value = false;
    onClose();
  }
  /** Away without taking the focus anywhere: it is already elsewhere. */
  function dismiss(): void {
    open.value = false;
  }
  useOverlay(open, close);

  function onKeydown(event: KeyboardEvent): void {
    if (event.key !== "Escape" || !open.value) return;
    // The popover closes first; only a second Escape closes the dialog.
    event.preventDefault();
    event.stopPropagation();
    close();
  }

  function onFocusOut(event: FocusEvent): void {
    const next = event.relatedTarget;
    if (next instanceof Node && anchor.value?.contains(next)) return;
    const left = event.target;
    if (next === null && left instanceof Node) {
      void nextTick(() => {
        if (left.isConnected) dismiss();
        else if (open.value) onRedrawn?.();
      });
      return;
    }
    dismiss();
  }

  function onDocumentPointer(event: PointerEvent): void {
    const target = event.target;
    if (target instanceof Node && anchor.value?.contains(target)) return;
    dismiss();
  }

  async function place(reveal = true): Promise<void> {
    await nextTick();
    const field = anchor.value;
    const pop = popover.value;
    if (!field || !pop) return;
    const box = field.getBoundingClientRect();
    const bounds = boundsOf(field);
    const below = bounds.bottom - box.bottom;
    const over = box.top - bounds.top;
    above.value = below < pop.offsetHeight + EDGE && over > below;
    const overflowRight = box.left + pop.offsetWidth - (bounds.right - EDGE);
    shift.value = Math.max(
      -Math.max(0, overflowRight),
      bounds.left + EDGE - box.left,
    );
    if (!reveal) return;
    await nextTick();
    pop.scrollIntoView?.({ block: "nearest" });
  }

  async function show(): Promise<void> {
    if (!open.value) {
      open.value = true;
      shift.value = 0;
      above.value = false;
    }
    await place();
  }

  const onResize = () => void place();
  // Scrolling only moves the popover; bringing it into view would fight the scroll.
  const onScroll = () => void place(false);
  function listen(on: boolean): void {
    const viewport = window.visualViewport;
    if (on) {
      viewport?.addEventListener("resize", onResize);
      viewport?.addEventListener("scroll", onScroll);
      window.addEventListener("resize", onResize);
      document.addEventListener("pointerdown", onDocumentPointer);
    } else {
      viewport?.removeEventListener("resize", onResize);
      viewport?.removeEventListener("scroll", onScroll);
      window.removeEventListener("resize", onResize);
      document.removeEventListener("pointerdown", onDocumentPointer);
    }
  }
  watch(open, listen);
  onScopeDispose(() => listen(false));

  return {
    open: readonly(open),
    above,
    shift,
    show,
    close,
    /** Bind on the field's root: Escape and leaving it. */
    listeners: { keydown: onKeydown, focusout: onFocusOut },
  };
}
