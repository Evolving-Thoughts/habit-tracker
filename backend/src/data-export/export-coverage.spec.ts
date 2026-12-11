import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { getMetadataArgsStorage } from 'typeorm';
import {
  AbsenceEntity,
  AbsenceHabitEntity,
} from '../absences/absence.entities';
import { CalendarSettingsEntity } from '../calendar/calendar.entities';
import { CategoryEntity } from '../categories/category.entity';
import {
  CelebratedCampaignEntity,
  CelebratedDayEntity,
  CelebrationSettingsEntity,
  WorkGoalEntity,
} from '../celebrations/celebration.entities';
import {
  DayBestEntity,
  DayBestSettingsEntity,
} from '../day-bests/day-best.entities';
import {
  FocusBlockEntryEntity,
  FocusBlockSettingsEntity,
} from '../focus-blocks/focus-block.entities';
import { HabitOccurrenceEntity } from '../habit-occurrences/entities/habit-occurrence.entity';
import { HabitForecastPlaceEntity } from '../habits/entities/habit-forecast-place.entity';
import { HabitProgressChangeEntity } from '../habits/entities/habit-progress-change.entity';
import { HabitScheduleVersionEntity } from '../habits/entities/habit-schedule-version.entity';
import { HabitEntity } from '../habits/entities/habit.entity';
import {
  HintAcknowledgementEntity,
  HintSettingsEntity,
} from '../hints/hint.entities';
import { MonthChallengeEntity } from '../month-challenges/month-challenge.entity';
import { NudgeSettingsEntity } from '../nudges/nudge.entities';
import { WeeklyQuestTargetEntity } from '../quest-hours/weekly-quest-target.entity';
import { ReflectionEntity } from '../reflections/reflection.entity';
import { TodoEntity } from '../todos/entities/todo.entity';
import { GoalSnapshotEntity } from '../todos/goal-snapshot.entity';
import { PostponeSettingsEntity } from '../todos/postpone-settings.entity';
import { WeekReviewEntity } from '../week-review/week-review.entity';
import { WorkLogEntity } from '../work-logs/work-log.entity';
import type { Shape } from './export-fields';
import { SETTINGS, TABLES } from './export-format';

/**
 * Guards against a feature adding a per-user table or column that the
 * export silently leaves out (docs/data-export.md › Tabellen). A new
 * entity or column fails here until it is carried or left out on purpose.
 */
type Carried = {
  entity: new () => object;
  /** The fields in the file; null when the rows ride inside another list. */
  shape: Shape | null;
  /** Columns the file never holds: owner, database ids, links rebuilt on import. */
  notInFile?: string[];
  /** Fields of the file that are no column of this table. */
  derived?: string[];
};

const OWNER = ['userId'];
const OWNER_AND_ID = ['id', 'userId'];

