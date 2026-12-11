import { Weekday } from '../habits/enums/weekday.enum';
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
  targetDate: null,
  targetKind: null,
  completed: false,
  completedAt: null,
  scheduledDate: null,
  timeOfDay: null,
  dayPosition: null,
  backlogPosition: null,
  siblingPosition: null,
  plannedDurationMinutes: null,
  setAsideAt: null,
  startedAt: null,
  blocked: false,
  postponedCount: 0,
  postponedSince: null,
  postponedThrough: null,
  postponeAskedAt: null,
  focusBlock: 'default',
  timeboxed: false,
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
  workGoals: [],
  celebratedDays: [],
  celebratedCampaigns: [],
  hintAcknowledgements: [],
  settings: {
    nudge: null,
    postpone: null,
    focusBlock: null,
    dayBest: null,
    celebration: null,
    hint: null,
    calendar: null,
  },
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
    const check = checkExportFile({ ...file(empty()), formatVersion: 4 });
    expect(check).toMatchObject({ ok: false });
    expect(!check.ok && check.problems[0]).toContain('Formatversion 4');
  });

  it('reads a file of version 1 as "not set" for what it did not have', () => {
    const version1Todo: Record<string, unknown> = { ...todo(1, 'Kampagne') };
    delete version1Todo.targetDate;
    delete version1Todo.targetKind;
    delete version1Todo.siblingPosition;
    const workHours = [{ weekday: Weekday.MONDAY, from: '09:00', to: '17:00' }];
    const version1 = {
      format: EXPORT_FORMAT,
      formatVersion: 1,
      exportedAt: AT,
      data: {
        ...Object.fromEntries(
          Object.entries(empty()).filter(
            ([key]) =>
              ![
                'workGoals',
                'celebratedDays',
                'celebratedCampaigns',
                'hintAcknowledgements',
              ].includes(key),
          ),
        ),
        todos: [version1Todo],
        settings: {
          nudge: { enabled: true, workHours, firstNudgeShown: true },
          postpone: { askOnPostpone: false, firstQuestionShown: true },
          focusBlock: null,
          dayBest: null,
        },
      },
    };
    const check = checkExportFile(version1);
    expect(check.ok).toBe(true);
    const data = check.ok ? check.document.data : empty();
    expect(check.ok && check.document.formatVersion).toBe(
      EXPORT_FORMAT_VERSION,
    );
    expect(data.todos).toEqual([todo(1, 'Kampagne')]);
    expect(data.workGoals).toEqual([]);
    expect(data.celebratedDays).toEqual([]);
    expect(data.celebratedCampaigns).toEqual([]);
    expect(data.hintAcknowledgements).toEqual([]);
    expect(data.settings).toEqual({
      ...empty().settings,
      nudge: {
        enabled: true,
        workHours,
        nudgeHours: null,
        firstNudgeShown: true,
        workStartReminder: true,
      },
      postpone: { askOnPostpone: false, firstQuestionShown: true },
    });
    expect(planImport(data, noExistingKeys()).add.todos).toHaveLength(1);
  });

  it('reads a file of version 2 without dragged-in quests, sibling order or calendar settings', () => {
    const version2Todo: Record<string, unknown> = { ...todo(1, 'Putzen') };
    delete version2Todo.timeboxed;
    const version2Settings: Record<string, unknown> = { ...empty().settings };
    delete version2Settings.calendar;
    const check = checkExportFile({
      format: EXPORT_FORMAT,
      formatVersion: 2,
      exportedAt: AT,
      data: { ...empty(), todos: [version2Todo], settings: version2Settings },
    });
    expect(check.ok).toBe(true);
    const data = check.ok ? check.document.data : empty();
    expect(data.todos).toEqual([todo(1, 'Putzen')]);
    expect(data.settings.calendar).toBeNull();
  });

  it('checks the fields that came with version 2', () => {
    const data: ExportData = {
      ...empty(),
      todos: [{ ...todo(1, 'Kampagne'), targetKind: 'party' as 'event' }],
      workGoals: [
        {
          validFrom: '2026-11-02',
          goals: [{ weekday: Weekday.MONDAY, minutes: 0 }],
        },
      ],
      celebratedCampaigns: [{ campaignId: 9, shownAt: AT }],
    };
    const check = checkExportFile(file(data));
    expect(!check.ok && check.problems).toEqual([
      '„todos“, Eintrag 1, Feld „targetKind“: einer der Werte event, deadline erwartet.',
      expect.stringContaining('„workGoals“, Eintrag 1, Feld „goals“'),
    ]);
    const dangling = checkExportFile(
      file({ ...data, todos: [todo(1, 'Kampagne')], workGoals: [] }),
    );
    expect(!dangling.ok && dangling.problems).toEqual([
      '„celebratedCampaigns“, Eintrag 1, Feld „campaignId“: 9 fehlt in „todos“.',
    ]);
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

describe('planImport of goals, moments and hints', () => {
  const data: ExportData = {
    ...empty(),
    todos: [
      { ...todo(1, 'Alt'), targetDate: '2027-03-01', targetKind: 'deadline' },
      todo(2, 'Neu'),
      todo(3, 'Alt gefeiert'),
    ],
    workGoals: [
      {
        validFrom: '2026-10-05',
        goals: [{ weekday: Weekday.MONDAY, minutes: 240 }],
      },
      { validFrom: '2026-11-02', goals: [] },
    ],
    celebratedDays: [
      { date: '2026-11-01', occasion: 'day', shownAt: AT },
      { date: '2026-11-01', occasion: 'work-goal', shownAt: AT },
    ],
    celebratedCampaigns: [
      { campaignId: 1, shownAt: AT },
      { campaignId: 2, shownAt: AT },
      { campaignId: 3, shownAt: AT },
    ],
    hintAcknowledgements: [
      { hintId: 'cue-anchor', acknowledgedAt: AT },
      { hintId: 'fresh-start', acknowledgedAt: AT },
    ],
  };

  it('takes everything into an empty account and counts the work goals', () => {
    const plan = planImport(data, noExistingKeys());
    expect(plan.add.todos[0]).toMatchObject({
      targetDate: '2027-03-01',
      targetKind: 'deadline',
    });
    expect(plan.add.workGoals).toEqual(data.workGoals);
    expect(plan.add.celebratedDays).toEqual(data.celebratedDays);
    expect(plan.add.celebratedCampaigns).toEqual(data.celebratedCampaigns);
    expect(plan.add.hintAcknowledgements).toEqual(data.hintAcknowledgements);
    expect(plan.counts.find((count) => count.kind === 'workGoals')).toEqual({
      kind: 'workGoals',
      incoming: 2,
      added: 2,
      present: 0,
      left: 0,
    });
  });

  it('"Ergänzen" skips what the account already has', () => {
    const existing = noExistingKeys();
    existing.todos.set(keyOf.entry('Alt', AT), 50);
    existing.todos.set(keyOf.entry('Alt gefeiert', AT), 51);
    existing.celebratedCampaigns.add(51);
    existing.workGoals.add('2026-11-02');
    existing.celebratedDays.add(keyOf.celebratedDay('2026-11-01', 'day'));
    existing.hintAcknowledgements.add('cue-anchor');
    const plan = planImport(data, existing);
    expect(plan.add.todos.map((row) => row.title)).toEqual(['Neu']);
    expect(plan.add.workGoals.map((row) => row.validFrom)).toEqual([
      '2026-10-05',
    ]);
    expect(plan.add.celebratedDays.map((row) => row.occasion)).toEqual([
      'work-goal',
    ]);
    // The present campaign 50 had no mark yet, 51 had one.
    expect(plan.add.celebratedCampaigns.map((row) => row.campaignId)).toEqual([
      1, 2,
    ]);
    expect(plan.add.hintAcknowledgements.map((row) => row.hintId)).toEqual([
      'fresh-start',
    ]);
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
