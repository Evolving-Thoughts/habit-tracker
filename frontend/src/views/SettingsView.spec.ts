import { enableAutoUnmount, flushPromises, mount } from "@vue/test-utils";
import { afterEach, describe, expect, it, vi } from "vitest";
import { createMemoryHistory, createRouter } from "vue-router";
import { settingOf, SETTING_GROUPS } from "../utils/settings-groups";
import SettingsView from "./SettingsView.vue";

enableAutoUnmount(afterEach);
afterEach(() => {
  document.body.innerHTML = "";
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

/* The settings themselves are tested on their own; here only the page around them. */
const stubs = Object.fromEntries(
  [
    "WorkPlanSetting",
    "QuestTargetSetting",
    "PostponeSetting",
    "CategorySettings",
    "ThemeSetting",
    "DayBestSetting",
    "FocusBlockSettings",
    "NudgeSettings",
    "CelebrationSettings",
    "HintSettings",
    "SoundEffectSettings",
    "VoiceInputSettings",
    "PushSettings",
    "NativeNotificationSettings",
    "CalendarConnection",
    "ShortcutSettings",
    "DataExportSettings",
  ].map((name) => [name, true]),
);

/** Wide: the app's bar on top, the groups as a list beside their settings. */
function wideScreen(): void {
  vi.stubGlobal("matchMedia", (query: string) => ({
    matches: query === "(min-width: 56rem)",
    addEventListener: () => {},
    removeEventListener: () => {},
  }));
}

async function mountSettings(path = "/einstellungen") {
  const router = createRouter({
    history: createMemoryHistory(),
    routes: [
      {
        path: "/einstellungen",
        name: "settings",
        component: { template: "<div />" },
      },
    ],
  });
  await router.push(path);
  const wrapper = mount(SettingsView, {
    props: { email: "jonas@example.test" },
    attachTo: document.body,
    global: { plugins: [router], stubs },
  });
  await flushPromises();
  return { wrapper, router };
}

const heads = (wrapper: Awaited<ReturnType<typeof mountSettings>>["wrapper"]) =>
  wrapper.findAll(".settings-group__toggle");

describe("SettingsView on a phone", () => {
  it("shows the eight groups in order, each closed with its summary", async () => {
    const { wrapper } = await mountSettings();
    expect(
      heads(wrapper).map((head) => head.get(".settings-group__title").text()),
    ).toEqual([
      "Planen und Ziele",
      "Kategorien",
      "Fokus",
      "Benachrichtigungen",
      "Feiern und Töne",
      "Darstellung und Eingabe",
      "Kalender und Daten",
      "Konto",
    ]);
    for (const head of heads(wrapper))
      expect(head.attributes("aria-expanded")).toBe("false");
    expect(heads(wrapper)[7]!.text()).toContain("jonas@example.test");
    expect(wrapper.find('nav[aria-label="Abschnitte der Einstellungen"]').exists()).toBe(false);
  });

  it("opens a group in place and keeps the others as they are", async () => {
    const { wrapper } = await mountSettings();
    const fokus = heads(wrapper)[2]!;
    await fokus.trigger("click");
    expect(fokus.attributes("aria-expanded")).toBe("true");
    const body = wrapper.get(`#${fokus.attributes("aria-controls")}`);
    expect(body.attributes("hidden")).toBeUndefined();
    expect(body.findAll("h3").map((title) => title.text())).toEqual([
      "Fokus-Sperre",
      "Erinnerungen bei Ablenkung",
    ]);
    expect(body.text()).toContain("Den Klang wählst du direkt im Fokus-Modus");
    expect(heads(wrapper)[0]!.attributes("aria-expanded")).toBe("false");
  });

  it("finds a setting by a keyword, opens its group, and says when nothing fits", async () => {
    const { wrapper } = await mountSettings();
    await wrapper.get('input[type="search"]').setValue("dunkel");
    const open = heads(wrapper).filter((head) => head.isVisible());
    expect(open.map((head) => head.get(".settings-group__title").text())).toEqual([
      "Darstellung und Eingabe",
    ]);
    expect(open[0]!.attributes("aria-expanded")).toBe("true");
    expect(wrapper.get("#abschnitt-darstellung").isVisible()).toBe(true);
    expect(wrapper.get("#abschnitt-spracheingabe").isVisible()).toBe(false);

    await wrapper.get('input[type="search"]').setValue("Raumschiff");
    expect(wrapper.text()).toContain("Keine Einstellung zu „Raumschiff“");
  });

  it("opens the group of an old address and puts the focus on the setting's title", async () => {
    Element.prototype.scrollIntoView = vi.fn();
    const { wrapper } = await mountSettings("/einstellungen?abschnitt=toene");
    expect(heads(wrapper)[4]!.attributes("aria-expanded")).toBe("true");
    expect(document.activeElement?.textContent?.trim()).toBe("Töne");
    expect(document.activeElement?.tagName).toBe("H3");
    expect(wrapper.find("#abschnitt-toene").exists()).toBe(true);
  });
});

describe("SettingsView on a wide screen", () => {
  it("lists the groups beside the chosen one and keeps the choice in the address", async () => {
    wideScreen();
    const { wrapper, router } = await mountSettings();
    const items = wrapper.findAll(".settings-view__nav-item");
    expect(items).toHaveLength(8);
    expect(items[0]!.attributes("aria-current")).toBe("true");
    expect(wrapper.get(".settings-view__chosen").text()).toBe("Planen und Ziele");

    await items[3]!.trigger("click");
    await flushPromises();
    expect(router.currentRoute.value.query.gruppe).toBe("benachrichtigungen");
    expect(wrapper.get(".settings-view__chosen").text()).toBe("Benachrichtigungen");
    expect(
      wrapper.findAll(".settings-view__nav-item")[3]!.attributes("aria-current"),
    ).toBe("true");
  });

  it("chooses the group of the first match while searching", async () => {
    wideScreen();
    const { wrapper } = await mountSettings();
    await wrapper.get('input[type="search"]').setValue("google");
    expect(wrapper.get(".settings-view__chosen").text()).toBe("Kalender und Daten");
    expect(wrapper.findAll(".settings-view__nav-item")).toHaveLength(1);
  });
});

describe("every setting has one group", () => {
  it("leads each address of the former seventeen sections to a group", () => {
    const old = [
      "wochenziel",
      "arbeitsziel",
      "kategorien",
      "darstellung",
      "das-beste",
      "verschieben",
      "fokus-sperre",
      "ablenkung",
      "hinweise",
      "fokus-klaenge",
      "toene",
      "spracheingabe",
      "benachrichtigungen",
      "google-kalender",
      "tastatur",
      "meine-daten",
      "konto",
    ];
    for (const name of old) expect(settingOf(name)).not.toBeNull();
    const ids = SETTING_GROUPS.flatMap((group) =>
      group.entries.map((entry) => entry.id),
    );
    expect(new Set(ids).size).toBe(ids.length);
  });
});
