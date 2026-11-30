import { nextTick, ref, type Ref } from "vue";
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
  const bounds = {
    top: 0,
    bottom: window.visualViewport?.height ?? window.innerHeight,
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
 * sideways so that it stays inside the window and a dialog's sheet. The
 * phone's Back closes it before its dialog, as Escape does.
 */
export function usePopover(
  anchor: Ref<HTMLElement | null>,
  popover: Ref<HTMLElement | null>,
  onClose: () => void = () => {},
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
  useOverlay(open, close);

  async function place(): Promise<void> {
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

  return { open, above, shift, show, close };
}
