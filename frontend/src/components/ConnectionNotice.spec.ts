import { enableAutoUnmount, flushPromises, mount } from "@vue/test-utils";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { request } from "../api/http";
import { reportConnection } from "../composables/connection";
import ConnectionNotice from "./ConnectionNotice.vue";

enableAutoUnmount(afterEach);

describe("ConnectionNotice", () => {
  beforeEach(() => reportConnection(true));
  afterEach(() => vi.unstubAllGlobals());

  it("says once that the server cannot be reached, and nothing while it can", async () => {
    const wrapper = mount(ConnectionNotice);
    expect(wrapper.text()).toBe("");
    vi.stubGlobal("fetch", vi.fn().mockRejectedValue(new TypeError("Failed")));
    await expect(request("/today")).rejects.toThrow("Keine Verbindung");
    await expect(request("/todos")).rejects.toThrow("Keine Verbindung");
    await flushPromises();
    expect(wrapper.findAll("p")).toHaveLength(1);
    expect(wrapper.text()).toContain("Keine Verbindung.");
    expect(wrapper.text()).toContain("Änderungen lassen sich gerade nicht speichern.");
  });

  it("reloads every view once the server answers again", async () => {
    const changed = vi.fn();
    window.addEventListener("timer-data-changed", changed);
    const wrapper = mount(ConnectionNotice);
    window.dispatchEvent(new Event("offline"));
    await flushPromises();
    expect(wrapper.text()).toContain("Keine Verbindung.");
    vi.stubGlobal(
      "fetch",
      vi.fn().mockResolvedValue(new Response(JSON.stringify({}), { status: 200 })),
    );
    await request("/today");
    await flushPromises();
    expect(wrapper.text()).toBe("");
    expect(changed).toHaveBeenCalledTimes(1);
    window.removeEventListener("timer-data-changed", changed);
  });
});
