import type { CategoryLabel } from "../composables/useCategoryLabels";
import type { DayPlannerItem } from "../types/day-planner";
import type { HabitResponse } from "../types/habit";
import type { HistoryItem, HistoryPlannedItem } from "../types/history";
import type { TodoResponse } from "../types/todo";
import type { Postponed } from "../types/postpone";
import type { HierarchyTodo } from "../types/todo-hierarchy";
import { campaignMark, categoryMark } from "./category-mark";
import { dayMonth, formatDateForGermanDisplay } from "./date";
import { plannerEntry, type DayEntry } from "./day-entry";
import { formatHabitSchedule } from "./habit";
import { shortDate } from "./history";
import type { StreakProgress } from "../types/streak";
import { levelDrop, levelDropLabel, levelDropText } from "./level";
import { progressParts, type ProgressMark } from "./streak";
import {
  appointmentWindow,
  formatDuration,
  formatWindow,
} from "./today-agenda";
import { postponedChip } from "./postpone-question";
import { cueOfHabit, cueWords } from "./routine-cue";
import { shownWhy } from "./why";
import type { Cue } from "../types/cue";

/**
 * What a card says about itself (DESIGN.md › Karten): the parts of its meta
 * line in order, the campaign chip, the campaign's mark and the Warum below.
 * One function per card: Heute's row and the Plan's card show a day entry
 * (`plannerFacts`, `planFacts`), the others their own shape (`historyFacts`,
 * `questFacts`, `dailyFacts`; the focus card and the Fokus-Modus say more
 * or less of Heute's item,
 * `recordFacts` what the Kalender keeps of a done one).
 * `CardMeta` draws the line; the card keeps its own layout.
 */

/** A campaign as the chip names it. */
export type CampaignRef = {
  id: number;
  title: string;
  color: string | null;
  icon: string | null;
};

/** One part of a meta line. */
export type CardFact =
  /** A Daily says so first: its icon and "Daily". */
  | { kind: "daily" }
  /**
   * When a Daily happens as a situation, right after "Daily" where a timed
   * one shows its time: "nach Zähneputzen" or its own words, in ink 600.
   */
  | { kind: "cue"; text: string }
  /** The Monats-Challenge: in words on today's run (`line`), else its mark. */
  | { kind: "challenge"; line: string | null }
  /** A category: its mark beside its name, never the colour alone. */
  | { kind: "category"; name: string; mark: string }
  /** An often postponed quest, calm, with its icon: "zum 3. Mal verschoben". */
  | { kind: "postponed"; text: string }
  /**
   * A Daily's progress: the series with its difficulty's icon ("12 in
   * Folge", "23 in Folge · Hardcore") or the level ("Level 72"); never
   * broken.
   */
  | { kind: "progress"; mark: ProgressMark; text: string }
  /** Abenteuer's jokers beside the series: "1 Joker". */
  | { kind: "joker"; text: string }
  /**
   * The Level's fall in the current row of misses, after a down arrow:
   * "14 seit Mittwoch"; `label` says it aloud ("14 Punkte weniger seit
   * Mittwoch"). Never broken.
   */
  | { kind: "drop"; text: string; label: string }
  /** A text; `ink` stands out of the muted line, `whole` never breaks. */
  | { kind: "text"; text: string; ink?: boolean; whole?: boolean }
  | { kind: "campaign"; campaign: CampaignRef };

export type CardFacts = {
  /** The meta line in the order the card says it; empty: no line. */
  line: CardFact[];
  /** The chip, also where the card puts it outside the line (the Plan). */
  campaign: CampaignRef | null;
  /** The campaign's colour: a row's stripe, the focus card's frame. */
  mark: string | null;
  /** The Warum below the line; null where the card shows none. */
  why: string | null;
};

const text = (value: string, style: { ink?: boolean; whole?: boolean } = {}) =>
  ({ kind: "text", text: value, ...style }) as const;

/** A campaign's own quest wears its stripe but does not repeat its name. */
function chipOf(
  campaign: CampaignRef | null,
  ownId: number | null,
): CampaignRef | null {
  return campaign && campaign.id !== ownId ? campaign : null;
}

/**
 * Soll and the minutes worked on Heute: "30 Min.", "20/30 Min." once
 * worked; without a Soll "20 Min. gearbeitet", without either nothing.
 */
function minutesOf(planned: number | null, worked: number): string | null {
  if (planned != null)
    return worked > 0 ? `${worked}/${planned} Min.` : `${planned} Min.`;
  return worked > 0 ? `${worked} Min. gearbeitet` : null;
}

