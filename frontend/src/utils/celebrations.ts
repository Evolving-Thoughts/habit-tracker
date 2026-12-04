import type { Moment } from "../composables/celebrations";
import type { CampaignReview, WorkGoal } from "../types/celebrations";
import type { Weekday } from "../types/habit";
import { formatDateForGermanDisplay } from "./date";
import { WEEKDAY_OPTIONS } from "./habit";
import { formatDuration } from "./today-agenda";

/** What a moment says: a short title and one or two sentences. */
export function momentText(moment: Moment): { title: string; lines: string[] } {
  switch (moment.kind) {
    case "day":
      return {
        title: "Tag geschafft",
        lines: [
          "Alles erledigt, was heute dran war. Der Rest des Tages gehört dir.",
        ],
      };
    case "day-and-goal":
      return {
        title: "Tag geschafft",
        lines: [
          `Alles erledigt und ${formatDuration(moment.minutes)} gearbeitet, wie vorgenommen.`,
        ],
      };
    case "work-goal":
      return {
        title: "Arbeitsziel erreicht",
        lines: [
          `${formatDuration(moment.minutes)} geschafft, wie vorgenommen.`,
          ...(moment.openToday > 0
            ? ["Der Rest war wohl zu viel für einen Tag."]
            : []),
        ],
      };
    case "campaign":
      return { title: "Kampagne abgeschlossen", lines: [] };
  }
}

/** The figures of the look back, each a label and its value. */
export function reviewFigures(
  review: CampaignReview,
): { label: string; value: string }[] {
  const { startDate, endDate } = review;
  return [
    { label: "Gemessen", value: formatDuration(review.totalMinutes) },
    {
      label: "Zeitraum",
      value:
        startDate === endDate
          ? formatDateForGermanDisplay(endDate)
          : `${formatDateForGermanDisplay(startDate)} – ${formatDateForGermanDisplay(endDate)}`,
    },
    {
      label: "Erledigt",
      value: `${review.questsDone} ${review.questsDone === 1 ? "Quest" : "Quests"}`,
    },
  ];
}

/** A day can ask for up to 24 hours, in half hours. */
export const MAX_GOAL_HOURS = 24;
const GOAL_MESSAGE = `Ein Arbeitsziel ist eine Zahl von 0,5 bis ${MAX_GOAL_HOURS} Stunden in halben Stunden.`;

/** Minutes from the hours field of a weekday ("4", "4,5"); throws a message for anything else. */
export function goalHoursToMinutes(value: string): number {
  const hours = Number(value.trim().replace(",", "."));
  if (
    !value.trim() ||
    !Number.isFinite(hours) ||
    hours < 0.5 ||
    hours > MAX_GOAL_HOURS ||
    !Number.isInteger(hours * 2)
  )
    throw new Error(GOAL_MESSAGE);
  return Math.round(hours * 60);
}

/** What the hours field shows: "4", "4,5"; a stored value off the half hour keeps its decimals. */
export function goalMinutesToHours(minutes: number): string {
  return String(Math.round((minutes / 60) * 100) / 100).replace(".", ",");
}

/** A new weekday starts with the goal of the day before it, else 4 hours. */
export const DEFAULT_GOAL_MINUTES = 240;

export function goalForNewDay(
  goals: readonly WorkGoal[],
  day: Weekday,
): number {
  const index = (weekday: Weekday) =>
    WEEKDAY_OPTIONS.findIndex((option) => option.value === weekday);
  const earlier = [...goals]
    .reverse()
    .find((goal) => index(goal.weekday) < index(day));
  return (earlier ?? goals[0])?.minutes ?? DEFAULT_GOAL_MINUTES;
}

/** Monday first, one per weekday: `day` set to `minutes`, or freed with null. */
export function goalsWith(
  goals: readonly WorkGoal[],
  day: Weekday,
  minutes: number | null,
): WorkGoal[] {
  return WEEKDAY_OPTIONS.flatMap(({ value }) => {
    const shown =
      value === day
        ? minutes
        : (goals.find((goal) => goal.weekday === value)?.minutes ?? null);
    return shown === null ? [] : [{ weekday: value, minutes: shown }];
  });
}

/** "Mo–Fr 4 Std., Sa 1 Std."-like summary for the line under the switches. */
export function weekGoalSum(goals: readonly WorkGoal[]): number {
  return goals.reduce((sum, goal) => sum + goal.minutes, 0);
}
