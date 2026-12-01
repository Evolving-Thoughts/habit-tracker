import { flushPromises, mount } from "@vue/test-utils";
import { defineComponent, h, ref } from "vue";
import { describe, expect, it, vi } from "vitest";
import { notifyDataChanged } from "./data-sync";
import { useLoader } from "./useLoader";
import { ConnectionError } from "../api/http";

function harness(load: () => Promise<string>, busy = ref(false)) {
  let api!: ReturnType<typeof useLoader<string>>;
  const wrapper = mount(
    defineComponent({
      setup() {
        api = useLoader(load, {
          initial: "",
          fallbackError: "kaputt",
          refreshOnChange: () => !busy.value,
        });
        return () => h("p", api.data.value);
      },
    }),
  );
  return { wrapper, api: () => api };
}

describe("useLoader", () => {
  it("loads on mount and exposes the result", async () => {
    const { wrapper, api } = harness(() => Promise.resolve("A"));
    expect(api().isLoading.value).toBe(true);
    await flushPromises();
    expect(wrapper.text()).toBe("A");
    expect(api().hasLoaded.value).toBe(true);
    expect(api().isLoading.value).toBe(false);
  });

  it("ignores an older response that settles after a newer one", async () => {
    let finishOld!: (value: string) => void;
    const load = vi
      .fn<() => Promise<string>>()
      .mockReturnValueOnce(new Promise((resolve) => (finishOld = resolve)))
      .mockResolvedValueOnce("neu");
    const { wrapper, api } = harness(load);
    await api().reload(false);
    finishOld("alt");
    await flushPromises();
    expect(wrapper.text()).toBe("neu");
  });

  it("reports errors with a fallback message", async () => {
    const { api } = harness(() => Promise.reject("nope"));
    await flushPromises();
    expect(api().errorMessage.value).toBe("kaputt");
  });

  it("keeps shown data without an error of its own when the connection is gone", async () => {
    const load = vi
      .fn<() => Promise<string>>()
      .mockResolvedValueOnce("A")
      .mockRejectedValueOnce(new ConnectionError());
    const { wrapper, api } = harness(load);
    await flushPromises();
    await api().reload(false);
    expect(wrapper.text()).toBe("A");
    expect(api().errorMessage.value).toBeNull();
  });

  it("says so when the very first load finds no connection", async () => {
    const { api } = harness(() => Promise.reject(new ConnectionError()));
    await flushPromises();
    expect(api().errorMessage.value).toContain("Keine Verbindung");
  });

  it("refreshes after data changes unless the view is busy", async () => {
    const busy = ref(false);
    const load = vi.fn(() => Promise.resolve("x"));
    harness(load, busy);
    await flushPromises();
    notifyDataChanged();
    await flushPromises();
    expect(load).toHaveBeenCalledTimes(2);
    busy.value = true;
    notifyDataChanged();
    await flushPromises();
    expect(load).toHaveBeenCalledTimes(2);
  });

  it("keeps a change heard while busy and loads once the view is free", async () => {
    const busy = ref(false);
    const load = vi.fn(() => Promise.resolve("x"));
    harness(load, busy);
    await flushPromises();
    busy.value = true;
    notifyDataChanged();
    await flushPromises();
    expect(load).toHaveBeenCalledTimes(1);
    busy.value = false;
    await flushPromises();
    expect(load).toHaveBeenCalledTimes(2);
    // Nothing missed: freeing the view again loads nothing.
    busy.value = true;
    busy.value = false;
    await flushPromises();
    expect(load).toHaveBeenCalledTimes(2);
  });

  it("does not load twice when the view's own reload already ran", async () => {
    const busy = ref(false);
    const load = vi.fn(() => Promise.resolve("x"));
    const { api } = harness(load, busy);
    await flushPromises();
    busy.value = true;
    notifyDataChanged();
    await api().reload(false);
    busy.value = false;
    await flushPromises();
    expect(load).toHaveBeenCalledTimes(2);
  });

  it("loads again when a parameter changes and aborts the older request", async () => {
    const day = ref("a");
    const signals: AbortSignal[] = [];
    let api!: ReturnType<typeof useLoader<string>>;
    const wrapper = mount(
      defineComponent({
        setup() {
          api = useLoader(
            (signal) => {
              signals.push(signal);
              return Promise.resolve(day.value);
            },
            { initial: "", fallbackError: "kaputt", params: [day] },
          );
          return () => h("p", api.data.value);
        },
      }),
    );
    await flushPromises();
    day.value = "b";
    await flushPromises();
    expect(wrapper.text()).toBe("b");
    expect(signals[0].aborted).toBe(true);
    wrapper.unmount();
    expect(signals[1].aborted).toBe(true);
  });
});
