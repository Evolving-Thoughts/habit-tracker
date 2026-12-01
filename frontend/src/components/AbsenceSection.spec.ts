import { enableAutoUnmount, flushPromises, mount } from "@vue/test-utils";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { aViewSession } from "../test/view-session";
import {
  createAbsence,
  deleteAbsence,
  updateAbsence,
} from "../api/absences.api";
import { aHabit } from "../test/builders";
import type { Absence } from "../types/absence";
import AbsenceSection from "./AbsenceSection.vue";

vi.mock("../api/absences.api", () => ({
  createAbsence: vi.fn(),
  updateAbsence: vi.fn(),
  deleteAbsence: vi.fn(),
}));
enableAutoUnmount(afterEach);

const TODAY = "2026-11-26";
const HABITS = [
  aHabit({ id: 1, title: "Lesen" }),
  aHabit({
    id: 2,
    title: "Meditieren",
    progressMode: "streak",
    difficulty: "hardcore",
  }),
  aHabit({ id: 3, title: "Pausiert", isActive: false }),
];

function render(absences: Absence[] = []) {
  return mount(AbsenceSection, {
    props: { habits: HABITS, absences, today: TODAY },
    global: {
      provide: aViewSession().provide,
      stubs: {
        ModalDialog: {
          props: ["title"],
          emits: ["close"],
          template:
            "<section data-dialog><h2>{{ title }}</h2><slot /></section>",
        },
      },
    },
  });
}
type Wrapper = ReturnType<typeof render>;
const button = (wrapper: Wrapper, label: string) => {
  const found = wrapper.findAll("button").find((item) => item.text() === label);
  if (!found) throw new Error(`No button "${label}"`);
  return found;
};
const box = (wrapper: Wrapper, id: number) =>
  wrapper.get<HTMLInputElement>(`[data-daily-id='${id}'] input`);

describe("AbsenceSection", () => {
  beforeEach(() => vi.resetAllMocks());

  it("ticks every active Daily; Hardcore only from tomorrow, said beside it", async () => {
    vi.mocked(createAbsence).mockResolvedValue({
      id: 9,
      from: TODAY,
      to: TODAY,
      habitIds: [1],
    });
    const wrapper = render();
    await button(wrapper, "Auszeit eintragen").trigger("click");
    expect(wrapper.find("[data-daily-id='3']").exists()).toBe(false);
    expect(box(wrapper, 1).element.checked).toBe(true);
    expect(box(wrapper, 2).element.disabled).toBe(true);
    expect(wrapper.get("[data-daily-id='2']").text()).toContain(
      "Hardcore: Auszeit nur ab morgen",
    );

    // From tomorrow on, Hardcore may join, and is ticked as well.
    await wrapper.get("input[name='absenceFrom']").setValue("2026-11-27");
    expect(box(wrapper, 2).element.disabled).toBe(false);
    expect(box(wrapper, 2).element.checked).toBe(true);
    expect(
      (wrapper.get("input[name='absenceTo']").element as HTMLInputElement)
        .value,
    ).toBe("27.11.2026");
    await box(wrapper, 1).setValue(false);
    await wrapper.get("input[name='absenceTo']").setValue("2026-11-29");
    await wrapper.get("form").trigger("submit");
    await flushPromises();
    expect(createAbsence).toHaveBeenCalledWith({
      from: "2026-11-27",
      to: "2026-11-29",
      habitIds: [2],
    });
    expect(wrapper.emitted("changed")).toEqual([["Auszeit eingetragen."]]);
    expect(wrapper.find("[data-dialog]").exists()).toBe(false);
  });

  it("allows up to 7 days back and refuses an empty choice in plain words", async () => {
    const wrapper = render();
    await button(wrapper, "Auszeit eintragen").trigger("click");
    // An earlier day is refused, and not offered in the month.
    const from = wrapper.get("input[name='absenceFrom']");
    await from.setValue("18.11.2026");
    expect(wrapper.text()).toContain(
      "Bitte gib einen Tag ab dem 19.11.2026 ein.",
    );
    await from.setValue("heute");
    expect(wrapper.text()).toContain("Bis zu 7 Tage im Nachhinein möglich.");
    await box(wrapper, 1).setValue(false);
    await wrapper.get("form").trigger("submit");
    await flushPromises();
    expect(wrapper.get("[role='alert']").text()).toBe(
      "Wähle mindestens ein Daily.",
    );
    expect(createAbsence).not.toHaveBeenCalled();
  });

  it("ends a running one early, yesterday its last day, and deletes after asking", async () => {
    vi.mocked(updateAbsence).mockResolvedValue({
      id: 1,
      from: "2026-11-24",
      to: "2026-11-25",
      habitIds: [1, 2],
    });
    vi.mocked(deleteAbsence).mockResolvedValue(undefined);
    const wrapper = render([
      { id: 1, from: "2026-11-24", to: "2026-11-28", habitIds: [1, 2] },
      { id: 2, from: "2026-11-30", to: "2026-12-02", habitIds: [2] },
    ]);
    const row = (id: number) => wrapper.get(`[data-absence-id='${id}']`);
    expect(row(1).text()).toContain("24.–28. Nov.");
    expect(row(1).text()).toContain("läuft bis Sa., 28. Nov.");
    expect(row(1).text()).toContain("Alle Dailies");
    expect(row(2).text()).not.toContain("Früher beenden");

    await row(1)
      .findAll("button")
      .find((b) => b.text() === "Früher beenden")!
      .trigger("click");
    await flushPromises();
    expect(updateAbsence).toHaveBeenCalledWith(1, { to: "2026-11-25" });
    expect(wrapper.emitted("changed")![0]).toEqual([
      "Auszeit beendet. Ab heute zählt wieder alles.",
    ]);

    await row(2)
      .findAll("button")
      .find((b) => b.text() === "Löschen")!
      .trigger("click");
    expect(row(2).text()).toContain(
      "Auszeit löschen? Ihre Läufe zählen dann wieder.",
    );
    expect(deleteAbsence).not.toHaveBeenCalled();
    await button(wrapper, "Ja, löschen").trigger("click");
    await flushPromises();
    expect(deleteAbsence).toHaveBeenCalledWith(2);
  });

  it("shows a refusal at its row", async () => {
    vi.mocked(updateAbsence).mockRejectedValue(
      new Error("Diese Auszeit ist schon vorbei."),
    );
    const wrapper = render([
      { id: 1, from: "2026-11-24", to: "2026-11-28", habitIds: [1] },
    ]);
    await button(wrapper, "Früher beenden").trigger("click");
    await flushPromises();
    expect(wrapper.get("[data-absence-id='1'] [role='alert']").text()).toBe(
      "Diese Auszeit ist schon vorbei.",
    );
  });
});