const CARRIED: Carried[] = [
  // Deleted categories stay out of the file (docs/data-export.md).
  {
    entity: CategoryEntity,
    shape: TABLES.categories,
    notInFile: [...OWNER, 'deletedAt'],
  },
  { entity: TodoEntity, shape: TABLES.todos, notInFile: OWNER },
  {
    entity: GoalSnapshotEntity,
    shape: TABLES.goalSnapshots,
    notInFile: OWNER_AND_ID,
  },
  { entity: HabitEntity, shape: TABLES.habits, notInFile: OWNER },
  { entity: HabitScheduleVersionEntity, shape: TABLES.habitScheduleVersions },
  {
    entity: HabitProgressChangeEntity,
    shape: TABLES.habitProgressChanges,
    notInFile: ['id'],
  },
  {
    entity: HabitForecastPlaceEntity,
    shape: TABLES.habitForecastPlaces,
    notInFile: OWNER_AND_ID,
  },
  { entity: HabitOccurrenceEntity, shape: TABLES.habitOccurrences },
  { entity: WorkLogEntity, shape: TABLES.workLogs, notInFile: OWNER_AND_ID },
  {
    entity: ReflectionEntity,
    shape: TABLES.reflections,
    notInFile: OWNER_AND_ID,
  },
  { entity: DayBestEntity, shape: TABLES.dayBests, notInFile: OWNER_AND_ID },
  {
    entity: WeekReviewEntity,
    shape: TABLES.weekReviews,
    notInFile: OWNER_AND_ID,
  },
  {
    entity: MonthChallengeEntity,
    shape: TABLES.monthChallenges,
    notInFile: OWNER_AND_ID,
  },
  {
    entity: AbsenceEntity,
    shape: TABLES.absences,
    notInFile: OWNER_AND_ID,
    derived: ['habitIds'],
  },
  // As `absences[].habitIds`.
  { entity: AbsenceHabitEntity, shape: null },
  {
    entity: WeeklyQuestTargetEntity,
    shape: TABLES.weeklyQuestTargets,
    notInFile: OWNER,
  },
  {
    entity: FocusBlockEntryEntity,
    shape: TABLES.focusBlockEntries,
    notInFile: OWNER_AND_ID,
  },
  { entity: WorkGoalEntity, shape: TABLES.workGoals, notInFile: OWNER },
  {
    entity: CelebratedDayEntity,
    shape: TABLES.celebratedDays,
    notInFile: OWNER,
  },
  {
    entity: CelebratedCampaignEntity,
    shape: TABLES.celebratedCampaigns,
    notInFile: OWNER,
  },
  {
    entity: HintAcknowledgementEntity,
    shape: TABLES.hintAcknowledgements,
    notInFile: OWNER,
  },
  { entity: NudgeSettingsEntity, shape: SETTINGS.nudge, notInFile: OWNER },
  {
    entity: PostponeSettingsEntity,
    shape: SETTINGS.postpone,
    notInFile: OWNER,
  },
  {
    entity: FocusBlockSettingsEntity,
    shape: SETTINGS.focusBlock,
    notInFile: [...OWNER, 'updatedAt'],
  },
  { entity: DayBestSettingsEntity, shape: SETTINGS.dayBest, notInFile: OWNER },
  {
    entity: CelebrationSettingsEntity,
    shape: SETTINGS.celebration,
    notInFile: OWNER,
  },
  { entity: HintSettingsEntity, shape: SETTINGS.hint, notInFile: OWNER },
  {
    entity: CalendarSettingsEntity,
    shape: SETTINGS.calendar,
    notInFile: OWNER,
  },
];

/** Tables left out on purpose; the reasons stand in docs/data-export.md. */
const LEFT_OUT = [
  'users',
  'auth_sessions',
  'auth_tokens',
  'auth_rate_limits',
  'push_subscriptions',
  'push_deliveries',
  'wake_tokens',
  'idempotency_keys',
  'calendar_connections',
  'calendar_oauth_states',
  'external_calendars',
  'external_events',
  'calendar_links',
  'timers',
  'focus_blocks',
  'nudge_days_off',
];

const storage = getMetadataArgsStorage();
const tableOf = (entity: Carried['entity']): string => {
  const table = storage.tables.find((row) => row.target === entity);
  if (!table?.name) throw new Error(`No table for ${entity.name}`);
  return table.name;
};
const columnsOf = (entity: Carried['entity']): string[] =>
  storage.columns
    .filter((column) => column.target === entity)
    .map((column) => column.propertyName)
    .sort();

/** Every table name declared in an entity file under src/. */
function declaredTables(): string[] {
  const root = join(__dirname, '..');
  const files = readdirSync(root, { recursive: true, encoding: 'utf8' }).filter(
    (file) => /\.entit(y|ies)\.ts$/.test(file),
  );
  return files.flatMap((file) =>
    [
      ...readFileSync(join(root, file), 'utf8').matchAll(
        /@Entity\(\s*(?:\{\s*name:\s*)?'([a-z_]+)'/g,
      ),
    ].map((match) => match[1]),
  );
}

describe('export coverage', () => {
  it('carries or deliberately leaves out every table of the app', () => {
    const known = [
      ...CARRIED.map(({ entity }) => tableOf(entity)),
      ...LEFT_OUT,
    ];
    expect(declaredTables().sort()).toEqual(known.sort());
  });

  it.each(CARRIED.filter(({ shape }) => shape !== null))(
    'puts every column of $entity.name into the file',
    ({ entity, shape, notInFile = [], derived = [] }) => {
      const inFile = Object.keys(shape!).filter(
        (key) => !derived.includes(key),
      );
      expect(columnsOf(entity)).toEqual([...inFile, ...notInFile].sort());
    },
  );
});
