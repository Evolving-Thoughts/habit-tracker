// ".js": the backend's contract check resolves these files as Node modules.
import type { CampaignColor, CampaignIcon } from "./campaign.js";
import type { Weekday } from "./habit.js";
import type { WorkHoursRange } from "./nudges.js";

/** Celebrations and the work goal per day (docs/celebrations.md). */

export type DayOccasion = "day" | "work-goal";

/**
 * Where one occasion of today stands, as the server decides it. `shown`
 * wins: once its moment came (on any device), it never comes again today.
 */
export type MomentState =
  | {
      kind: "off";
      reason: "switched-off" | "nothing-planned" | "day-off";
    }
  | { kind: "open" }
  | { kind: "due" }
  | { kind: "shown" };

/**
 * A weekday's goal in minutes; a weekday without one is free. `custom`:
 * typed by the person, so it stays when the Arbeitszeit moves; goals from
 * before the flag have none.
 */
export type WorkGoal = { weekday: Weekday; minutes: number; custom?: boolean };

/** GET and PUT /celebrations/settings */
export type CelebrationSettings = {
  dayDone: boolean;
  workGoalReached: boolean;
  campaignDone: boolean;
  workGoalNotification: boolean;
  /** Monday first; null while never set up. */
  workGoals: WorkGoal[] | null;
  /** The first proposal, from the work hours; empty without any. */
  suggestedWorkGoals: WorkGoal[];
};

/** GET and PUT /work-plan: the Arbeitszeit and the goals, saved as one. */
export type WorkPlan = {
  workHours: WorkHoursRange[];
  /** Monday first; null while never set up. */
  workGoals: WorkGoal[] | null;
};

export type WorkPlanInput = {
  workHours: WorkHoursRange[];
  workGoals: WorkGoal[];
};

export type CelebrationSettingsInput = Partial<
  Omit<CelebrationSettings, "workGoals" | "suggestedWorkGoals">
> & { workGoals?: WorkGoal[] };

/** Today's work goal as Heute and the moments read it. */
export type WorkGoalToday = {
  minutes: number;
  /** Logged today plus the running stretch, when the answer was made. */
  workedMinutes: number;
  /** While the stopwatch runs towards it: how long until it is reached. */
  remainingMilliseconds: number | null;
};

/** GET /celebrations/today */
export type CelebrationsToday = {
  date: string;
  day: MomentState;
  workGoal: MomentState;
  goal: WorkGoalToday | null;
  /** Open quests and runs planned for today. */
  openToday: number;
};

/** POST /celebrations/claim: only `claimed` is this device's to show. */
export type ClaimMoments = {
  claimed: DayOccasion[];
  today: CelebrationsToday;
};

/** The look back on a completed campaign (the signature card). */
export type CampaignReview = {
  campaign: {
    id: number;
    title: string;
    why: string | null;
    color: CampaignColor | null;
    icon: CampaignIcon | null;
  };
  totalMinutes: number;
  startDate: string;
  endDate: string;
  questsDone: number;
};

/** POST /celebrations/campaigns/:id */
export type CampaignMoment = { claimed: boolean; review: CampaignReview };
