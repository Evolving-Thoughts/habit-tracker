import {
  enableAutoUnmount,
  flushPromises,
  mount,
  type DOMWrapper,
} from "@vue/test-utils";
import { afterEach, describe, expect, it } from "vitest";
import { defineComponent, nextTick, ref } from "vue";
import DateField from "./DateField.vue";

enableAutoUnmount(afterEach);

/** Typing without leaving the field: only `input` fires. */
async function type(
  input: Pick<DOMWrapper<HTMLInputElement>, "element" | "trigger">,
  text: string,
) {
  input.element.value = text;
  await input.trigger("input");
}

function render(initial = "", props: Record<string, unknown> = {}) {
  const value = ref(initial);
  const Host = defineComponent({
    components: { DateField },
    setup: () => ({ value, props }),
    template: `<label for="day">Tag</label><DateField id="day" name="day" today="2026-11-30" v-model="value" v-bind="props" />`,
  });
  const wrapper = mount(Host, { attachTo: document.body });
  const input = () => wrapper.get<HTMLInputElement>('input[name="day"]');
  return { wrapper, value, input };
}

describe("DateField", () => {
  it("shows the value as TT.MM.JJJJ and is labelled by its label", () => {
    const { input } = render("2026-12-01");
    expect(input().element.value).toBe("01.12.2026");
    expect(input().attributes("id")).toBe("day");
    expect(input().attributes("placeholder")).toBe("TT.MM.JJJJ");
  });

  it("takes a whole date while typing, short forms when left", async () => {
    const { input, value } = render();
    await input().setValue("01.12.2026");
    expect(value.value).toBe("2026-12-01");

    await type(input(), "3.12.");
    expect(value.value).toBe("2026-12-01");
    await input().trigger("change");
    expect(value.value).toBe("2026-12-03");
    expect(input().element.value).toBe("03.12.2026");

    await type(input(), "morgen");
    expect(value.value).toBe("2026-12-01");
  });

  it("keeps the value and says why for a date that does not exist", async () => {
    const { wrapper, input, value } = render("2026-12-01");
    await input().setValue("31.02.2026");
    await input().trigger("change");
    expect(value.value).toBe("2026-12-01");
    expect(input().attributes("aria-invalid")).toBe("true");
    const error = wrapper.get('[role="alert"]');
    expect(error.text()).toBe("Bitte gib ein Datum wie 01.12.2026 ein.");
    expect(input().attributes("aria-describedby")).toContain(
      error.attributes("id"),
    );
    await input().setValue("");
    await input().trigger("change");
    expect(value.value).toBe("");
    expect(wrapper.find('[role="alert"]').exists()).toBe(false);
  });

  it("says the limit for a day before min and leaves the decision to the form", async () => {
    const { wrapper, input, value } = render("", { min: "2026-11-23" });
    await input().setValue("20.11.2026");
    await input().trigger("change");
    expect(value.value).toBe("2026-11-20");
    expect(wrapper.get('[role="alert"]').text()).toBe(
      "Bitte gib einen Tag ab dem 23.11.2026 ein.",
    );
  });

  it("opens the month on arrow down with the focus on the day, and picks with Enter", async () => {
    const { wrapper, input, value } = render("2026-12-10");
    await input().trigger("keydown", { key: "ArrowDown" });
    await flushPromises();
    const dialog = wrapper.get('[role="dialog"]');
    expect(input().attributes("aria-expanded")).toBe("true");
    expect(dialog.get('[role="grid"]').attributes("data-month")).toBe(
      "2026-12",
    );
    const chosen = dialog.get('[data-date="2026-12-10"]');
    expect(document.activeElement).toBe(chosen.element);
    expect(chosen.attributes("aria-label")).toBe("Donnerstag, 10. Dezember 2026");
    expect(chosen.element.closest("td")!.getAttribute("aria-selected")).toBe(
      "true",
    );

    await chosen.trigger("keydown", { key: "ArrowRight" });
    await flushPromises();
    expect(document.activeElement).toBe(
      dialog.get('[data-date="2026-12-11"]').element,
    );
    await dialog.get('[data-date="2026-12-11"]').trigger("keydown", {
      key: "PageDown",
    });
    expect(
      wrapper.get('[role="grid"]').attributes("data-month"),
    ).toBe("2027-01");
    await wrapper.get('[data-date="2027-01-11"]').trigger("click");
    expect(value.value).toBe("2027-01-11");
    expect(input().element.value).toBe("11.01.2027");
    expect(wrapper.find('[role="dialog"]').exists()).toBe(false);
    expect(document.activeElement).toBe(input().element);
  });

  it("closes the month with Escape, back in the field", async () => {
    const { wrapper, input } = render("2026-12-10");
    await input().trigger("keydown", { key: "ArrowDown" });
    await flushPromises();
    await wrapper
      .get('[data-date="2026-12-10"]')
      .trigger("keydown", { key: "Escape" });
    expect(wrapper.find('[role="dialog"]').exists()).toBe(false);
    expect(document.activeElement).toBe(input().element);
  });

  it("puts the month away when the field is left or pressed outside, the focus where it went", async () => {
    const { wrapper, input } = render("2026-12-10");
    const outside = document.createElement("button");
    document.body.append(outside);
    await wrapper.get('[aria-label="Kalender öffnen"]').trigger("click");
    await flushPromises();
    expect(wrapper.find('[role="dialog"]').exists()).toBe(true);
    // Opened by the pointer, the field never had the focus: a press outside.
    outside.dispatchEvent(new Event("pointerdown", { bubbles: true }));
    await nextTick();
    expect(wrapper.find('[role="dialog"]').exists()).toBe(false);
    expect(document.activeElement).not.toBe(input().element);

    await input().trigger("keydown", { key: "ArrowDown" });
    await flushPromises();
    await wrapper
      .get('[data-date="2026-12-10"]')
      .trigger("focusout", { relatedTarget: outside });
    expect(wrapper.find('[role="dialog"]').exists()).toBe(false);
    outside.remove();
  });

  it("stays open when its day is redrawn under the focus", async () => {
    const { wrapper } = render("2026-12-10");
    await wrapper.get('input[name="day"]').trigger("keydown", { key: "ArrowDown" });
    await flushPromises();
    const day = wrapper.get('[data-date="2026-12-10"]').element;
    day.dispatchEvent(new FocusEvent("focusout", { bubbles: true, relatedTarget: null }));
    day.remove();
    await flushPromises();
    expect(wrapper.find('[role="dialog"]').exists()).toBe(true);
  });

  it("does not offer days outside min and max", async () => {
    const { wrapper, input } = render("", {
      min: "2026-11-23",
      max: "2026-12-07",
    });
    await input().trigger("keydown", { key: "ArrowDown" });
    expect(
      wrapper.get('[data-date="2026-11-22"]').attributes("disabled"),
    ).toBeDefined();
    expect(
      wrapper.get('[data-date="2026-11-30"]').attributes("aria-current"),
    ).toBe("date");
    expect(
      wrapper.get('button[aria-label="Voriger Monat"]').attributes("disabled"),
    ).toBeDefined();
  });

  it("keeps the keyboard away after a day picked by touch", async () => {
    const { wrapper, input, value } = render("2026-12-10");
    await input().trigger("click");
    await flushPromises();
    const tap = new MouseEvent("click", { bubbles: true });
    Object.defineProperty(tap, "pointerType", { value: "touch" });
    wrapper.get('[data-date="2026-12-12"]').element.dispatchEvent(tap);
    await flushPromises();
    expect(value.value).toBe("2026-12-12");
    expect(wrapper.find('[role="dialog"]').exists()).toBe(false);
    expect(document.activeElement).not.toBe(input().element);
  });

  it("shows the kept value again when the form refuses the new one", async () => {
    const value = ref("2026-12-10");
    const Host = defineComponent({
      components: { DateField },
      setup: () => ({
        value,
        keepFilled: (next: string) => {
          if (next) value.value = next;
        },
      }),
      template: `<DateField name="day" today="2026-11-30" :model-value="value" @update:model-value="keepFilled" />`,
    });
    const wrapper = mount(Host, { attachTo: document.body });
    const input = wrapper.get<HTMLInputElement>('input[name="day"]');
    await input.setValue("");
    await input.trigger("change");
    await flushPromises();
    expect(value.value).toBe("2026-12-10");
    expect(input.element.value).toBe("10.12.2026");
  });

  it("shows a value set from outside", async () => {
    const { input, value } = render();
    value.value = "2026-12-24";
    await nextTick();
    expect(input().element.value).toBe("24.12.2026");
  });
});
