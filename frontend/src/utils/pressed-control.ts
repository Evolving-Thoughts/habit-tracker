const CONTROL =
  "button, a[href], input, select, textarea, summary, [tabindex]:not([tabindex='-1'])";

/** Long enough for a click to open its dialog, too short to reach a later shortcut. */
export const PRESS_MEMORY_MS = 1_000;

let last: { control: HTMLElement; at: number } | null = null;
let watching = false;

/**
 * Safari does not focus a button it clicks, so a dialog opened by one has
 * nowhere to return the focus to. Remembering the pressed control fills
 * that gap (docs/e2e-and-ci.md, WebKit).
 */
export function watchPressedControls(): void {
  if (watching) return;
  watching = true;
  document.addEventListener(
    "pointerdown",
    (event) => {
      const control =
        event.target instanceof Element
          ? event.target.closest<HTMLElement>(CONTROL)
          : null;
      last =
        control && !control.matches(":disabled")
          ? { control, at: Date.now() }
          : null;
    },
    true,
  );
  document.addEventListener("keydown", () => (last = null), true);
}

export function lastPressedControl(): HTMLElement | null {
  if (!last || Date.now() - last.at > PRESS_MEMORY_MS) return null;
  return last.control.isConnected ? last.control : null;
}
