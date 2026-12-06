import { enableAutoUnmount, flushPromises, mount } from "@vue/test-utils";
import { afterEach, describe, expect, it, vi } from "vitest";
import TodoGoalFields from "./TodoGoalFields.vue";

vi.mock("../api/http", () => ({
  request: vi.fn(async () => [{ id: 3, title: "Laufen" }]),
}));

enableAutoUnmount(afterEach);

const goalFields = (props: Record<string, unknown> = {}) =>
  mount(TodoGoalFields, {
    props: {
      periodStart: "",
      periodEnd: "",
      habitId: null,
      target: "",
      ...props,
    },
  });

describe("TodoGoalFields", () => {
  it("suggests the campaign's target date as the end once a daily is chosen", async () => {
    const wrapper = goalFields({ suggestedEnd: "2027-07-03" });
    await flushPromises();
    await wrapper.setProps({ habitId: 3 });
    expect(wrapper.emitted("update:periodEnd")).toEqual([["2027-07-03"]]);
  });

  it("keeps an end already set and suggests nothing without a date", async () => {
    const set = goalFields({
      suggestedEnd: "2027-07-03",
      periodEnd: "2026-12-31",
    });
    await set.setProps({ habitId: 3 });
    expect(set.emitted("update:periodEnd")).toBeUndefined();

    const none = goalFields({ suggestedEnd: null });
    await none.setProps({ habitId: 3 });
    expect(none.emitted("update:periodEnd")).toBeUndefined();
  });
});
