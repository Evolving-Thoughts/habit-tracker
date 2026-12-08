import { enableAutoUnmount, flushPromises, mount } from "@vue/test-utils";
import { afterEach, describe, expect, it, vi } from "vitest";
import { defineComponent, h, nextTick } from "vue";
import HintNote from "../components/HintNote.vue";
import HintSpot from "../components/HintSpot.vue";
import type { HintsResponse } from "../types/hints";
import {
  createHintsStore,
  HINTS_STORE,
  provideHintScreen,
  type HintsApi,
} from "./useHints";

enableAutoUnmount(afterEach);

const answer = (over: Partial<HintsResponse> = {}): HintsResponse => ({
  enabled: true,
  acknowledged: [],
  ...over,
});

function fakeApi(start: HintsResponse = answer()) {
  let stored = start;
  const api: HintsApi = {
    getHints: vi.fn(async () => stored),
    saveHintsEnabled: vi.fn(async (enabled: boolean) => {
      stored = { ...stored, enabled };
      return stored;
    }),
    acknowledgeHint: vi.fn(async (id) => {
      stored = { ...stored, acknowledged: [...stored.acknowledged, id] };
      return stored;
    }),
    allowHintAgain: vi.fn(async (id) => {
      stored = {
        ...stored,
        acknowledged: stored.acknowledged.filter((other) => other !== id),
      };
      return stored;
    }),
  };
  return api;
}

describe("createHintsStore", () => {
  it("shows no hint before the first read, nor after it failed", async () => {
    const api = fakeApi();
    api.getHints = vi.fn().mockRejectedValue(new Error("offline"));
    const store = createHintsStore(api);
    expect(store.available("cue-anchor")).toBe(false);
    await store.load();
    expect(store.state.value.kind).toBe("unavailable");
    expect(store.available("cue-anchor")).toBe(false);
  });

  it("knows what was tapped away and whether hints are on", async () => {
    const store = createHintsStore(
      fakeApi(answer({ acknowledged: ["start-simple"] })),
    );
    await store.load();
    expect(store.available("cue-anchor")).toBe(true);
    expect(store.available("start-simple")).toBe(false);
    await store.setEnabled(false);
    expect(store.available("cue-anchor")).toBe(false);
  });

  it("lets no read that started before a write land after it", async () => {
    const api = fakeApi();
    const store = createHintsStore(api);
    await store.load();
    let finishRead!: (value: HintsResponse) => void;
    api.getHints = vi.fn(
      () => new Promise<HintsResponse>((resolve) => (finishRead = resolve)),
    );
    const read = store.load();
    await store.acknowledge("micro-break");
    finishRead(answer());
    await read;
    expect(store.available("micro-break")).toBe(false);
  });

  it("marks a hint as writing until the answer, and keeps it open on failure", async () => {
    const api = fakeApi();
    const store = createHintsStore(api);
    await store.load();
    api.acknowledgeHint = vi.fn().mockRejectedValue(new Error("offline"));
    const writing = store.acknowledge("fixed-time");
    const state = store.state.value;
    expect(state.kind === "ready" && state.writing.has("fixed-time")).toBe(
      true,
    );
    await expect(writing).rejects.toThrow("offline");
    const after = store.state.value;
    expect(after.kind === "ready" && after.writing.size).toBe(0);
    expect(store.available("fixed-time")).toBe(true);
  });
});

/** A screen with two places, as the Daily form has. */
function screen(
  store: ReturnType<typeof createHintsStore>,
  moments: {
    simple: boolean;
    cue: boolean;
  },
) {
  const Screen = defineComponent({
    props: { simple: Boolean, cue: Boolean },
    setup(props) {
      provideHintScreen();
      return () =>
        h("div", [
          h(HintSpot, { id: "start-simple", when: props.simple }),
          h(HintSpot, { id: "cue-anchor", when: props.cue }),
        ]);
    },
  });
  return mount(Screen, {
    props: moments,
    global: { provide: { [HINTS_STORE as symbol]: store } },
  });
}

