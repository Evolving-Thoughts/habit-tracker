import { enableAutoUnmount, mount } from "@vue/test-utils";
import { afterEach, describe, expect, it } from "vitest";
import type { ImportPreview } from "../types/data-export";
import ImportDialog from "./ImportDialog.vue";

enableAutoUnmount(afterEach);
afterEach(() => {
  document.body.innerHTML = "";
});

const preview = (
  mode: "merge" | "replace",
  refusal: string | null = null,
): ImportPreview => ({
  mode,
  token: "t".repeat(64),
  exportedAt: "2026-12-01T10:00:00.000Z",
  kinds: [
    { kind: "todos", incoming: 3, added: 1, present: 2, left: 0, current: 5 },
    { kind: "habits", incoming: 0, added: 0, present: 0, left: 0, current: 2 },
    { kind: "workGoals", incoming: 2, added: 2, present: 0, left: 0, current: 0 },
  ],
  refusal,
});

function open(mode: "merge" | "replace", refusal: string | null = null) {
  return mount(ImportDialog, {
    props: {
      state: {
        step: "preview",
        fileName: "sicherung.json",
        text: "{}",
        mode,
        preview: preview(mode, refusal),
      },
      returnFocus: () => null,
    },
    attachTo: document.body,
  });
}

describe("ImportDialog", () => {
  it("previews Ergänzen as new and present entries, with a primary button", () => {
    const wrapper = open("merge");
    expect(wrapper.text()).toContain("exportiert am 01.12.2026");
    const rows = wrapper.findAll("li").map((row) => row.text());
    expect(rows).toEqual([
      "Quests und Kampagnen1 neu · 2 schon vorhanden",
      "Arbeitsziele2 neu",
    ]);
    const button = wrapper.get('[data-test="confirm-import"]');
    expect(button.text()).toBe("Ergänzen");
    expect(button.attributes("data-primary")).toBeDefined();
    expect(button.classes()).not.toContain("btn--danger");
  });

  it("makes only the last step of Alles ersetzen red, with what goes and comes", async () => {
    const wrapper = open("replace");
    const rows = wrapper.findAll("li").map((row) => row.text());
    expect(rows).toEqual([
      "Quests und Kampagnenjetzt 5 · danach 1",
      "Dailiesjetzt 2 · danach 0",
      "Arbeitszielejetzt 0 · danach 2",
    ]);
    const button = wrapper.get('[data-test="confirm-import"]');
    expect(button.text()).toBe("Ja, alles ersetzen");
    expect(button.classes()).toContain("btn--danger");
    await button.trigger("click");
    expect(wrapper.emitted("confirm")).toHaveLength(1);
  });

  it("names why replacing cannot run and keeps the red step shut", () => {
    const wrapper = open("replace", "Beende zuerst die Stoppuhr.");
    expect(wrapper.text()).toContain("Beende zuerst die Stoppuhr.");
    expect(
      wrapper.get('[data-test="confirm-import"]').attributes("disabled"),
    ).toBeDefined();
  });

  it("asks for the other mode", async () => {
    const wrapper = open("merge");
    await wrapper.get('input[value="replace"]').setValue(true);
    expect(wrapper.emitted("mode")).toEqual([["replace"]]);
  });
});
