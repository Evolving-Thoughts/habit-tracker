import { enableAutoUnmount, flushPromises, mount } from "@vue/test-utils";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { getPostponeSettings, savePostponeSettings } from "../api/postpone.api";
import PostponeSetting from "./PostponeSetting.vue";

vi.mock("../api/postpone.api", () => ({
  getPostponeSettings: vi.fn(),
  savePostponeSettings: vi.fn(),
}));
enableAutoUnmount(afterEach);

describe("PostponeSetting", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.mocked(getPostponeSettings).mockResolvedValue({
      askOnPostpone: true,
      firstQuestionShown: false,
    });
  });

  it("switches the question off and says it was saved", async () => {
    vi.mocked(savePostponeSettings).mockResolvedValue({
      askOnPostpone: false,
      firstQuestionShown: false,
    });
    const wrapper = mount(PostponeSetting);
    await flushPromises();
    const toggle = wrapper.get('[role="switch"]');
    expect(toggle.attributes("aria-checked")).toBe("true");
    expect(wrapper.text()).toContain("Bei oft verschobenen Quests nachfragen");
    await toggle.trigger("click");
    await flushPromises();
    expect(savePostponeSettings).toHaveBeenCalledWith(false);
    expect(toggle.attributes("aria-checked")).toBe("false");
    expect(wrapper.text()).toContain("Gespeichert.");
  });
});