describe("one screen, one hint", () => {
  it("shows the first hint whose moment came and keeps it there", async () => {
    const store = createHintsStore(fakeApi());
    await store.load();
    const wrapper = screen(store, { simple: true, cue: false });
    await nextTick();
    expect(wrapper.findAll("[data-hint]")).toHaveLength(1);
    expect(wrapper.find("[data-hint]").attributes("data-hint-id")).toBe(
      "start-simple",
    );
    await wrapper.setProps({ cue: true });
    expect(wrapper.findAll("[data-hint]")).toHaveLength(1);
    expect(wrapper.find("[data-hint]").attributes("data-hint-id")).toBe(
      "start-simple",
    );
  });

  it("lets the rank decide when both come at once", async () => {
    const store = createHintsStore(fakeApi());
    await store.load();
    const wrapper = screen(store, { simple: true, cue: true });
    await nextTick();
    expect(wrapper.find("[data-hint]").attributes("data-hint-id")).toBe(
      "cue-anchor",
    );
  });

  it("stays quiet after Verstanden, and shows nothing while hints are off", async () => {
    const store = createHintsStore(fakeApi());
    await store.load();
    const wrapper = screen(store, { simple: true, cue: true });
    await nextTick();
    const ok = wrapper
      .findAll("button")
      .find((button) => button.text() === "Verstanden")!;
    await ok.trigger("click");
    await flushPromises();
    expect(wrapper.find("[data-hint]").exists()).toBe(false);

    const off = createHintsStore(fakeApi(answer({ enabled: false })));
    await off.load();
    const quiet = screen(off, { simple: true, cue: true });
    await nextTick();
    expect(quiet.find("[data-hint]").exists()).toBe(false);
  });

  it("shows no hint outside the signed-in app", async () => {
    const wrapper = mount(HintSpot, {
      props: { id: "cue-anchor", when: true },
    });
    await nextTick();
    expect(wrapper.find("[data-hint]").exists()).toBe(false);
  });
});

describe("HintNote", () => {
  it("opens the reason with its sources and says when Verstanden failed", async () => {
    const api = fakeApi();
    const store = createHintsStore(api);
    await store.load();
    const Screen = defineComponent({
      setup() {
        provideHintScreen();
        return () => h(HintNote, { id: "missed-day" });
      },
    });
    const wrapper = mount(Screen, {
      global: { provide: { [HINTS_STORE as symbol]: store } },
    });
    const toggle = wrapper.get("button[aria-expanded]");
    expect(toggle.attributes("aria-expanded")).toBe("false");
    expect(wrapper.text()).not.toContain("Lally u. a., 2010");
    await toggle.trigger("click");
    expect(toggle.attributes("aria-expanded")).toBe("true");
    const link = wrapper.get("a");
    expect(link.text()).toBe("Lally u. a., 2010");
    expect(link.attributes("href")).toBe("https://doi.org/10.1002/ejsp.674");

    api.acknowledgeHint = vi.fn().mockRejectedValue(new Error("offline"));
    await wrapper
      .findAll("button")
      .find((button) => button.text() === "Verstanden")!
      .trigger("click");
    await flushPromises();
    expect(wrapper.get("[role=alert]").text()).toContain("nicht speichern");
  });

  it("puts the focus on the control before it once Verstanden is saved", async () => {
    const store = createHintsStore(fakeApi());
    await store.load();
    const Screen = defineComponent({
      setup() {
        provideHintScreen();
        return () =>
          h("main", [
            h("input", { name: "field" }),
            h(HintSpot, { id: "effort-goal", when: true }),
          ]);
      },
    });
    const wrapper = mount(Screen, {
      attachTo: document.body,
      global: { provide: { [HINTS_STORE as symbol]: store } },
    });
    await nextTick();
    const ok = wrapper
      .findAll("button")
      .find((button) => button.text() === "Verstanden")!;
    (ok.element as HTMLButtonElement).focus();
    await ok.trigger("click");
    await flushPromises();
    expect(wrapper.find("[data-hint]").exists()).toBe(false);
    expect(document.activeElement).toBe(wrapper.get("input").element);
  });
});
