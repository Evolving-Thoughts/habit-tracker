import { enableAutoUnmount, flushPromises, mount } from "@vue/test-utils";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { aViewSession } from "../test/view-session";
import {
  answerAdoption,
  createMonthChallenge,
  deleteMonthChallenge,
  endMonthChallenge,
  updateMonthChallenge,
} from "../api/month-challenges.api";
import MonthChallengeSection from "./MonthChallengeSection.vue";
import { aHabit, aMonthChallenge as challenge } from "../test/builders";
import type { MonthChallenges } from "../types/month-challenge";

vi.mock("../api/month-challenges.api", () => ({
  answerAdoption: vi.fn(),
  createMonthChallenge: vi.fn(),
  deleteMonthChallenge: vi.fn(),
  endMonthChallenge: vi.fn(),
  updateMonthChallenge: vi.fn(),
}));
vi.mock("../api/categories.api", () => ({
  getCategories: vi.fn(async () => []),
  createCategory: vi.fn(),
}));
vi.mock("../api/todo-hierarchy.api", () => ({
  getTodoHierarchy: vi.fn(async () => []),
  getDeletionPreview: vi.fn(),
}));
vi.mock("vue-router", () => ({ useRoute: () => ({ query: {} }) }));
enableAutoUnmount(afterEach);

function render(overview: Partial<MonthChallenges> = {}, view = aViewSession()) {
  return mount(MonthChallengeSection, {
    props: {
      overview: {
        today: "2026-11-12",
        current: null,
        next: null,
        past: [],
        ...overview,
      },
      habits: [
        aHabit({ id: 7, title: "Sport" }),
        aHabit({ id: 8, title: "Lesen" }),
        aHabit({ id: 9, title: "Pause", isActive: false }),
      ],
      busy: false,
    },
    attachTo: document.body,
    global: { provide: view.provide },
  });
}

