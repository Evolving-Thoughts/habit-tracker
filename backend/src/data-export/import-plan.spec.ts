import { toCsv } from './export-csv';
import {
  EXPORT_FORMAT,
  EXPORT_FORMAT_VERSION,
  type ExportData,
  type ExportDocument,
  type ExportRow,
} from './export-format';
import { checkExportFile, describeProblems } from './export-validation';
import { keyOf, noExistingKeys, planImport } from './import-plan';

const AT = '2026-11-01T08:00:00.000Z';

const todo = (
  id: number,
  title: string,
  parentId: number | null = null,
): ExportRow<'todos'> => ({
  id,
  parentId,
  categoryId: null,
  title,
  why: null,
  notes: null,
  periodStart: null,
  periodEnd: null,
  goalHabitId: null,
  goalTarget: null,
  weeklyTargetMinutes: null,
  color: null,
  icon: null,
  completed: false,
  completedAt: null,
  scheduledDate: null,
  timeOfDay: null,
  dayPosition: null,
  backlogPosition: null,
  plannedDurationMinutes: null,
  setAsideAt: null,
  startedAt: null,
  blocked: false,
  postponedCount: 0,
  postponedSince: null,
  postponedThrough: null,
  postponeAskedAt: null,
  focusBlock: 'default',
  createdAt: AT,
  updatedAt: AT,
  deletedAt: null,
});

const empty = (): ExportData => ({
  categories: [],
  todos: [],
  goalSnapshots: [],
  habits: [],
  habitScheduleVersions: [],
  habitProgressChanges: [],
  habitForecastPlaces: [],
  habitOccurrences: [],
  workLogs: [],
  reflections: [],
  dayBests: [],
  weekReviews: [],
  monthChallenges: [],
  absences: [],
  weeklyQuestTargets: [],
  focusBlockEntries: [],
  settings: { nudge: null, postpone: null, focusBlock: null, dayBest: null },
});

const file = (data: ExportData): ExportDocument => ({
  format: EXPORT_FORMAT,
  formatVersion: EXPORT_FORMAT_VERSION,
  exportedAt: AT,
  data,
});

describe('checkExportFile', () => {
  it('passes an own export', () => {
    const data = { ...empty(), todos: [todo(1, 'A'), todo(2, 'B', 1)] };
    expect(checkExportFile(file(data)).ok).toBe(true);
  });

  it('calls anything without the format foreign', () => {
    expect(checkExportFile({ todos: [] })).toEqual({
      ok: false,
      foreign: true,
      problems: [],
    });
    expect(checkExportFile([])).toMatchObject({ foreign: true });
  });

  it('names the version it cannot read', () => {
    const check = checkExportFile({ ...file(empty()), formatVersion: 2 });
    expect(check).toMatchObject({ ok: false });
    expect(!check.ok && check.problems[0]).toContain('Formatversion 2');
  });

  it('lists broken fields, missing references and cycles', () => {
    const broken = {
      ...empty(),
      todos: [{ ...todo(1, 'A'), title: '' }, todo(2, 'B', 99)],
    };
    const check = checkExportFile(file(broken));
    expect(!check.ok && check.problems).toEqual([
      '„todos“, Eintrag 1, Feld „title“: Text mit 1 bis höchstens 200 Zeichen erwartet.',
    ]);
    const dangling = { ...empty(), todos: [todo(2, 'B', 99)] };
    const reference = checkExportFile(file(dangling));
    expect(!reference.ok && reference.problems).toEqual([
      '„todos“, Eintrag 1, Feld „parentId“: 99 fehlt in „todos“.',
    ]);
    const cycle = { ...empty(), todos: [todo(1, 'A', 2), todo(2, 'B', 1)] };
    const circular = checkExportFile(file(cycle));
    expect(!circular.ok && circular.problems[0]).toContain('Kreis');
  });

  it('shows the first five problems and counts the rest', () => {
    const text = describeProblems(['1', '2', '3', '4', '5', '6', '7']);
    expect(text).toContain('Es wurde nichts geändert.');
    expect(text).toContain('5 … und 2 weitere Fehler.');
  });
});

describe('planImport', () => {
  it('adds everything into an empty account', () => {
    const data = { ...empty(), todos: [todo(1, 'A'), todo(2, 'B', 1)] };
    const plan = planImport(data, noExistingKeys());
    expect(plan.add.todos).toHaveLength(2);
    expect(plan.counts[0]).toEqual({
      kind: 'todos',
      incoming: 2,
      added: 2,
      present: 0,
      left: 0,
    });
  });

  it('skips present entries by their natural key and maps them', () => {
    const existing = noExistingKeys();
    existing.todos.set(keyOf.entry('A', AT), 40);
    existing.categories.set(keyOf.category('sport'), 7);
    existing.reflections.add('2026-11-01');
    const data: ExportData = {
      ...empty(),
      categories: [
        {
          id: 3,
          name: ' Sport',
          weeklyTarget: null,
          color: null,
          createdAt: AT,
          updatedAt: AT,
        },
      ],
      todos: [todo(1, 'A'), todo(2, 'B', 1)],
      reflections: [
        { date: '2026-11-01', text: 'x', createdAt: AT, updatedAt: AT },
        { date: '2026-11-02', text: 'y', createdAt: AT, updatedAt: AT },
      ],
    };
    const plan = planImport(data, existing);
    expect(plan.matched.todos.get(1)).toBe(40);
    expect(plan.matched.categories.get(3)).toBe(7);
    expect(plan.add.todos.map((row) => row.title)).toEqual(['B']);
    expect(plan.add.reflections.map((row) => row.date)).toEqual(['2026-11-02']);
  });

  it('leaves out a work log whose target is not in the file', () => {
    const data: ExportData = {
      ...empty(),
      workLogs: [
        {
          todoId: 5,
          occurrenceId: null,
          title: 'weg',
          startedAt: AT,
          endedAt: '2026-11-01T08:30:00.000Z',
          source: 'manual',
          createdAt: AT,
          updatedAt: AT,
        },
      ],
    };
    const plan = planImport(data, noExistingKeys());
    expect(
      plan.counts.find((count) => count.kind === 'workLogs'),
    ).toMatchObject({
      added: 0,
      left: 1,
    });
  });
});

describe('toCsv', () => {
  it('writes BOM, semicolons, quotes and defuses formulas', () => {
    expect(
      toCsv(
        ['A', 'B'],
        [
          ['x;y', '=1+1'],
          [null, 3],
        ],
      ),
    ).toBe('﻿A;B\r\n"x;y";\'=1+1\r\n;3\r\n');
  });
});
