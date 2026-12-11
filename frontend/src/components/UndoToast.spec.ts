import { enableAutoUnmount, mount } from "@vue/test-utils";
import { afterEach, describe, expect, it } from "vitest";
import { nextTick } from "vue";
import { trackOpenDialog } from "../composables/open-dialogs";
import UndoToast from "./UndoToast.vue";

enableAutoUnmount(afterEach);

describe("UndoToast", () => {
  it("moves into an open dialog as a popover, where it stays in reach, and back", async () => {
    const wrapper = mount(UndoToast, {
      props: { label: "„Szene“ erledigt" },
      attachTo: document.body,
      global: { stubs: { teleport: false } },
    });
    const toast = () => document.querySelector<HTMLElement>(".undo-toast")!;
    expect(toast().closest("dialog")).toBeNull();
    expect(toast().hasAttribute("popover")).toBe(false);

    const dialog = document.body.appendChild(document.createElement("dialog"));
    const untrack = trackOpenDialog(dialog);
    await nextTick();
    expect(toast().parentElement).toBe(dialog);
    expect(toast().getAttribute("popover")).toBe("manual");
    expect(toast().textContent).toContain("„Szene“ erledigt");

    untrack();
    await nextTick();
    expect(toast().closest("dialog")).toBeNull();
    expect(toast().hasAttribute("popover")).toBe(false);
    dialog.remove();
    wrapper.unmount();
  });
});
