import {
  COUNTED_KINDS,
  type CountedKind,
  type ExportData,
  type ExportRow,
  TABLE_NAMES,
  type TableName,
} from './export-format';

/**
 * What the account already holds, by the natural keys of the duplicate rule
 * (docs/data-export.md › Ergänzen). Empty for "Alles ersetzen".
 */
export type ExistingKeys = {
  categories: Map<string, number>;
  todos: Map<string, number>;
  habits: Map<string, number>;
  /** Runs of the account's habits: `${habitId}|${scheduledDate}` → id. */
  occurrences: Map<string, number>;
  workLogs: Set<string>;
  reflections: Set<string>;
  dayBests: Set<string>;
  weekReviews: Set<string>;
  monthChallenges: Set<string>;
  absences: Set<string>;
  weeklyQuestTargets: Set<string>;
  focusBlockEntries: Set<string>;
  workGoals: Set<string>;
  /** `${date}|${occasion}`. */
  celebratedDays: Set<string>;
  /** Ids of the account's campaigns whose moment already came. */
  celebratedCampaigns: Set<number>;
  hintAcknowledgements: Set<string>;
};

export const noExistingKeys = (): ExistingKeys => ({
  categories: new Map(),
  todos: new Map(),
  habits: new Map(),
  occurrences: new Map(),
  workLogs: new Set(),
  reflections: new Set(),
  dayBests: new Set(),
  weekReviews: new Set(),
  monthChallenges: new Set(),
  absences: new Set(),
  weeklyQuestTargets: new Set(),
  focusBlockEntries: new Set(),
  workGoals: new Set(),
  celebratedDays: new Set(),
  celebratedCampaigns: new Set(),
  hintAcknowledgements: new Set(),
});

/** Same moment, however it is written. */
const moment = (value: string | Date): string => new Date(value).toISOString();

export const keyOf = {
  category: (name: string) => name.trim().toLocaleLowerCase('de'),
  entry: (title: string, createdAt: string | Date) =>
    `${title}|${moment(createdAt)}`,
  occurrence: (habitId: number, date: string) => `${habitId}|${date}`,
  workLog: (startedAt: string | Date, endedAt: string | Date) =>
    `${moment(startedAt)}|${moment(endedAt)}`,
  absence: (startDate: string, endDate: string) => `${startDate}|${endDate}`,
  focusEntry: (list: string, kind: string, value: string) =>
    `${list}|${kind}|${value}`,
  celebratedDay: (date: string, occasion: string) => `${date}|${occasion}`,
};

export type KindCount = {
  kind: CountedKind;
  /** Rows of this kind in the file. */
  incoming: number;
  /** Rows that will be added. */
  added: number;
  /** Rows the account already has (skipped, references lead there). */
  present: number;
  /** Rows that cannot be placed and stay out (see the doc). */
  left: number;
};

export type ImportPlan = {
  /** File id → id of the account's matching row, for skipped rows. */
  matched: {
    categories: Map<number, number>;
    todos: Map<number, number>;
    habits: Map<number, number>;
    occurrences: Map<number, number>;
  };
  add: { [T in TableName]: ExportRow<T>[] };
  counts: KindCount[];
};

/**
 * Decides row by row what an import adds, given what the account holds.
 * Pure: the preview shows exactly what the import then writes.
 */
