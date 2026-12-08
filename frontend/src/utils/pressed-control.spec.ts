import { afterEach, describe, expect, it, vi } from "vitest";
import {
  lastPressedControl,
  PRESS_MEMORY_MS,
  watchPressedControls,
} from "./pressed-control";

const press = (id: string) =>
  document
    .getElementById(id)!
    .dispatchEvent(new Event("pointerdown", { bubbles: true }));

afterEach(() => {
  document.body.innerHTML = "";
  vi.useRealTimers();
});

describe("lastPressedControl", () => {
  it("remembers the control a pointer pressed, also through its icon", () => {
    watchPressedControls();
    document.body.innerHTML =
      '<button id="plus"><svg><path id="icon"></path></svg></button><p id="text">x</p>';
    document
      .getElementById("icon")!
      .dispatchEvent(new Event("pointerdown", { bubbles: true }));
    expect(lastPressedControl()?.id).toBe("plus");

    document
      .getElementById("text")!
      .dispatchEvent(new Event("pointerdown", { bubbles: true }));
    expect(lastPressedControl()).toBeNull();
  });

  it("forgets a control that left the page", () => {
    watchPressedControls();
    document.body.innerHTML = '<button id="gone">x</button>';
    document
      .getElementById("gone")!
      .dispatchEvent(new Event("pointerdown", { bubbles: true }));
    document.body.innerHTML = "";
    expect(lastPressedControl()).toBeNull();
  });

  it("forgets the press after a moment, after a key and on a disabled control", () => {
    vi.useFakeTimers();
    watchPressedControls();
    document.body.innerHTML =
      '<button id="a">a</button><button id="off" disabled>b</button>';
    press("a");
    vi.advanceTimersByTime(PRESS_MEMORY_MS + 1);
    expect(lastPressedControl()).toBeNull();

    press("a");
    document.dispatchEvent(new KeyboardEvent("keydown", { key: "?" }));
    expect(lastPressedControl()).toBeNull();

    press("off");
    expect(lastPressedControl()).toBeNull();
  });
});
