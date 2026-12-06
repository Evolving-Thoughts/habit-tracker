/*
 * Kampagnen mit Zieldatum (docs/campaign-target-date.md): how much time is
 * left and what pace is enough, in plain words. Never a warning: one count
 * of days, as the Calm-Challenge Rule asks of challenges.
 */
import type { CampaignTargetKind } from "../types/todo";
import type { TodoProgress } from "../types/todo-hierarchy";
import { daysBetween } from "./date";
import { dayAndMonth } from "./field-format";
import { formatDuration } from "./today-agenda";

/** What a campaign brings for its target line. */
export type CampaignTargetSource = {
  targetDate: string | null;
  targetKind: CampaignTargetKind | null;
  createdOn: string;
  completed: boolean;
  weeklyTargetMinutes: number | null;
  progress: Pick<TodoProgress, "percentage" | "todoCount" | "doneCount">;
};

export type CampaignTargetWhen = "ahead" | "tomorrow" | "today" | "past";

export type CampaignTargetFacts = {
  when: CampaignTargetWhen;
  /** Days from today to the date; negative once it went by. */
  daysLeft: number;
  /** "Noch 212 Tage bis 3. Juli", "Frist morgen", "Zieldatum war am 3. Juli". */
  line: string;
  /** "38 % erledigt, 30 % der Zeit vorbei"; null once past, done or without quests. */
  stand: string | null;
  /** "Bis zum Ziel etwa 90 Std. bei 3 Std. pro Woche"; null when nothing to pace. */
  tempo: string | null;
};

const percent = (value: number): string =>
  `${Math.round(Math.min(100, Math.max(0, value)))} %`;

function dateLine(
  when: CampaignTargetWhen,
  daysLeft: number,
  kind: CampaignTargetKind,
  date: string,
): string {
  if (when === "past") return `Zieldatum war am ${dayAndMonth(date)}`;
  if (when === "today")
    return kind === "event" ? "Heute ist der Tag" : "Frist heute";
  if (when === "tomorrow")
    return kind === "event" ? "Morgen ist es so weit" : "Frist morgen";
  return `Noch ${daysLeft} Tage bis ${dayAndMonth(date)}`;
}

/** The share of quests done against the share of time gone since it began. */
function standLine(source: CampaignTargetSource, today: string): string {
  const total = daysBetween(source.createdOn, source.targetDate!);
  const gone =
    total <= 0 ? 100 : (daysBetween(source.createdOn, today) / total) * 100;
  return `${percent(source.progress.percentage)} erledigt, ${percent(gone)} der Zeit vorbei`;
}

/** About this much time: whole hours from one hour up, else 5 minutes. */
function aboutDuration(minutes: number): string {
  return minutes >= 60
    ? formatDuration(Math.round(minutes / 60) * 60)
    : formatDuration(Math.max(5, Math.round(minutes / 5) * 5));
}

/** "etwa eine pro Woche", "etwa 3 pro Woche", "etwa eine alle 2 Wochen". */
function questPace(open: number, daysLeft: number): string {
  const perWeek = (open / daysLeft) * 7;
  if (perWeek > 7) return `etwa ${Math.round(perWeek / 7)} pro Tag`;
  if (perWeek >= 1.5) return `etwa ${Math.round(perWeek)} pro Woche`;
  const weeksEach = Math.round(1 / perWeek);
  return weeksEach <= 1
    ? "etwa eine pro Woche"
    : `etwa eine alle ${weeksEach} Wochen`;
}

function tempoLine(
  source: CampaignTargetSource,
  daysLeft: number,
): string | null {
  if (source.weeklyTargetMinutes !== null) {
    const minutes = (daysLeft / 7) * source.weeklyTargetMinutes;
    return `Bis zum Ziel etwa ${aboutDuration(minutes)} bei ${formatDuration(source.weeklyTargetMinutes)} pro Woche`;
  }
  const open = source.progress.todoCount - source.progress.doneCount;
  if (open <= 0) return null;
  if (open === 1) return "Noch eine Quest";
  return `Noch ${open} Quests, ${questPace(open, daysLeft)}`;
}

/**
 * The target line of a campaign with its Stand and Tempo, or null without a
 * target date. Stand and Tempo only speak while the date is ahead and the
 * campaign open; Stand needs quests below it, Tempo at least a day.
 */
export function campaignTargetFacts(
  source: CampaignTargetSource,
  today: string,
): CampaignTargetFacts | null {
  if (source.targetDate === null || source.targetKind === null) return null;
  const daysLeft = daysBetween(today, source.targetDate);
  const when: CampaignTargetWhen =
    daysLeft < 0
      ? "past"
      : daysLeft === 0
        ? "today"
        : daysLeft === 1
          ? "tomorrow"
          : "ahead";
  const open = when !== "past" && !source.completed;
  return {
    when,
    daysLeft,
    line: dateLine(when, daysLeft, source.targetKind, source.targetDate),
    stand:
      open && source.progress.todoCount > 0 ? standLine(source, today) : null,
    tempo: open && daysLeft >= 1 ? tempoLine(source, daysLeft) : null,
  };
}

/** "Ereignis: Triathlon" / "Frist: Bericht", as the Kalender names a date. */
export function campaignDateLabel(target: {
  title: string;
  kind: CampaignTargetKind;
}): string {
  return `${target.kind === "event" ? "Ereignis" : "Frist"}: ${target.title}`;
}

/** "Heute: Triathlon" / "Frist heute: Bericht", Heute's quiet line. */
export function campaignTodayLabel(target: {
  title: string;
  kind: CampaignTargetKind;
}): string {
  return `${target.kind === "event" ? "Heute" : "Frist heute"}: ${target.title}`;
}
