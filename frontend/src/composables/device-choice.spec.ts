import { afterEach, describe, expect, it, vi } from "vitest";
import { nextTick, watch } from "vue";
import {
  asFlag,
  asJson,
  asText,
  deviceChoice,
  oneOf,
  resetDeviceChoices,
  stringList,
} from "./device-choice";

afterEach(() => vi.restoreAllMocks());

type Pane = "list" | "board";
const pane = () => deviceChoice<Pane>("spec:pane", "list", oneOf(["list", "board"]));

const blockStorage = (method: "getItem" | "setItem" | "removeItem") =>
  vi.spyOn(Storage.prototype, method).mockImplementation(() => {
    throw new Error("blocked");
  });

describe("deviceChoice", () => {
  it("gives the default when nothing is stored", () => {
    expect(pane().value).toBe("list");
  });

  it("reads a valid stored value and ignores an invalid one", () => {
    localStorage.setItem("spec:pane", "board");
    resetDeviceChoices();
    expect(pane().value).toBe("board");

    localStorage.setItem("spec:pane", "sideways");
    resetDeviceChoices();
    expect(pane().value).toBe("list");
  });

  it("stores a new value at once", () => {
    pane().value = "board";
    expect(localStorage.getItem("spec:pane")).toBe("board");
  });

  it("shares one ref per key between callers", async () => {
    const first = pane();
    const second = pane();
    expect(second).toBe(first);
    const seen: Pane[] = [];
    watch(second, (value) => seen.push(value));
    first.value = "board";
    await nextTick();
    expect(second.value).toBe("board");
    expect(seen).toEqual(["board"]);
  });

  it("goes back to what is stored on reset", () => {
    pane().value = "board";
    localStorage.clear();
    resetDeviceChoices();
    expect(pane().value).toBe("list");
  });

  it("falls back to the default when storage cannot be read", () => {
    localStorage.setItem("spec:pane", "board");
    blockStorage("getItem");
    resetDeviceChoices();
    expect(pane().value).toBe("list");
  });

  it("keeps a choice in memory when storage cannot be written", () => {
    blockStorage("setItem");
    blockStorage("removeItem");
    expect(() => (pane().value = "board")).not.toThrow();
    expect(pane().value).toBe("board");
    // True is kept as no entry: a removal that fails.
    const flag = deviceChoice("spec:flag", true, asFlag(null, "off"));
    expect(() => (flag.value = true)).not.toThrow();
  });
});

describe("formats", () => {
  it("ignores malformed or unfitting JSON", () => {
    const list = deviceChoice<string[]>("spec:list", [], asJson(stringList));
    localStorage.setItem("spec:list", "[not json");
    resetDeviceChoices();
    expect(list.value).toEqual([]);

    localStorage.setItem("spec:list", '{"a":1}');
    resetDeviceChoices();
    expect(list.value).toEqual([]);

    localStorage.setItem("spec:list", '["a",2,"b"]');
    resetDeviceChoices();
    expect(list.value).toEqual(["a", "b"]);

    list.value = ["c"];
    expect(localStorage.getItem("spec:list")).toBe('["c"]');
  });

  it("keeps the unstored value of a set as no entry", () => {
    const theme = deviceChoice(
      "spec:theme",
      "system",
      oneOf(["system", "dark"], "system"),
    );
    theme.value = "dark";
    expect(localStorage.getItem("spec:theme")).toBe("dark");
    theme.value = "system";
    expect(localStorage.getItem("spec:theme")).toBeNull();
  });

  it("keeps a switch as its two texts", () => {
    const open = deviceChoice("spec:open", true, asFlag("open", "closed"));
    open.value = false;
    expect(localStorage.getItem("spec:open")).toBe("closed");
    open.value = true;
    expect(localStorage.getItem("spec:open")).toBe("open");

    const keys = deviceChoice("spec:keys", true, asFlag(null, "off"));
    keys.value = false;
    expect(localStorage.getItem("spec:keys")).toBe("off");
    keys.value = true;
    expect(localStorage.getItem("spec:keys")).toBeNull();
  });

  it("keeps any text, null as no entry", () => {
    const id = deviceChoice("spec:id", null, asText);
    id.value = "abc";
    expect(localStorage.getItem("spec:id")).toBe("abc");
    id.value = null;
    expect(localStorage.getItem("spec:id")).toBeNull();
  });
});

describe("options", () => {
  it("migrates from an older key once and stores the result", () => {
    localStorage.setItem("spec:old", "yes");
    const migrated = deviceChoice<string | null>("spec:new", null, asText, {
      migrate: { from: "spec:old", read: (text: string) => `was ${text}` },
    });
    expect(migrated.value).toBe("was yes");
    expect(localStorage.getItem("spec:new")).toBe("was yes");
  });

  it("follows another tab only when asked to", () => {
    const followed = deviceChoice("spec:followed", null, asText, {
      otherTabs: true,
    });
    const own = deviceChoice("spec:own", null, asText);
    localStorage.setItem("spec:followed", "there");
    localStorage.setItem("spec:own", "there");
    window.dispatchEvent(new StorageEvent("storage", { key: "spec:followed" }));
    window.dispatchEvent(new StorageEvent("storage", { key: "spec:own" }));
    expect(followed.value).toBe("there");
    expect(own.value).toBeNull();

    // A cleared storage in the other tab.
    localStorage.clear();
    window.dispatchEvent(new StorageEvent("storage", { key: null }));
    expect(followed.value).toBeNull();
  });
});
