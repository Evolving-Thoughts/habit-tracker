import { enableAutoUnmount, flushPromises, mount } from "@vue/test-utils";
import { afterEach, describe, expect, it } from "vitest";
import { defineComponent, nextTick, ref } from "vue";
import TimeField from "./TimeField.vue";

enableAutoUnmount(afterEach);

function render(initial = "") {
  const value = ref(initial);
  const Host = defineComponent({
    components: { TimeField },
    setup: () => ({ value }),
    template: `<label for="at">Um</label><TimeField id="at" name="at" v-model="value" />`,
  });
  const wrapper = mount(Host, { attachTo: document.body });
  const input = () => wrapper.get<HTMLInputElement>('input[name="at"]');
  return { wrapper, value, input };
}

describe("TimeField", () => {
  it("shows 24 hours and takes a whole time while typing", async () => {
    const { input, value } = render("19:00");
    expect(input().element.value).toBe("19:00");
    expect(input().attributes("placeholder")).toBe("HH:MM");
    input().element.value = "1330";
    await input().trigger("input");
    expect(value.value).toBe("13:30");
    input().element.value = "9";
    await input().trigger("input");
    expect(value.value).toBe("13:30");
    await input().trigger("change");
    expect(value.value).toBe("09:00");
    expect(input().element.value).toBe("09:00");
  });

  it("keeps the value and says why for 24:00", async () => {
    const { wrapper, input, value } = render("19:00");
    await input().setValue("24:00");
    await input().trigger("change");
    expect(value.value).toBe("19:00");
    expect(input().attributes("aria-invalid")).toBe("true");
    expect(wrapper.get('[role="alert"]').text()).toBe(
      "Bitte gib eine Uhrzeit wie 13:30 ein.",
    );
  });

  it("picks from the quarter hours with the arrows and Enter", async () => {
    const { wrapper, input, value } = render("19:00");
    await input().trigger("keydown", { key: "ArrowDown" });
    await flushPromises();
    const list = wrapper.get('[role="listbox"]');
    expect(input().attributes("aria-expanded")).toBe("true");
    expect(list.findAll('[role="option"]')).toHaveLength(96);
    const active = () =>
      document.getElementById(input().attributes("aria-activedescendant")!);
    expect(active()?.textContent?.trim()).toBe("19:00");
    expect(active()?.getAttribute("aria-selected")).toBe("true");
    await input().trigger("keydown", { key: "ArrowDown" });
    expect(active()?.textContent?.trim()).toBe("19:15");
    await input().trigger("keydown", { key: "PageDown" });
    expect(active()?.textContent?.trim()).toBe("20:15");
    await input().trigger("keydown", { key: "Enter" });
    expect(value.value).toBe("20:15");
    expect(input().attributes("aria-expanded")).toBe("false");
  });

  it("closes the list with Escape without closing what holds it", async () => {
    const { input } = render("19:00");
    await input().trigger("keydown", { key: "ArrowDown" });
    const escape = new KeyboardEvent("keydown", {
      key: "Escape",
      bubbles: true,
      cancelable: true,
    });
    input().element.dispatchEvent(escape);
    await nextTick();
    expect(escape.defaultPrevented).toBe(true);
    expect(input().attributes("aria-expanded")).toBe("false");
  });

  it("puts the list away on leaving the field or a press outside", async () => {
    const { wrapper, input } = render("19:00");
    await wrapper.get('[aria-label="Uhrzeiten öffnen"]').trigger("click");
    await flushPromises();
    expect(input().attributes("aria-expanded")).toBe("true");
    document.body.dispatchEvent(new Event("pointerdown", { bubbles: true }));
    await nextTick();
    expect(input().attributes("aria-expanded")).toBe("false");

    await input().trigger("keydown", { key: "ArrowDown" });
    expect(input().attributes("aria-expanded")).toBe("true");
    await input().trigger("focusout", { relatedTarget: document.body });
    expect(input().attributes("aria-expanded")).toBe("false");
  });

  it("shows the kept time again when the form refuses the new one", async () => {
    const value = ref("19:00");
    const Host = defineComponent({
      components: { TimeField },
      setup: () => ({
        value,
        keepFilled: (next: string) => {
          if (next) value.value = next;
        },
      }),
      template: `<TimeField name="at" :model-value="value" @update:model-value="keepFilled" />`,
    });
    const wrapper = mount(Host, { attachTo: document.body });
    const input = wrapper.get<HTMLInputElement>('input[name="at"]');
    await input.setValue("");
    await input.trigger("change");
    await flushPromises();
    expect(value.value).toBe("19:00");
    expect(input.element.value).toBe("19:00");
  });

  it("picks with a tap", async () => {
    const { wrapper, input, value } = render();
    await input().trigger("click");
    await wrapper.findAll('[role="option"]')[34]!.trigger("click");
    expect(value.value).toBe("08:30");
    expect(input().element.value).toBe("08:30");
  });
});
