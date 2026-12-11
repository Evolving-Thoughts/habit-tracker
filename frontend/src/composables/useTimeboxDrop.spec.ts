import { describe, expect, it, vi } from "vitest";
import { aPlannerHabit, aPlannerTodo } from "../test/builders";
import {
  isDragged,
  plannerEntry,
  type DayEntry,
  type QuestEntry,
} from "../utils/day-entry";
import { useTimeboxDrop } from "./useTimeboxDrop";

const quest = plannerEntry(
  aPlannerTodo({ todoId: 7, title: "Bugfixen", plannedDurationMinutes: 45 }),
) as QuestEntry;
const run = plannerEntry(
  aPlannerHabit({ occurrenceId: 9, title: "Lesen" }),
) as DayEntry;

const card = (attributes: Record<string, string>): HTMLElement => {
  const element = document.createElement("article");
  for (const [name, value] of Object.entries(attributes))
    element.setAttribute(name, value);
  return element;
};
/** 6:00 to 24:00 over 1080 pixels from the top: one pixel a minute. */
const lane = (): HTMLElement => {
  const element = document.createElement("div");
  element.dataset.timeboxLane = "";
  element.dataset.axisFrom = "6";
  element.dataset.axisTo = "24";
  element.getBoundingClientRect = () =>
    ({ top: 0, height: 1080, left: 0, width: 300 }) as DOMRect;
  return element;
};
/** 10:30 on that lane. */
const at1030 = { x: 10, y: 270 };

function setup(place = vi.fn(() => Promise.resolve())) {
  const notice = vi.fn();
  const drop = useTimeboxDrop({
    entryOf: (drag) =>
      [quest, run].find((entry) => isDragged(entry, drag)) ?? null,
    busy: () => false,
    place,
    notice,
  });
  return { ...drop, place, notice };
}

describe("useTimeboxDrop", () => {
  it("shows the quest's Soll at the quarter hour under the pointer", () => {
    const { target, preview, hint } = setup();
    target.track!(card({ "data-todo-id": "7" }), lane(), at1030);
    expect(preview.value).toEqual({
      title: "Bugfixen",
      start: 630,
      end: 675,
      saving: false,
    });
    expect(hint.value).toBe(
      "Loslassen legt „Bugfixen“ auf 10:30. Escape bricht ab.",
    );
  });

  it("hides the preview off the calendar and forgets it on cancel", () => {
    const { target, preview, state } = setup();
    const quest = card({ "data-todo-id": "7" });
    target.track!(quest, lane(), at1030);
    target.track!(quest, null, { x: 0, y: 0 });
    expect(preview.value).toBeNull();
    target.onCancel!(quest);
    expect(state.value).toEqual({ kind: "idle" });
  });

  it("keeps the preview while the drop saves, then lets go", async () => {
    let finish!: () => void;
    const place = vi.fn(
      () => new Promise<void>((resolve) => (finish = resolve)),
    );
    const { target, preview, state } = setup(place);
    const element = card({ "data-todo-id": "7" });
    target.track!(element, lane(), at1030);
    const dropped = target.onDrop(element, lane(), at1030);
    expect(place).toHaveBeenCalledWith(quest, 630);
    expect(preview.value?.saving).toBe(true);
    // No second drag while the first is saved.
    expect(target.accepts!(element, lane())).toBe(false);
    finish();
    await dropped;
    expect(state.value).toEqual({ kind: "idle" });
  });

  it("takes no Daily's run and says why", () => {
    const { target, notice, preview } = setup();
    const element = card({ "data-run-id": "9" });
    expect(target.accepts!(element, lane())).toBe(false);
    target.onRefuse!(element, lane());
    expect(notice).toHaveBeenCalledWith(
      "„Lesen“ ist ein Daily: Seine Uhrzeit steht in seinem Zeitplan.",
    );
    expect(preview.value).toBeNull();
  });
});
