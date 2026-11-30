import { enableAutoUnmount, flushPromises, mount } from "@vue/test-utils";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { getHabits } from "../api/day-planner.api";
import { aHabit } from "../test/builders";
import { choose } from "../test/combobox";
import { emptyWhen, type WhenDraft } from "../utils/routine-cue";
import WhenField from "./WhenField.vue";

vi.mock("../api/day-planner.api", () => ({ getHabits: vi.fn() }));
enableAutoUnmount(afterEach);

function mountField(when: WhenDraft = emptyWhen(), selfId: number | null = 2) {
  const wrapper = mount(WhenField, {
    props: {
      modelValue: when,
      "onUpdate:modelValue": (next: WhenDraft) =>
        wrapper.setProps({ modelValue: next }),
      selfId,
      title: "Dehnen",
    },
  });
  return wrapper;
}
const pressed = (wrapper: ReturnType<typeof mountField>) =>
  wrapper.findAll("[aria-pressed='true']").map((button) => button.text());
const value = (wrapper: ReturnType<typeof mountField>) =>
  wrapper.props("modelValue") as WhenDraft;

describe("WhenField", () => {
  beforeEach(() => {
    vi.mocked(getHabits).mockResolvedValue([
      aHabit({ id: 1, title: "Zähneputzen" }),
      aHabit({ id: 2, title: "Dehnen", cueHabitId: 1 }),
      aHabit({ id: 3, title: "Tagesplan", cueHabitId: 2 }),
      aHabit({ id: 4, title: "Lesen" }),
    ]);
  });

  it("starts with nothing pressed and no input for a new Daily", () => {
    const wrapper = mountField();
    expect(wrapper.text()).toContain("Wann? · optional");
    expect(pressed(wrapper)).toEqual([]);
    expect(wrapper.find("input").exists()).toBe(false);
  });

  it("shows the chosen kind's input; another segment keeps it for the way back, the pressed one again empties all", async () => {
    const wrapper = mountField({
      ...emptyWhen(),
      choice: "time",
      timeOfDay: "07:00",
    });
    expect(pressed(wrapper)).toEqual(["Uhrzeit"]);
    expect(
      wrapper.get<HTMLInputElement>('input[name="timeOfDay"]').element.value,
    ).toBe("07:00");

    await wrapper.get("[data-test='when-text']").trigger("click");
    expect(value(wrapper)).toEqual({
      ...emptyWhen(),
      choice: "text",
      timeOfDay: "07:00",
    });
    expect(wrapper.find('input[name="timeOfDay"]').exists()).toBe(false);
    expect(wrapper.get("label[for$='-text']").text()).toBe("Wonach?");
    expect(wrapper.get('input[name="cueText"]').attributes("placeholder")).toBe(
      "nach dem Frühstück",
    );

    await wrapper.get("[data-test='when-text']").trigger("click");
    expect(value(wrapper)).toEqual(emptyWhen());
    expect(pressed(wrapper)).toEqual([]);
  });

  it("fills in a suggestion with a tap", async () => {
    const wrapper = mountField({ ...emptyWhen(), choice: "text" });
    const chips = wrapper.findAll(".chip");
    expect(chips.map((chip) => chip.text())).toEqual([
      "nach dem Aufstehen",
      "nach dem Mittagessen",
      "wenn ich heimkomme",
    ]);
    await chips[2]!.trigger("click");
    expect(value(wrapper).cueText).toBe("wenn ich heimkomme");
    expect(chips[2]!.attributes("aria-pressed")).toBe("true");
  });

  it("offers the other Dailies but not those behind this one, and hints where it will stand", async () => {
    const wrapper = mountField({ ...emptyWhen(), choice: "habit" });
    await flushPromises();
    expect(wrapper.get("label[for$='-cue']").text()).toBe(
      "Nach welchem Daily?",
    );
    const options = wrapper.findAll("[role='option']").map((row) => row.text());
    expect(options).toEqual(["Zähneputzen", "Lesen"]);

    await choose(wrapper, "[role='combobox']", "Zähne");
    expect(value(wrapper).cueHabitId).toBe(1);
    expect(wrapper.text()).toContain(
      "In Heute steht „Dehnen“ direkt dahinter. An Tagen ohne „Zähneputzen“ steht es am Ende.",
    );
  });

  it("says it is loading, and that there is no other Daily only once loaded", async () => {
    let resolve: (habits: ReturnType<typeof aHabit>[]) => void = () => {};
    vi.mocked(getHabits).mockReturnValue(
      new Promise((done) => (resolve = done)),
    );
    const wrapper = mountField({ ...emptyWhen(), choice: "habit" });
    await flushPromises();
    expect(wrapper.text()).toContain("Lädt die Dailies …");
    expect(wrapper.text()).not.toContain("Es gibt noch kein anderes Daily");
    resolve([aHabit({ id: 2, title: "Dehnen" })]);
    await flushPromises();
    expect(wrapper.text()).not.toContain("Lädt die Dailies …");
    expect(wrapper.text()).toContain(
      "Es gibt noch kein anderes Daily, hinter dem es stehen kann.",
    );
  });

  it("says when the Dailies could not be loaded and tries again", async () => {
    vi.mocked(getHabits).mockRejectedValueOnce(new Error("offline"));
    const wrapper = mountField({ ...emptyWhen(), choice: "habit" });
    await flushPromises();
    expect(wrapper.get("[role='alert']").text()).toBe(
      "Die Dailies konnten nicht geladen werden.",
    );
    expect(wrapper.text()).not.toContain("Es gibt noch kein anderes Daily");
    const retry = wrapper
      .findAll("button")
      .find((button) => button.text() === "Erneut versuchen")!;
    await retry.trigger("click");
    await flushPromises();
    expect(getHabits).toHaveBeenCalledTimes(2);
    expect(wrapper.find("[role='alert']").exists()).toBe(false);
    expect(wrapper.findAll("[role='option']").map((row) => row.text())).toEqual(
      ["Zähneputzen", "Lesen"],
    );
  });

  it("reads the Dailies only once Nach Daily is chosen", async () => {
    const wrapper = mountField();
    await flushPromises();
    expect(getHabits).not.toHaveBeenCalled();
    await wrapper.get("[data-test='when-habit']").trigger("click");
    await flushPromises();
    expect(getHabits).toHaveBeenCalledOnce();
  });
});
