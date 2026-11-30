import { enableAutoUnmount, flushPromises, mount } from "@vue/test-utils";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { decideHeldSeries, getHabits } from "../api/day-planner.api";
import { aHabit } from "../test/builders";
import type { HabitResponse } from "../types/habit";
import type { Difficulty } from "../types/streak";
import HeldSeriesQuestion from "./HeldSeriesQuestion.vue";

vi.mock("../api/day-planner.api", () => ({
  getHabits: vi.fn(),
  decideHeldSeries: vi.fn(),
}));
enableAutoUnmount(afterEach);

const TODAY = "2026-11-26";

function held(
  id: number,
  title: string,
  from: Difficulty,
  keepDifficulty: Difficulty | null,
  since: string,
): HabitResponse {
  return aHabit({
    id,
    title,
    streak: {
      mode: "streak",
      difficulty: from,
      current: 23,
      best: 30,
      unit: from === "relaxed" ? "weeks" : "runs",
      held: { since, from, keepDifficulty },
    },
  });
}

function render(active = true) {
  return mount(HeldSeriesQuestion, {
    props: { active },
    global: {
      stubs: {
        ModalDialog: {
          props: ["title"],
          emits: ["close"],
          template:
            "<section data-dialog><h2>{{ title }}</h2><slot /><button data-close @click=\"$emit('close')\">Schließen</button></section>",
        },
      },
    },
  });
}
type Wrapper = ReturnType<typeof render>;
const title = (wrapper: Wrapper) => wrapper.find("[data-dialog] h2");
const decide = (wrapper: Wrapper, decision: string) =>
  wrapper.get(`[data-decision='${decision}']`).trigger("click");

describe("HeldSeriesQuestion", () => {
  beforeEach(() => {
    vi.resetAllMocks();
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(new Date(`${TODAY}T10:00:00Z`));
  });
  afterEach(() => vi.useRealTimers());

  it("asks once Heute opens, one Daily at a time, the oldest first", async () => {
    vi.mocked(getHabits).mockResolvedValue([
      held(2, "Lesen", "adventure", "relaxed", "2026-11-25"),
      aHabit({ id: 3, title: "Wasser" }),
      held(1, "Meditieren", "hardcore", "adventure", "2026-11-24"),
    ]);
    vi.mocked(decideHeldSeries).mockResolvedValue(
      aHabit({
        title: "Meditieren",
        streak: {
          difficulty: "adventure",
          current: 23,
          best: 30,
          unit: "runs",
        },
      }),
    );
    const wrapper = render();
    await flushPromises();
    expect(title(wrapper).text()).toBe("Deine Serie bei „Meditieren“");
    expect(wrapper.text()).toContain(
      "„Meditieren“ ist am Di., 24. Nov. ausgefallen. Auf Hardcore endet damit deine Serie: 23 in Folge.",
    );
    expect(wrapper.get("[data-decision='keep']").text()).toBe(
      "Auf Abenteuer weitermachen, Serie behalten",
    );
    await decide(wrapper, "keep");
    await flushPromises();
    expect(decideHeldSeries).toHaveBeenCalledWith(1, "keep");
    expect(wrapper.text()).toContain(
      "„Meditieren“ zählt jetzt auf Abenteuer weiter: 23 in Folge.",
    );

    // Then the next one: from Abenteuer, keep on Entspannt or end.
    expect(title(wrapper).text()).toBe("Deine Serie bei „Lesen“");
    expect(wrapper.get("[data-decision='keep']").text()).toBe(
      "Auf Entspannt weitermachen, Serie behalten",
    );
    vi.mocked(decideHeldSeries).mockResolvedValue(
      aHabit({
        title: "Lesen",
        streak: { current: 0, best: 30, unit: "runs" },
      }),
    );
    await decide(wrapper, "end");
    await flushPromises();
    expect(decideHeldSeries).toHaveBeenLastCalledWith(2, "end");
    expect(title(wrapper).exists()).toBe(false);
  });

  it("from Entspannt offers the level instead of keeping", async () => {
    vi.mocked(getHabits).mockResolvedValue([
      held(5, "Lesen", "relaxed", null, "2026-11-22"),
    ]);
    vi.mocked(decideHeldSeries).mockResolvedValue(
      aHabit({
        title: "Lesen",
        streak: {
          mode: "level",
          level: 64,
          current: 0,
          best: 6,
          unit: "weeks",
        },
      }),
    );
    const wrapper = render();
    await flushPromises();
    expect(wrapper.find("[data-decision='keep']").exists()).toBe(false);
    expect(wrapper.get("[data-decision='end']").text()).toBe(
      "Serie enden lassen, neu anfangen",
    );
    await decide(wrapper, "level");
    await flushPromises();
    expect(decideHeldSeries).toHaveBeenCalledWith(5, "level");
    expect(wrapper.text()).toContain("„Lesen“ zeigt jetzt das Level: 64.");
  });

  it("asks nothing away from Heute; closing waits for the next time Heute opens", async () => {
    vi.mocked(getHabits).mockResolvedValue([
      held(2, "Lesen", "adventure", "relaxed", "2026-11-25"),
    ]);
    const wrapper = render(false);
    await flushPromises();
    expect(getHabits).not.toHaveBeenCalled();

    await wrapper.setProps({ active: true });
    await flushPromises();
    expect(title(wrapper).exists()).toBe(true);
    await wrapper.get("[data-close]").trigger("click");
    expect(title(wrapper).exists()).toBe(false);
    expect(decideHeldSeries).not.toHaveBeenCalled();

    await wrapper.setProps({ active: false });
    await wrapper.setProps({ active: true });
    await flushPromises();
    expect(getHabits).toHaveBeenCalledTimes(2);
    expect(title(wrapper).exists()).toBe(true);
  });

  it("keeps the question with the server's words when the answer fails", async () => {
    vi.mocked(getHabits).mockResolvedValue([
      held(2, "Lesen", "adventure", "relaxed", "2026-11-25"),
    ]);
    vi.mocked(decideHeldSeries).mockRejectedValue(
      new Error("Diese Serie wartet auf keine Entscheidung."),
    );
    const wrapper = render();
    await flushPromises();
    await decide(wrapper, "keep");
    await flushPromises();
    expect(wrapper.get("[role='alert']").text()).toBe(
      "Diese Serie wartet auf keine Entscheidung.",
    );
    expect(title(wrapper).exists()).toBe(true);
  });
});
