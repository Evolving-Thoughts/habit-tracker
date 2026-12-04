import type { Moment } from "../composables/celebrations";
import type { CampaignReview, WorkGoal } from "../types/celebrations";
import type { Weekday } from "../types/habit";
import { formatDateForGermanDisplay } from "./date";
import { WEEKDAY_OPTIONS } from "./habit";
import { formatDuration } from "./today-agenda";
import { durationParts, type FigurePart } from "./week-review";

/**
 * What a moment says: a short title, one or two sentences and, for a work
 * goal, its time as the big figure ("4 Std.").
 */
export function momentText(moment: Moment): {
  title: string;
  lines: string[];
  figure: FigurePart[] | null;
} {
  switch (moment.kind) {
    case "day":
      return {
        title: "Tag geschafft",
        lines: [
          "Alles erledigt, was heute dran war. Der Rest des Tages gehört dir.",
        ],
        figure: null,
      };
    case "day-and-goal":
      return {
        title: "Tag geschafft",
        lines: ["Alles erledigt und das Arbeitsziel dazu, wie vorgenommen."],
        figure: durationParts(moment.minutes),
      };
    case "work-goal":
      return {
        title: "Arbeitsziel erreicht",
        lines: [
          "Geschafft, wie vorgenommen.",
          ...(moment.openToday > 0
            ? ["Der Rest war wohl zu viel für einen Tag."]
            : []),
        ],
        figure: durationParts(moment.minutes),
      };
    case "campaign":
      return { title: "Kampagne abgeschlossen", lines: [], figure: null };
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

/** A day can ask for up to 24 hours, to the minute. */
export const MAX_GOAL_HOURS = 24;
const GOAL_MESSAGE = `Ein Arbeitsziel ist eine Zeit von 1 Minute bis ${MAX_GOAL_HOURS} Stunden: ganze Stunden und 0 bis 59 Minuten.`;

/** A weekday's goal as its two fields, as the Wochenziel has them. */
export type GoalParts = { hours: string; minutes: string };

export function goalParts(minutes: number): GoalParts {
  return {
    hours: String(Math.floor(minutes / 60)),
    minutes: String(minutes % 60),
  };
}

/** Minutes from the two fields; an empty field counts as 0. Throws a message for anything else. */
export function goalPartsToMinutes(parts: GoalParts): number {
  const read = (value: string): number | null => {
    const text = value.trim();
    if (!text) return 0;
    const number = Number(text);
    return Number.isInteger(number) && number >= 0 ? number : null;
  };
  const hours = read(parts.hours);
  const minutes = read(parts.minutes);
  if (hours === null || minutes === null || minutes > 59)
    throw new Error(GOAL_MESSAGE);
  const total = hours * 60 + minutes;
  if (total < 1 || total > MAX_GOAL_HOURS * 60) throw new Error(GOAL_MESSAGE);
  return total;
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