/**
 * From the 3rd time a quest was put off: the chip, then since when
 * ("seit Mo., 23. Nov."); nothing before.
 */
function postponedFacts(postponed: Postponed | null | undefined): CardFact[] {
  const chip = postponedChip(postponed);
  return chip ? [{ kind: "postponed", text: chip.text }, text(chip.since)] : [];
}

/**
 * Only what the Daily's mode uses (docs/dranbleiben.md › 1): its series by
 * difficulty with Abenteuer's jokers, its level, or nothing. The history of
 * its difficulties is the Dailies page's alone.
 */
function progressFacts(
  streak: StreakProgress | null | undefined,
  options: { record?: boolean } = {},
): CardFact[] {
  const parts = progressParts(streak, options);
  if (!parts) return [];
  const facts: CardFact[] = [
    { kind: "progress", mark: parts.mark, text: parts.text },
  ];
  if (parts.jokers) facts.push({ kind: "joker", text: parts.jokers });
  return facts;
}

/** A Daily's "Wann?" as a situation (routine-cue.ts); nothing without one. */
function cueFact(cue: Cue | null | undefined): CardFact | null {
  return cue ? { kind: "cue", text: cueWords(cue) } : null;
}

/** Leaves out what is not there, so a card never says an empty part. */
function line(...facts: (CardFact | CardFact[] | null | false)[]): CardFact[] {
  return facts.flat().filter((fact): fact is CardFact => !!fact);
}

/**
 * A row of Heute (and of its other days): "Daily", its cue ("nach
 * Zähneputzen"), the challenge (in words
 * on today's run, `challengeLine`), the category, "Übersprungen", the
 * series, the minutes, "Termin" unless the time column already says it
 * (`timeShown`), the chip. Done and skipped rows need their Warum no more.
 */
export function plannerFacts(
  item: DayEntry,
  {
    timeShown = false,
    challengeLine = null,
  }: { timeShown?: boolean; challengeLine?: string | null } = {},
): CardFacts {
  const daily = item.kind === "run" || item.kind === "forecast" ? item : null;
  const campaign = chipOf(
    item.campaign,
    item.kind === "quest" ? item.todoId : null,
  );
  const minutes = minutesOf(item.plannedDurationMinutes, item.workedMinutes);
  const resolved = item.status === "completed" || item.status === "skipped";
  return {
    line: line(
      !!daily && { kind: "daily" },
      cueFact(daily?.cue),
      (!!challengeLine || !!daily?.monthChallenge) && {
        kind: "challenge",
        line: challengeLine,
      },
      !!item.categoryName && {
        kind: "category",
        name: item.categoryName,
        mark: categoryMark(item.categoryName, item.categoryColor),
      },
      item.status === "skipped" && text("Übersprungen"),
      item.kind === "quest" && !resolved && postponedFacts(item.postponed),
      !!daily && progressFacts(daily.streak),
      !!minutes && text(minutes),
      item.kind === "quest" && !!item.timeOfDay && !timeShown && text("Termin"),
      !!campaign && { kind: "campaign", campaign },
    ),
    campaign,
    mark: campaignMark(item.campaign),
    why: resolved ? null : item.why,
  };
}

/**
 * The focus card says what its row says ("Termin" too: its time range is no
 * column), then the goal a daily counts towards, after the chip; when that
 * goal is the chip's campaign only the count: "9 von 24 bis 20.01.2027",
 * never the name twice.
 */
export function focusCardFacts(
  item: DayPlannerItem,
  challengeLine: string | null,
): CardFacts {
  const facts = plannerFacts(plannerEntry(item), { challengeLine });
  const goal = item.goal;
  if (!goal || goal.target === null) return facts;
  const until = goal.periodEnd
    ? ` bis ${formatDateForGermanDisplay(goal.periodEnd)}`
    : "";
  const count = `${goal.completed} von ${goal.target}${until}`;
  const said =
    facts.campaign?.title === goal.title ? count : `${goal.title}: ${count}`;
  return { ...facts, line: [...facts.line, text(said)] };
}

/**
 * The Fokus-Modus under its stopwatch: a Daily's cue first (it has no
 * "Daily" to follow), the challenge's mark, the series, "Soll 30 Min.",
 * "heute schon 20 Min." and an appointment's "Termin 10:00–10:45". It has no stripe, so its chip names even a campaign's own
 * quest; it stands above the title, not in the line.
 */
