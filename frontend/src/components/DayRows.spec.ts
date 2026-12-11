import { enableAutoUnmount, mount } from "@vue/test-utils";
import { afterEach, describe, expect, it, vi } from "vitest";
import { h } from "vue";
import {
  aPlannerHabit,
  aPlannerTodo,
  aWeekHabitEntry,
} from "../test/builders";
import {
  plannerEntry,
  plannerEventEntry,
  wireEntry,
  type DayEntry,
} from "../utils/day-entry";
import DayRows, { type DayRow, type DayRowsHost } from "./DayRows.vue";

enableAutoUnmount(afterEach);

const TODAY = "2026-10-02";
const brushing = { kind: "habit" as const, habitId: 1, title: "Zähneputzen" };
const teeth = plannerEntry(
  aPlannerHabit({ occurrenceId: 11, habitId: 1, title: "Zähneputzen" }),
);
const stretch = plannerEntry(
  aPlannerHabit({ occurrenceId: 12, habitId: 2, title: "Dehnen", cue: brushing }),
);
const chapter = plannerEntry(aPlannerTodo({ todoId: 1, title: "Kapitel" }));
const call = plannerEntry(
  aPlannerTodo({ todoId: 2, title: "Anruf", timeOfDay: "09:00" }),
);
const event = plannerEventEntry(
  {
    id: 7,
    title: "Zahnarzt",
    start: "2026-10-02T08:00:00Z",
    end: "2026-10-02T09:00:00Z",
    done: false,
    dayPosition: null,
  },
  TODAY,
  "10:00",
);

function aHost(): DayRowsHost<DayEntry> {
  return {
    busy: vi.fn(() => false),
    menu: vi.fn(() => []),
    toggle: vi.fn(),
    edit: vi.fn(),
    eventBusy: vi.fn(() => false),
    tickEvent: vi.fn(),
  };
}

/* The rows render without a wrapper, so a list holds them as the views do. */
function mountRows(
  props: Record<string, unknown> & { rows: DayRow[] },
  slots: Record<string, unknown> = {},
) {
  const host = (props.host as DayRowsHost<DayEntry> | undefined) ?? aHost();
  const wrapper = mount({
    render: () =>
      h("div", { class: "list" }, [
        h(DayRows as never, { today: TODAY, host, ...props }, slots),
      ]),
  });
  return { wrapper, host };
}