describe("MonthChallengeSection in the Dailies", () => {
  beforeEach(() => vi.clearAllMocks());

  it("shows the running challenge; the earlier ones wait at the bottom of the Dailies", () => {
    const wrapper = render({
      current: challenge(),
      past: [
        challenge({
          id: 2,
          month: "2026-10",
          title: "Lesen",
          status: "succeeded",
          day: null,
        }),
      ],
    });
    const current = wrapper.get('[data-challenge-month="2026-11"]');
    expect(current.get("h3").text()).toBe("Sport");
    expect(current.get(".challenge-item__status").text()).toBe(
      "Tag 12 · 11 von 12 geschafft · noch 18",
    );
    expect(wrapper.find('[data-challenge-month="2026-10"]').exists()).toBe(
      false,
    );
    // Before the 16th the next month waits.
    expect(wrapper.text()).not.toContain("festlegen");
  });

  it("opens the Daily's editor on a tap anywhere but the card's controls", async () => {
    const wrapper = render({ current: challenge() });
    const card = wrapper.get('[data-challenge-month="2026-11"]');
    expect(card.classes()).toContain("card-target");
    await card.get(".challenge-item__status").trigger("click");
    expect(wrapper.emitted("edit")?.[0]?.[0]).toMatchObject({ id: 7 });
    await card.get('button[aria-label="Sport bearbeiten"]').trigger("click");
    expect(wrapper.emitted("edit")).toHaveLength(2);
    await card.get('[role="switch"]').trigger("click");
    expect(wrapper.emitted("edit")).toHaveLength(2);
  });

  it("asks a closed challenge on a Daily made for it whether to keep it", async () => {
    vi.mocked(answerAdoption).mockResolvedValue(challenge());
    const waiting = challenge({
      id: 3,
      month: "2026-10",
      status: "finished",
      day: null,
      done: 27,
      missed: 3,
      remaining: 0,
      total: 30,
      percent: 90,
      createdHabit: true,
      needsAnswer: true,
    });
    const wrapper = render({ current: challenge(), past: [waiting] });
    const cards = wrapper.findAll(".challenge-item");
    // The question comes first, on the closed challenge's own card.
    expect(cards[0]!.attributes("data-challenge-month")).toBe("2026-10");
    expect(cards[0]!.get(".challenge-item__status").text()).toBe(
      "90 % geschafft (27 von 30)",
    );
    expect(cards[0]!.get("h4").text()).toBe(
      "„Sport“ in den Alltag übernehmen?",
    );
    expect(cards[0]!.text()).toContain(
      "Dann bleibt es ein Daily mit seiner Serie und seinem Verlauf. Sonst pausiert es und verschwindet aus den Dailies.",
    );
    expect(cards[1]!.find("h4").exists()).toBe(false);
    await cards[0]!.get('[data-adoption="kept"]').trigger("click");
    await flushPromises();
    expect(answerAdoption).toHaveBeenCalledWith(3, "kept");
    expect(wrapper.emitted("changed")).toEqual([
      ["„Sport“ bleibt ein Daily und steht jetzt bei den anderen."],
    ]);
    expect(wrapper.emitted("edit")).toBeUndefined();
    // Answered: no second answer while the card waits for the view to drop it.
    expect(
      cards[0]!.get<HTMLButtonElement>('[data-adoption="kept"]').element.disabled,
    ).toBe(true);
    expect(
      cards[0]!.get<HTMLButtonElement>('[data-adoption="retired"]').element
        .disabled,
    ).toBe(true);
    await cards[0]!.get('[data-adoption="retired"]').trigger("click");
    await flushPromises();
    expect(answerAdoption).toHaveBeenCalledTimes(1);
  });

  it("offers next month from the 16th", () => {
    const wrapper = render({ today: "2026-11-16", current: challenge() });
    expect(wrapper.get(".challenge-section__prepare").text()).toBe(
      "Challenge für Dezember festlegen",
    );
  });

  it("without a challenge offers next month first from the 16th", async () => {
    const before = render({ today: "2026-11-15" });
    expect(before.get(".challenge-section__empty .btn--primary").text()).toBe(
      "Challenge starten",
    );
    expect(before.find("[data-this-month]").exists()).toBe(false);
    before.unmount();

    const wrapper = render({ today: "2026-11-25" });
    const empty = wrapper.get(".challenge-section__empty");
    expect(empty.get("p").text()).toContain(
      "Der November hat nur noch 6 Tage – wähle eins für Dezember.",
    );
    expect(empty.get(".btn--primary").text()).toBe(
      "Challenge für Dezember festlegen",
    );
    expect(empty.get("[data-this-month]").text()).toBe("Doch noch für November");
    await empty.get(".btn--primary").trigger("click");
    // The dialog opens on next month.
    expect(document.body.textContent).toContain(
      "Gezählt wird der ganze Dezember.",
    );
  });

  it("keeps this month first when next month is already set", () => {
    const wrapper = render({
      today: "2026-11-25",
      next: challenge({ id: 5, month: "2026-12", status: "upcoming" }),
    });
    expect(
      wrapper.get(".challenge-section__empty .btn--primary").text(),
    ).toBe("Challenge starten");
  });

  it("starts a challenge on an existing Daily with the reminder at 19:00", async () => {
    vi.mocked(createMonthChallenge).mockResolvedValue(challenge());
    const wrapper = render();
    await wrapper.get(".challenge-section__empty button").trigger("click");
    expect(wrapper.text()).toContain("Gezählt wird ab heute, 12. Nov.: 19 Tage.");
    // Only active Dailies can carry it.
    const options = wrapper
      .findAll('select[name="challengeHabit"] option')
      .map((option) => option.text());
    expect(options).toEqual(["Sport", "Lesen"]);
    await wrapper.get('select[name="challengeHabit"]').setValue("8");
    await wrapper.get(".challenge-dialog__form").trigger("submit");
    await flushPromises();
    expect(createMonthChallenge).toHaveBeenCalledWith({
      habitId: 8,
      month: "2026-11",
      reminderTime: "19:00",
    });
    expect(wrapper.emitted("changed")).toEqual([
      ["Monats-Challenge mit „Lesen“ gestartet."],
    ]);
  });

  it("switches the reminder off and changes its time", async () => {
    vi.mocked(updateMonthChallenge).mockResolvedValue(challenge());
    const wrapper = render({ current: challenge() });
    await wrapper.get('[role="switch"]').trigger("click");
    await flushPromises();
    expect(updateMonthChallenge).toHaveBeenCalledWith(1, null);
    const time = wrapper.get('input[name="challengeReminder-1"]');
    expect((time.element as HTMLInputElement).value).toBe("19:00");
    await time.setValue("0730");
    await time.trigger("change");
    await flushPromises();
    expect(updateMonthChallenge).toHaveBeenLastCalledWith(1, "07:30");
  });

  it("saves the reminder once its time is settled, never a half-typed one", async () => {
    let finish: () => void = () => undefined;
    vi.mocked(updateMonthChallenge)
      .mockImplementationOnce(
        () => new Promise((resolve) => (finish = () => resolve(challenge()))),
      )
      .mockResolvedValue(challenge());
    const wrapper = render({ current: challenge() });
    const time = wrapper.get<HTMLInputElement>('input[name="challengeReminder-1"]');
    const type = async (text: string) => {
      time.element.value = text;
      await time.trigger("input");
    };
    await type("2");
    await type("2:00");
    await flushPromises();
    expect(updateMonthChallenge).not.toHaveBeenCalled();
    await type("21:00");
    await time.trigger("change");
    await flushPromises();
    expect(updateMonthChallenge).toHaveBeenCalledTimes(1);
    expect(updateMonthChallenge).toHaveBeenLastCalledWith(1, "21:00");
    // Typing goes on while it saves; the newer time follows the older one.
    expect(time.element.disabled).toBe(false);
    await type("21:30");
    await time.trigger("change");
    await flushPromises();
    expect(updateMonthChallenge).toHaveBeenCalledTimes(1);
    expect(time.element.value).toBe("21:30");
    finish();
    await flushPromises();
    expect(updateMonthChallenge).toHaveBeenCalledTimes(2);
    expect(updateMonthChallenge).toHaveBeenLastCalledWith(1, "21:30");
  });

  it("creates a new Daily for next month together with its challenge in one request", async () => {
    vi.mocked(createMonthChallenge).mockResolvedValue(
      challenge({ id: 5, month: "2026-12", status: "upcoming" }),
    );
    const wrapper = render({ today: "2026-11-25" });
    await wrapper.get(".challenge-section__empty .btn--primary").trigger("click");
    const segments = wrapper.findAll(".challenge-dialog .segmented label");
    await segments
      .find((label) => label.text() === "Neues Daily")!
      .get("input")
      .setValue(true);
    const start = wrapper.get<HTMLInputElement>('input[name="startDate"]');
    expect(start.element.value).toBe("01.12.2026");
    expect(wrapper.text()).toContain("Ab 1. Dezember, wenn die Challenge beginnt.");
    await wrapper.get('input[name="title"]').setValue("Dehnen");
    await wrapper.get(".create-habit form").trigger("submit");
    await flushPromises();
    expect(createMonthChallenge).toHaveBeenCalledTimes(1);
    expect(createMonthChallenge).toHaveBeenCalledWith({
      newHabit: {
        title: "Dehnen",
        schedule: {
          type: "interval",
          intervalDays: 1,
          missedOccurrencePolicy: "carry_over",
        },
      },
      month: "2026-12",
      reminderTime: "19:00",
    });
    expect(wrapper.emitted("changed")).toEqual([
      ["Monats-Challenge mit „Dehnen“ gestartet."],
    ]);
  });

  it("ends and deletes only after asking", async () => {
    vi.mocked(endMonthChallenge).mockResolvedValue(challenge());
    vi.mocked(deleteMonthChallenge).mockResolvedValue(undefined);
    const view = aViewSession();
    const wrapper = render({ current: challenge() }, view);
    await wrapper.get('button[aria-label="Aktionen für Sport"]').trigger("click");
    await wrapper.get('[role="menuitem"]').trigger("click");
    expect(endMonthChallenge).not.toHaveBeenCalled();
    expect(wrapper.text()).toContain("„Sport“ endet heute");
    // Its dialog holds the view; the write reloads it once and lets it go.
    expect(view.session.held.value).toBe(true);
    await wrapper.get("[data-primary]").trigger("click");
    await flushPromises();
    expect(endMonthChallenge).toHaveBeenCalledWith(1);
    expect(view.reload).toHaveBeenCalledTimes(1);
    expect(view.session.held.value).toBe(false);

    await wrapper.get('button[aria-label="Aktionen für Sport"]').trigger("click");
    await wrapper
      .get('[role="menuitem"][aria-label="Challenge Sport löschen"]')
      .trigger("click");
    expect(deleteMonthChallenge).not.toHaveBeenCalled();
    await wrapper.get('[data-test="confirm-delete"]').trigger("click");
    await flushPromises();
    expect(deleteMonthChallenge).toHaveBeenCalledWith(1);
  });
});