export function stageFacts(item: DayPlannerItem): CardFacts {
  const daily = item.type === "habit" ? item : null;
  const window = appointmentWindow(item);
  return {
    line: line(
      cueFact(daily?.cue),
      !!daily?.monthChallenge && { kind: "challenge", line: null },
      !!daily && progressFacts(daily.streak),
      item.plannedDurationMinutes != null &&
        text(`Soll ${formatDuration(item.plannedDurationMinutes)}`),
      item.workedMinutes > 0 &&
        text(`heute schon ${formatDuration(item.workedMinutes)}`),
      !!window && text(`Termin ${formatWindow(window)}`),
    ),
    campaign: item.campaign,
    mark: null,
    why: item.why,
  };
}

/**
 * A card of the Plan, compact: "Daily", its cue, the challenge's mark, the series,
 * the time, the Soll, "Übersprungen", "seit 15. Nov." for what was left
 * behind, "Google Kalender" for an event. The chip stands on a line of its
 * own there, so it is not part of the line; the Plan shows no Warum.
 */
export function planFacts(entry: DayEntry): CardFacts {
  const daily =
    entry.kind === "run" || entry.kind === "forecast" ? entry : null;
  return {
    line: line(
      !!daily && { kind: "daily" },
      cueFact(daily?.cue),
      !!daily?.monthChallenge && { kind: "challenge", line: null },
      !!daily && progressFacts(daily.streak),
      !!entry.timeOfDay && text(entry.timeOfDay.slice(0, 5)),
      entry.plannedDurationMinutes != null &&
        text(`${entry.plannedDurationMinutes} Min.`),
      daily?.status === "skipped" && text("Übersprungen"),
      // The chip says since when; left behind alone says it otherwise.
      entry.kind === "quest" &&
        entry.status === "pending" &&
        postponedFacts(entry.postponed),
      entry.kind === "quest" &&
        entry.isOverdue &&
        !!entry.date &&
        !postponedChip(entry.postponed) &&
        text(`seit ${shortDate(entry.date)}`),
      entry.kind === "event" && text("Google Kalender"),
    ),
    campaign: chipOf(
      entry.campaign,
      entry.kind === "quest" ? entry.todoId : null,
    ),
    mark: campaignMark(entry.campaign),
    why: null,
  };
}

/**
 * A planned row of the Kalender says it in whole words: "Daily", the
 * cue, the category, "voraussichtlich" for a forecast, "noch offen seit 15. Nov.",
 * "Termin um 10:00 Uhr", "30 Min. geplant", the chip.
 */
export function historyFacts(item: HistoryPlannedItem): CardFacts {
  const campaign = chipOf(item.campaign, item.type === "todo" ? item.id : null);
  return {
    line: line(
      item.type === "habit" && { kind: "daily" },
      cueFact(item.cue),
      !!item.categoryName && {
        kind: "category",
        name: item.categoryName,
        mark: categoryMark(item.categoryName, item.categoryColor),
      },
      item.id === null && text("voraussichtlich"),
      item.isOverdue &&
        text(`noch offen seit ${shortDate(item.scheduledDate)}`),
      item.type === "todo" && postponedFacts(item.postponed),
      item.type === "todo" &&
        !!item.timeOfDay &&
        text(`Termin um ${item.timeOfDay} Uhr`),
      item.plannedDurationMinutes !== null &&
        text(`${item.plannedDurationMinutes} Min. geplant`),
      !!campaign && { kind: "campaign", campaign },
    ),
    campaign,
    mark: campaignMark(item.campaign),
    why: item.why,
  };
}

/**
 * A done or skipped row of the Kalender, a record: a run's cue first (no
 * "Daily" to follow: its state dot leads), the category, "Aus dem
 * Questlog" for a quest without a day, "Erledigt um 18:30" (`time`) or
 * "Übersprungen", "30 Min. geplant", "Geplant für 15. Nov." when it landed
 * on another day, "Gelöscht", the chip.
 */
export function recordFacts(item: HistoryItem, time: string | null): CardFacts {
  const campaign = chipOf(item.campaign, item.type === "todo" ? item.id : null);
  return {
    line: line(
      cueFact(item.cue),
      !!item.categoryName && {
        kind: "category",
        name: item.categoryName,
        mark: categoryMark(item.categoryName, item.categoryColor),
      },
      item.type === "todo" && !item.scheduledDate && text("Aus dem Questlog"),
      !!time && text(`Erledigt um ${time}`),
      item.status !== "completed" && text("Übersprungen"),
      item.plannedDurationMinutes !== null &&
        text(`${item.plannedDurationMinutes} Min. geplant`),
      !!item.scheduledDate &&
        item.scheduledDate !== item.date &&
        text(`Geplant für ${shortDate(item.scheduledDate)}`),
      item.deleted && text("Gelöscht"),
      !!campaign && { kind: "campaign", campaign },
    ),
    campaign,
    mark: campaignMark(item.campaign),
    why: item.why,
  };
}

