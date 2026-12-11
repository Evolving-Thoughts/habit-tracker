import type { DataSourceOptions } from 'typeorm';
import { Baseline1793522450873 } from './migrations/1793522450873-Baseline';
import { FixedTodosNeedDate1793600000000 } from './migrations/1793600000000-FixedTodosNeedDate';
import { DayOrder1794960000000 } from './migrations/1794960000000-DayOrder';
import { Stopwatch1795000000000 } from './migrations/1795000000000-Stopwatch';
import { TodoNotes1795100000000 } from './migrations/1795100000000-TodoNotes';
import { LogbookEvents1795200000000 } from './migrations/1795200000000-LogbookEvents';
import { QuestHours1795300000000 } from './migrations/1795300000000-QuestHours';
import { WeekReviews1795400000000 } from './migrations/1795400000000-WeekReviews';
import { ProgressBelowCampaign1795500000000 } from './migrations/1795500000000-ProgressBelowCampaign';
import { CategoryColor1795600000000 } from './migrations/1795600000000-CategoryColor';
import { DailyCampaignAndRunNotes1795700000000 } from './migrations/1795700000000-DailyCampaignAndRunNotes';
import { BacklogOrder1795800000000 } from './migrations/1795800000000-BacklogOrder';
import { StopwatchBlocks1795900000000 } from './migrations/1795900000000-StopwatchBlocks';
import { WeeklyQuestTargets1796000000000 } from './migrations/1796000000000-WeeklyQuestTargets';
import { SearchUnaccent1796100000000 } from './migrations/1796100000000-SearchUnaccent';
import { AnchoredAppointments1796200000000 } from './migrations/1796200000000-AnchoredAppointments';
import { StopwatchIdle1796300000000 } from './migrations/1796300000000-StopwatchIdle';
import { DayBests1796400000000 } from './migrations/1796400000000-DayBests';
import { MonthChallenges1796500000000 } from './migrations/1796500000000-MonthChallenges';
import { FocusBlocks1796600000000 } from './migrations/1796600000000-FocusBlocks';
import { EventPlaces1796700000000 } from './migrations/1796700000000-EventPlaces';
import { FocusBlockWhileRunning1796800000000 } from './migrations/1796800000000-FocusBlockWhileRunning';
import { EventDone1796900000000 } from './migrations/1796900000000-EventDone';
import { ForecastPlaces1797000000000 } from './migrations/1797000000000-ForecastPlaces';
import { KanbanSetAside1797100000000 } from './migrations/1797100000000-KanbanSetAside';
import { ExternalEventIdentity1797200000000 } from './migrations/1797200000000-ExternalEventIdentity';
import { Dranbleiben1797300000000 } from './migrations/1797300000000-Dranbleiben';
import { PostponedQuests1797400000000 } from './migrations/1797400000000-PostponedQuests';
import { Nudges1797500000000 } from './migrations/1797500000000-Nudges';
import { LockedFocusBlock1797600000000 } from './migrations/1797600000000-LockedFocusBlock';
import { RoutineCues1797700000000 } from './migrations/1797700000000-RoutineCues';
import { ChallengeAdoption1797800000000 } from './migrations/1797800000000-ChallengeAdoption';
import { CalendarGeneration1797900000000 } from './migrations/1797900000000-CalendarGeneration';
import { OccurrenceStates1798000000000 } from './migrations/1798000000000-OccurrenceStates';
import { HabitPause1798100000000 } from './migrations/1798100000000-HabitPause';
import { TodoStates1798200000000 } from './migrations/1798200000000-TodoStates';
import { ScheduleVersionOverlap1798300000000 } from './migrations/1798300000000-ScheduleVersionOverlap';
import { CampaignTargetDate1798400000000 } from './migrations/1798400000000-CampaignTargetDate';
import { WorkStartReminder1798400000000 } from './migrations/1798400000000-WorkStartReminder';
import { Celebrations1798500000000 } from './migrations/1798500000000-Celebrations';
import { Hints1798600000000 } from './migrations/1798600000000-Hints';
import { WakeTokens1798700000000 } from './migrations/1798700000000-WakeTokens';
import { IdempotencyKeys1798800000000 } from './migrations/1798800000000-IdempotencyKeys';
import { SiblingOrder1798900000000 } from './migrations/1798900000000-SiblingOrder';
import { NudgeHours1798910000000 } from './migrations/1798910000000-NudgeHours';
import { TimeboxedQuests1798960000000 } from './migrations/1798960000000-TimeboxedQuests';

type PostgresOptions = Extract<DataSourceOptions, { type: 'postgres' }>;

/** The one database configuration of the Nest app. */
export function databaseOptions(
  read: (key: string) => string | undefined,
): PostgresOptions {
  const required = (key: string): string => {
    const value = read(key);
    if (!value) throw new Error(`Missing ${key}`);
    return value;
  };
  return {
    type: 'postgres',
    uuidExtension: 'pgcrypto',
    host: required('DB_HOST'),
    port: Number(required('DB_PORT')),
    username: required('DB_USER'),
    password: required('DB_PASSWORD'),
    database: required('DB_NAME'),
    migrations: [
      Baseline1793522450873,
      FixedTodosNeedDate1793600000000,
      DayOrder1794960000000,
      Stopwatch1795000000000,
      TodoNotes1795100000000,
      LogbookEvents1795200000000,
      QuestHours1795300000000,
      WeekReviews1795400000000,
      ProgressBelowCampaign1795500000000,
      CategoryColor1795600000000,
      DailyCampaignAndRunNotes1795700000000,
      BacklogOrder1795800000000,
      StopwatchBlocks1795900000000,
      WeeklyQuestTargets1796000000000,
      SearchUnaccent1796100000000,
      AnchoredAppointments1796200000000,
      StopwatchIdle1796300000000,
      DayBests1796400000000,
      MonthChallenges1796500000000,
      FocusBlocks1796600000000,
      EventPlaces1796700000000,
      FocusBlockWhileRunning1796800000000,
      EventDone1796900000000,
      ForecastPlaces1797000000000,
      KanbanSetAside1797100000000,
      ExternalEventIdentity1797200000000,
      Dranbleiben1797300000000,
      PostponedQuests1797400000000,
      Nudges1797500000000,
      LockedFocusBlock1797600000000,
      RoutineCues1797700000000,
      ChallengeAdoption1797800000000,
      CalendarGeneration1797900000000,
      OccurrenceStates1798000000000,
      HabitPause1798100000000,
      TodoStates1798200000000,
      ScheduleVersionOverlap1798300000000,
      CampaignTargetDate1798400000000,
      WorkStartReminder1798400000000,
      Celebrations1798500000000,
      Hints1798600000000,
      WakeTokens1798700000000,
      IdempotencyKeys1798800000000,
      SiblingOrder1798900000000,
      NudgeHours1798910000000,
      TimeboxedQuests1798960000000,
    ],
  };
}
