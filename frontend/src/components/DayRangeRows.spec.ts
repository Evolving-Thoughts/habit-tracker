import { enableAutoUnmount, mount } from "@vue/test-utils";
import { afterEach, describe, expect, it } from "vitest";
import { rowsOf, type DayRow } from "../utils/day-plan";
import DayRangeRows from "./DayRangeRows.vue";
import TimeField from "./TimeField.vue";

enableAutoUnmount(afterEach);

const monday = { weekday: "monday", from: "09:00", to: "17:00" } as const;

function render(
  rows: DayRow[] = rowsOf([monday], [{ weekday: "monday", minutes: 480, custom: false }]),
  withGoal = true,
) {
  const wrapper = mount(DayRangeRows, {
    props: {
      rows,
      label: "Arbeitszeit und Arbeitsziel",
      withGoal,
      "onUpdate:rows": (next: DayRow[]) => wrapper.setProps({ rows: next }),
    },
  });
  return wrapper;
}
type Wrapper = ReturnType<typeof render>;

const row = (wrapper: Wrapper, day: string) =>
  wrapper.get(`[data-test="day-${day}"]`);
const lastCommit = (wrapper: Wrapper) =>
  wrapper.emitted("commit")!.at(-1)![0] as DayRow[];
const goalField = (wrapper: Wrapper, day: string) =>
  row(wrapper, day).get<HTMLInputElement>('input[name$="-goal"]');
function timeField(wrapper: Wrapper, day: string, edge: "von" | "bis") {
  const name = { monday: "Montag", tuesday: "Dienstag" }[day]!;
  return wrapper
    .findAllComponents(TimeField)
    .find((field) => field.props("ariaLabel") === `${name} ${edge}`)!;
}

describe("DayRangeRows", () => {
  it("shows a day with times and a free day with empty fields and no ×", () => {
    const wrapper = render();
    expect(timeField(wrapper, "monday", "von").props("modelValue")).toBe("09:00");
    expect(goalField(wrapper, "monday").element.value).toBe("8");
    expect(row(wrapper, "monday").find('[aria-label="Montag frei machen"]').exists()).toBe(true);
    expect(timeField(wrapper, "tuesday", "von").props("modelValue")).toBe("");
    expect(row(wrapper, "tuesday").find("button").exists()).toBe(false);
    expect(row(wrapper, "tuesday").get('input[type="range"]').attributes("aria-valuetext")).toBe("frei");
  });

  it("moves a handle by quarter hours, the goal following live, and saves when let go", async () => {
    const wrapper = render();
    const start = row(wrapper, "monday").findAll('input[type="range"]')[0]!;
    expect(start.attributes("step")).toBe("15");
    (start.element as HTMLInputElement).value = "480";
    await start.trigger("input");
    expect(goalField(wrapper, "monday").element.value).toBe("9");
    expect(wrapper.emitted("commit")).toBeUndefined();
    await start.trigger("change");
    expect(lastCommit(wrapper)[0]).toMatchObject({
      span: { from: 480, to: 1020 },
      goal: 540,
      customGoal: false,
    });
  });

  it("never lets the start pass the end", async () => {
    const wrapper = render();
    const [start] = row(wrapper, "monday").findAll('input[type="range"]');
    await start!.setValue("1200");
    expect((start!.element as HTMLInputElement).value).toBe("1005");
  });

  it("takes any typed minute and keeps a typed goal when the span moves", async () => {
    const wrapper = render();
    await goalField(wrapper, "monday").setValue("6");
    await goalField(wrapper, "monday").trigger("change");
    expect(lastCommit(wrapper)[0]).toMatchObject({ goal: 360, customGoal: true });
    expect(goalField(wrapper, "monday").classes()).toContain(
      "day-rows__goal-input--own",
    );

    timeField(wrapper, "monday", "bis").vm.$emit("commit", "18:07");
    await wrapper.vm.$nextTick();
    expect(lastCommit(wrapper)[0]).toMatchObject({
      span: { from: 540, to: 1087 },
      goal: 360,
    });
  });

  it("follows the span again once the goal field is emptied", async () => {
    const wrapper = render(
      rowsOf([monday], [{ weekday: "monday", minutes: 300, custom: true }]),
    );
    await goalField(wrapper, "monday").setValue("");
    await goalField(wrapper, "monday").trigger("change");
    expect(lastCommit(wrapper)[0]).toMatchObject({ goal: 480, customGoal: false });
  });

  it("gives a free day times from one typed edge", async () => {
    const wrapper = render();
    timeField(wrapper, "tuesday", "von").vm.$emit("commit", "10:00");
    await wrapper.vm.$nextTick();
    expect(lastCommit(wrapper)[1]).toMatchObject({
      span: { from: 600, to: 1080 },
      goal: 480,
    });
  });

  it("refuses an end before the start and saves nothing", async () => {
    const wrapper = render();
    timeField(wrapper, "monday", "bis").vm.$emit("commit", "08:00");
    await wrapper.vm.$nextTick();
    expect(wrapper.emitted("commit")).toBeUndefined();
    expect(row(wrapper, "monday").get('[role="alert"]').text()).toBe(
      "Das Ende liegt vor dem Beginn.",
    );
  });

  it("frees a day with ×: times and goal go", async () => {
    const wrapper = render();
    await row(wrapper, "monday").get('[aria-label="Montag frei machen"]').trigger("click");
    expect(lastCommit(wrapper)[0]).toEqual({
      weekday: "monday",
      span: null,
      goal: null,
      customGoal: false,
    });
    expect(row(wrapper, "monday").find("button").exists()).toBe(false);
  });

  it("has no goal column for the reminders", () => {
    const wrapper = render(rowsOf([monday], []), false);
    expect(wrapper.find('input[name$="-goal"]').exists()).toBe(false);
    expect(wrapper.text()).not.toContain("Ziel");
  });
});