/**
 * A quest of the Questlog: the category, the Soll, the chip, and its Warum,
 * its own or the one it inherits. In a campaign's tree (`tree`) every quest
 * belongs to the campaign, so no chip; it names its day (with an
 * appointment's time), its period and the daily goal it counts, and only
 * its own Warum: the inherited one stands right above it.
 */
export function questFacts(
  todo: TodoResponse & Pick<HierarchyTodo, "habitGoal">,
  category: CategoryLabel | null,
  { tree = false }: { tree?: boolean } = {},
): CardFacts {
  const minutes =
    todo.plannedDurationMinutes != null &&
    text(`${todo.plannedDurationMinutes} Min.`);
  const shownCategory = !!category && {
    kind: "category" as const,
    ...category,
  };
  if (!tree) {
    const campaign = chipOf(todo.campaign, todo.id);
    return {
      line: line(
        shownCategory,
        minutes,
        !!campaign && { kind: "campaign", campaign },
      ),
      campaign,
      mark: campaignMark(todo.campaign),
      why: shownWhy(todo),
    };
  }
  const goal = todo.habitGoal;
  return {
    line: line(
      shownCategory,
      minutes,
      !!todo.scheduledDate &&
        text(
          todo.timeOfDay
            ? `${dayMonth(todo.scheduledDate)}, ${todo.timeOfDay} Uhr`
            : dayMonth(todo.scheduledDate),
        ),
      !!todo.periodStart &&
        !!todo.periodEnd &&
        text(`${dayMonth(todo.periodStart)}–${dayMonth(todo.periodEnd)}`),
      !!goal &&
        text(
          `${goal.habitTitle} ${goal.completed}/${goal.target}${goal.reached ? ", erreicht" : ""}`,
        ),
    ),
    campaign: null,
    mark: null,
    why: todo.why,
  };
}

/**
 * A Daily's schedule in short words ("Mo, Mi, Fr", "3× pro Woche"); one
 * that only starts later says from when ("Ab 07.12.: Täglich").
 */
function scheduleOf(habit: HabitResponse): string {
  if (habit.currentSchedule)
    return formatHabitSchedule(habit.currentSchedule.schedule, { short: true });
  return upcomingSchedule(habit) ?? "Noch kein Zeitplan";
}

/** "Ab 07.12.: Mo, Mi": a schedule that takes over later. */
export function upcomingSchedule(habit: HabitResponse): string | null {
  const next = habit.upcomingSchedule;
  return next
    ? `Ab ${dayMonth(next.effectiveFrom)}: ${formatHabitSchedule(next.schedule, { short: true })}`
    : null;
}

/**
 * A Daily on the Dailies page: its cue first (the page needs no "Daily" to
 * follow), the challenge's mark, where its week stands (`status`, in ink),
 * the series with its record (kept whole), the category, the schedule, the
 * time, the Soll and the chip; its Warum, its
 * own or the inherited one.
 */
export function dailyFacts(
  habit: HabitResponse,
  {
    category,
    status,
    today = null,
  }: {
    category: CategoryLabel | null;
    status: string | null;
    /** For the Level's fall: "14 seit Mittwoch" after a down arrow. */
    today?: string | null;
  },
): CardFacts {
  const drop = today ? levelDrop(habit.streak) : null;
  return {
    line: line(
      cueFact(cueOfHabit(habit)),
      !!habit.monthChallenge && { kind: "challenge", line: null },
      !!status && text(status, { ink: true }),
      progressFacts(habit.streak, { record: true }),
      !!drop && {
        kind: "drop",
        text: levelDropText(drop, today!),
        label: levelDropLabel(drop, today!),
      },
      !!category && { kind: "category", ...category },
      text(scheduleOf(habit)),
      !!habit.timeOfDay && text(`${habit.timeOfDay.slice(0, 5)} Uhr`),
      !!habit.plannedDurationMinutes &&
        text(`${habit.plannedDurationMinutes} Min.`),
      !!habit.campaign && { kind: "campaign", campaign: habit.campaign },
    ),
    campaign: habit.campaign,
    mark: null,
    why: shownWhy(habit),
  };
}