export function planImport(
  data: ExportData,
  existing: ExistingKeys,
): ImportPlan {
  const matched: ImportPlan['matched'] = {
    categories: new Map(),
    todos: new Map(),
    habits: new Map(),
    occurrences: new Map(),
  };
  const add = Object.fromEntries(
    TABLE_NAMES.map((table) => [table, []]),
  ) as unknown as ImportPlan['add'];
  const left = new Map<CountedKind, number>();
  const leave = (kind: CountedKind) =>
    left.set(kind, (left.get(kind) ?? 0) + 1);

  for (const category of data.categories) {
    const found = existing.categories.get(keyOf.category(category.name));
    if (found === undefined) add.categories.push(category);
    else matched.categories.set(category.id, found);
  }
  for (const todo of data.todos) {
    const found = existing.todos.get(keyOf.entry(todo.title, todo.createdAt));
    if (found === undefined) add.todos.push(todo);
    else matched.todos.set(todo.id, found);
  }
  const newTodos = new Set(add.todos.map((todo) => todo.id));
  add.goalSnapshots = data.goalSnapshots.filter((snapshot) =>
    newTodos.has(snapshot.rootTodoId),
  );
  // A present campaign takes the mark only if it has none yet.
  add.celebratedCampaigns = data.celebratedCampaigns.filter(
    (mark) =>
      newTodos.has(mark.campaignId) ||
      !existing.celebratedCampaigns.has(matched.todos.get(mark.campaignId)!),
  );

  for (const habit of data.habits) {
    const found = existing.habits.get(
      keyOf.entry(habit.title, habit.createdAt),
    );
    if (found === undefined) add.habits.push(habit);
    else matched.habits.set(habit.id, found);
  }
  // A Daily that is already there keeps its own plan; only its runs match.
  const newHabits = new Set(add.habits.map((habit) => habit.id));
  const ofNewHabit = (row: { habitId: number }) => newHabits.has(row.habitId);
  add.habitScheduleVersions = data.habitScheduleVersions.filter(ofNewHabit);
  add.habitProgressChanges = data.habitProgressChanges.filter(ofNewHabit);
  add.habitForecastPlaces = data.habitForecastPlaces.filter(ofNewHabit);
  for (const run of data.habitOccurrences) {
    if (newHabits.has(run.habitId)) {
      add.habitOccurrences.push(run);
      continue;
    }
    const found = existing.occurrences.get(
      keyOf.occurrence(matched.habits.get(run.habitId)!, run.scheduledDate),
    );
    if (found === undefined) leave('habitOccurrences');
    else matched.occurrences.set(run.id, found);
  }

  const todoIds = new Set(data.todos.map((todo) => todo.id));
  const placedRuns = new Set([
    ...add.habitOccurrences.map((run) => run.id),
    ...matched.occurrences.keys(),
  ]);
  for (const log of data.workLogs) {
    if (existing.workLogs.has(keyOf.workLog(log.startedAt, log.endedAt)))
      continue;
    const placed =
      log.todoId !== null
        ? todoIds.has(log.todoId)
        : placedRuns.has(log.occurrenceId!);
    if (placed) add.workLogs.push(log);
    else leave('workLogs');
  }

  add.reflections = data.reflections.filter(
    (row) => !existing.reflections.has(row.date),
  );
  add.dayBests = data.dayBests.filter(
    (row) => !existing.dayBests.has(row.date),
  );
  add.weekReviews = data.weekReviews.filter(
    (row) => !existing.weekReviews.has(row.week),
  );
  // At most one challenge per month: a month that has one keeps it.
  add.monthChallenges = data.monthChallenges.filter(
    (row) => !existing.monthChallenges.has(row.month),
  );
  add.absences = data.absences.filter(
    (row) => !existing.absences.has(keyOf.absence(row.startDate, row.endDate)),
  );
  add.weeklyQuestTargets = data.weeklyQuestTargets.filter(
    (row) => !existing.weeklyQuestTargets.has(row.validFrom),
  );
  add.focusBlockEntries = data.focusBlockEntries.filter(
    (row) =>
      !existing.focusBlockEntries.has(
        keyOf.focusEntry(row.list, row.kind, row.value),
      ),
  );

  add.workGoals = data.workGoals.filter(
    (row) => !existing.workGoals.has(row.validFrom),
  );
  add.celebratedDays = data.celebratedDays.filter(
    (row) =>
      !existing.celebratedDays.has(keyOf.celebratedDay(row.date, row.occasion)),
  );
  add.hintAcknowledgements = data.hintAcknowledgements.filter(
    (row) => !existing.hintAcknowledgements.has(row.hintId),
  );

  const counts = COUNTED_KINDS.map((kind): KindCount => {
    const incoming = data[kind].length;
    const added = add[kind].length;
    const leftOut = left.get(kind) ?? 0;
    return {
      kind,
      incoming,
      added,
      present: incoming - added - leftOut,
      left: leftOut,
    };
  });
  return { matched, add, counts };
}
