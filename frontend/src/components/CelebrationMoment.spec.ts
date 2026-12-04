import { enableAutoUnmount, flushPromises, mount } from "@vue/test-utils";
import { afterEach, describe, expect, it } from "vitest";
import type { Moment } from "../composables/celebrations";
import CelebrationMoment from "./CelebrationMoment.vue";

enableAutoUnmount(afterEach);

const mountMoment = async (moment: Moment) => {
  const wrapper = mount(CelebrationMoment, {
    props: { moment },
    attachTo: document.body,
  });
  await flushPromises();
  return wrapper;
};

describe("CelebrationMoment", () => {
  it("makes a work goal's time the big figure, in the goal's colour, with sparks", async () => {
    const wrapper = await mountMoment({
      kind: "work-goal",
      minutes: 270,
      openToday: 0,
    });
    const dialog = wrapper.get("dialog");
    expect(dialog.attributes("data-moment")).toBe("work-goal");
    expect(dialog.classes()).toContain("moment--loud");
    // No-break spaces keep each number with its unit.
    expect(wrapper.get("#moment-figure").text()).toBe("4 Std. 30 Min.");
    expect(dialog.attributes("aria-describedby")).toBe(
      "moment-figure moment-lines",
    );
    expect(wrapper.findAll(".moment__spark").length).toBeGreaterThan(8);
    expect(document.activeElement).toBe(
      wrapper.get("[data-moment-continue]").element,
    );
  });

  it("shows the day's check with the goal's figure when both come together", async () => {
    const wrapper = await mountMoment({ kind: "day-and-goal", minutes: 240 });
    expect(wrapper.attributes("data-moment")).toBe("day-and-goal");
    expect(wrapper.find(".moment__check").exists()).toBe(true);
    expect(wrapper.get("#moment-figure").text()).toBe("4 Std.");
    expect(wrapper.get("#moment-title").text()).toBe("Tag geschafft");
  });

  it("keeps a campaign's moment quiet: its look back, no sparks", async () => {
    const wrapper = await mountMoment({
      kind: "campaign",
      review: {
        campaign: { id: 1, title: "Buch", why: null, color: null, icon: null },
        totalMinutes: 60,
        startDate: "2026-11-01",
        endDate: "2026-12-04",
        questsDone: 2,
      },
    });
    expect(wrapper.find(".moment__sparks").exists()).toBe(false);
    expect(wrapper.find("#moment-figure").exists()).toBe(false);
    expect(wrapper.text()).toContain("Als Bild speichern");
  });

  it("closes on Weiter", async () => {
    const wrapper = await mountMoment({ kind: "day" });
    await wrapper.get("[data-moment-continue]").trigger("click");
    expect(wrapper.emitted("close")).toHaveLength(1);
  });
});
