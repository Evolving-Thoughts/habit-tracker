import { enableAutoUnmount, flushPromises, mount } from "@vue/test-utils";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createMemoryHistory, createRouter } from "vue-router";
import { getNudgeState, takeDayOff } from "../api/nudges.api";
import { timerKey, type TimerController } from "../composables/useTimer";
import { VIEWS } from "../router";
import type { NudgeState } from "../types/nudges";
import DayOffQuestion from "./DayOffQuestion.vue";

vi.mock("../api/nudges.api", () => ({
  getNudgeState: vi.fn(),
  takeDayOff: vi.fn(),
}));
enableAutoUnmount(afterEach);

const state = (over: Partial<NudgeState> = {}): NudgeState => ({
  serverNow: "2026-11-23T09:00:00.000Z",
  active: true,
  withinWorkHours: true,
  dayOff: false,
  workedMinutes: 0,
  stopwatchRunning: false,
  openTimerId: null,
  focus: { kind: "todo", id: 7, title: "Steuer sortieren" },
  firstNudgeShown: true,
  ...over,
});

const start = vi.fn();
async function render(path = "/heute?frage=heute-frei") {
  const router = createRouter({
    history: createMemoryHistory(),
    routes: VIEWS.map(({ name, path }) => ({
      name,
      path,
      component: { render: () => null },
    })),
  });
  await router.push(path);
  const wrapper = mount(DayOffQuestion, {
    global: {
      plugins: [router],
      provide: {
        [timerKey as symbol]: { start } as unknown as TimerController,
      },
      stubs: {
        ModalDialog: {
          props: ["title"],
          emits: ["close"],
          template:
            "<section><h2>{{ title }}</h2><slot /><button data-close @click=\"$emit('close')\">Schließen</button></section>",
        },
      },
    },
  });
  await flushPromises();
  return { wrapper, router };
}
const button = (
  wrapper: Awaited<ReturnType<typeof render>>["wrapper"],
  label: string,
) => {
  const found = wrapper.findAll("button").find((item) => item.text() === label);
  if (!found) throw new Error(`No button "${label}"`);
  return found;
};

describe("DayOffQuestion", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.mocked(getNudgeState).mockResolvedValue(state());
    vi.mocked(takeDayOff).mockResolvedValue(state({ dayOff: true }));
  });

  it("stays closed without the question in the address", async () => {
    const { wrapper } = await render("/heute");
    expect(wrapper.find("section").exists()).toBe(false);
    expect(getNudgeState).not.toHaveBeenCalled();
  });

  it("asks in the agreed words with the focus quest", async () => {
    const { wrapper } = await render();
    expect(wrapper.get("h2").text()).toBe("Heute frei nehmen?");
    expect(wrapper.text()).toContain(
      "Wenn du krank bist oder dir den Tag freinimmst: Gönn ihn dir, bis morgen kommt keine Erinnerung mehr.",
    );
    expect(wrapper.text()).toContain(
      "Ist es eher, dass du gerade keine Lust hast? Dann reichen oft 5 Minuten an „Steuer sortieren“, um reinzukommen. Danach entscheidest du neu.",
    );
    const buttons = wrapper.findAll(".day-off-question__answers button");
    expect(buttons.map((item) => item.text())).toEqual([
      "Doch 5 Minuten",
      "Ja, heute frei",
    ]);
    expect(buttons[0]!.classes()).toContain("btn--primary");
    expect(buttons[1]!.classes()).not.toContain("btn--primary");
  });

  it("starts five minutes on the focus quest and closes", async () => {
    const { wrapper, router } = await render();
    await button(wrapper, "Doch 5 Minuten").trigger("click");
    await flushPromises();
    expect(start).toHaveBeenCalledWith({
      kind: "todo",
      targetId: 7,
      title: "Steuer sortieren",
      targetMinutes: 5,
    });
    expect(router.currentRoute.value.query.frage).toBeUndefined();
    expect(takeDayOff).not.toHaveBeenCalled();
  });

  it("takes the day off and closes", async () => {
    const { wrapper, router } = await render();
    await button(wrapper, "Ja, heute frei").trigger("click");
    await flushPromises();
    expect(takeDayOff).toHaveBeenCalledOnce();
    expect(router.currentRoute.value.query.frage).toBeUndefined();
    expect(start).not.toHaveBeenCalled();
  });

  it("offers only the day off when the day has no focus quest", async () => {
    vi.mocked(getNudgeState).mockResolvedValue(state({ focus: null }));
    const { wrapper } = await render();
    expect(wrapper.text()).not.toContain("Doch 5 Minuten");
    expect(button(wrapper, "Ja, heute frei").classes()).toContain(
      "btn--primary",
    );
  });

  it("closes without an answer and keeps the day", async () => {
    const { wrapper, router } = await render();
    await wrapper.get("[data-close]").trigger("click");
    await flushPromises();
    expect(router.currentRoute.value.query.frage).toBeUndefined();
    expect(takeDayOff).not.toHaveBeenCalled();
  });

  it("names the failure and stays open when the day off fails", async () => {
    vi.mocked(takeDayOff).mockRejectedValue(new Error("Keine Verbindung."));
    const { wrapper, router } = await render();
    await button(wrapper, "Ja, heute frei").trigger("click");
    await flushPromises();
    expect(wrapper.get('[role="alert"]').text()).toBe("Keine Verbindung.");
    expect(router.currentRoute.value.query.frage).toBe("heute-frei");
  });
});