describe("DayRows", () => {
  it("draws an event as its calendar row and the rest as cards, straight in the list", () => {
    const { wrapper } = mountRows({
      rows: [{ entry: chapter }, { entry: event, time: "10:00" }],
    });
    const children = wrapper.get(".list").element.children;
    expect(children).toHaveLength(2);
    expect(children[0]!.classList).toContain("planner-item");
    expect(children[0]!.getAttribute("data-focus-key")).toBe("todo-1");
    expect(children[1]!.classList).toContain("calendar-event-row");
    expect(children[1]!.textContent).toContain("10:00");
  });

  it("carries drag data only in a sortable order", () => {
    const sorted = mountRows({ rows: [{ entry: chapter }, { entry: event }], sortable: true });
    expect(sorted.wrapper.findAll("[data-sort-key]")).toHaveLength(2);
    expect(sorted.wrapper.get("[data-event-id]").classes()).toContain("card-drag");

    const plain = mountRows({ rows: [{ entry: chapter }, { entry: event }] });
    expect(plain.wrapper.findAll("[data-sort-key]")).toHaveLength(0);
  });

  it("hangs a run under its cue's run, also under the lead card above the list", () => {
    const { wrapper } = mountRows({
      rows: [{ entry: teeth }, { entry: stretch }, { entry: chapter }],
      chain: true,
    });
    expect(wrapper.get('[data-focus-key="habit-12"]').classes()).toContain(
      "day-rows__chained--ring",
    );
    expect(wrapper.get('[data-focus-key="habit-11"]').classes()).not.toContain(
      "day-rows__chained",
    );

    const led = mountRows({ rows: [{ entry: stretch }], chain: true, lead: teeth });
    expect(led.wrapper.get('[data-focus-key="habit-12"]').classes()).toContain(
      "day-rows__chained",
    );

    const off = mountRows({ rows: [{ entry: teeth }, { entry: stretch }] });
    expect(off.wrapper.find(".day-rows__chained").exists()).toBe(false);
  });

  it("indents the steps of a Questreihe under their quest, also under the lead card", () => {
    const move = plannerEntry(aPlannerTodo({ todoId: 5, title: "Umzug" }));
    const boxes = plannerEntry(
      aPlannerTodo({ todoId: 6, title: "Kisten packen", parentId: 5 }),
    );
    const clean = plannerEntry(
      aPlannerTodo({ todoId: 7, title: "Putzen", parentId: 5 }),
    );
    const { wrapper } = mountRows({
      rows: [{ entry: move }, { entry: boxes }, { entry: clean }, { entry: chapter }],
      chain: true,
    });
    for (const key of ["todo-6", "todo-7"])
      expect(wrapper.get(`[data-focus-key="${key}"]`).classes()).toContain(
        "day-rows__chained--ring",
      );
    for (const key of ["todo-5", "todo-1"])
      expect(wrapper.get(`[data-focus-key="${key}"]`).classes()).not.toContain(
        "day-rows__chained",
      );

    const led = mountRows({ rows: [{ entry: boxes }], chain: true, lead: move });
    expect(led.wrapper.get('[data-focus-key="todo-6"]').classes()).toContain(
      "day-rows__chained",
    );
  });

  it("indents after the time column under a timed cue, as on a later day with forecasts", () => {
    const forecast = (habitId: number, cue: typeof brushing | null, timeOfDay: string | null) =>
      wireEntry(
        aWeekHabitEntry({
          habitId,
          occurrenceId: null,
          cue,
          timeOfDay,
          scheduledDate: "2026-10-03",
        }),
        "2026-10-03",
      );
    const { wrapper } = mountRows({
      rows: [
        { entry: forecast(1, null, "07:00"), time: "07:00" },
        { entry: forecast(2, brushing, null) },
      ],
      chain: true,
    });
    expect(
      wrapper.get('[data-focus-key="forecast-2-2026-10-03"]').classes(),
    ).toContain("day-rows__chained--time");
  });

  it("marks an appointment that is over, and leads its menu with the past", () => {
    const { wrapper, host } = mountRows({
      rows: [{ entry: call, time: "09:00", past: true }],
    });
    expect(wrapper.get(".planner-item").classes()).toContain(
      "day-rows__appointment--past",
    );
    expect(wrapper.text()).toContain("Vorbei – erledigt?");
    expect(host.menu).toHaveBeenCalledWith(call, true);
  });

  it("sends a ring, a tap and an event's tick to the view's host", async () => {
    const done = { ...event, eventId: 8, status: "completed" as const };
    const { wrapper, host } = mountRows({
      rows: [{ entry: chapter }, { entry: event }, { entry: done }],
    });
    await wrapper.get('button[aria-label="Kapitel erledigen"]').trigger("click");
    expect(host.toggle).toHaveBeenCalledWith(chapter);
    await wrapper.get('[aria-label="Kapitel bearbeiten"]').trigger("click");
    expect(host.edit).toHaveBeenCalledWith(chapter);
    await wrapper.get('button[aria-label="Zahnarzt abhaken"]').trigger("click");
    expect(host.tickEvent).toHaveBeenCalledWith(event, true);
    await wrapper
      .get('button[aria-label="Zahnarzt wieder öffnen"]')
      .trigger("click");
    expect(host.tickEvent).toHaveBeenCalledWith(done, false);
  });

  it("keeps the Warum on a phone only where the view says so", () => {
    const why = (title: string, todoId: number) =>
      plannerEntry(aPlannerTodo({ todoId, title, why: "Damit es leichter wird" }));
    const { wrapper } = mountRows({
      rows: [{ entry: why("Eins", 1) }, { entry: why("Zwei", 2) }],
      whyOnPhone: (_: DayRow, index: number) => index < 1,
    });
    const lines = wrapper.findAll(".card-why");
    expect(lines[0]!.classes()).not.toContain("card-why--wide");
    expect(lines[1]!.classes()).toContain("card-why--wide");
  });

  it("shows a compact row's day and the view's choices instead of ▶ and the menu", () => {
    const carried = plannerEntry(
      aPlannerTodo({ todoId: 3, title: "Alt", scheduledDate: "2026-09-30", isOverdue: true }),
    );
    const { wrapper } = mountRows(
      { rows: [{ entry: carried }], compact: true },
      {
        default: ({ item }: { item: DayEntry }) =>
          h("button", { class: "chip" }, `${item.title} heute`),
      },
    );
    expect(wrapper.get(".planner-item__time").text()).toBe("30.09.");
    expect(wrapper.get(".chip").text()).toBe("Alt heute");
  });
});
