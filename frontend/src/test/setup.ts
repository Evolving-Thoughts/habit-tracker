import { config } from "@vue/test-utils";
import { beforeEach } from "vitest";
import { resetDeviceChoices } from "../composables/device-choice";

// Menus teleport to the end of the page; in tests they stay in place, so a
// wrapper finds them like any other part of the component.
config.global.stubs = { ...config.global.stubs, teleport: true };

// Every test starts on a fresh device: nothing stored, every choice at its
// default. Except the short sounds ("Töne"), which read the milestones
// around every completion: specs start with the switch off, so no
// completion reaches for those requests; the sound specs switch it on.
function freshDevice(): void {
  localStorage.clear();
  localStorage.setItem("sounds:effects", JSON.stringify({ enabled: false }));
  resetDeviceChoices();
}
if (typeof localStorage !== "undefined") {
  freshDevice();
  beforeEach(freshDevice);
}

// Browser mocks are not needed by Node-environment IndexedDB tests.
if (typeof HTMLDialogElement !== "undefined") {
  // jsdom has no native top layer. Browser QA verifies real modal/focus behavior.
  Object.defineProperty(HTMLDialogElement.prototype, "showModal", {
    configurable: true,
    value(this: HTMLDialogElement) {
      this.setAttribute("open", "");
    },
  });
  Object.defineProperty(HTMLDialogElement.prototype, "close", {
    configurable: true,
    value(this: HTMLDialogElement) {
      this.removeAttribute("open");
    },
  });
}

// jsdom cannot scroll a real viewport; browser checks cover actual scroll behavior.
if (typeof window !== "undefined") window.scrollTo = () => {};
