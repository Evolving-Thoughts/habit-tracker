import { ExternalEventEntity } from '../calendar/calendar.entities';
import { HabitOccurrenceEntity } from '../habit-occurrences/entities/habit-occurrence.entity';
import { HabitOccurrenceStatus } from '../habit-occurrences/enums/habit-occurrence-status.enum';
import { HabitEntity } from '../habits/entities/habit.entity';
import { HabitScheduleType } from '../habits/enums/habit-schedule-type.enum';
import { NO_STREAK } from '../habits/streaks';
import { TodoEntity } from '../todos/entities/todo.entity';
import type { EventEntry, RunEntry, TodoEntry } from './day-entries';
import { dayEntryDto, todayItems, type TodayFacts } from './entry-wire';

const TODAY = '2026-11-17';
const CAMPAIGN = { id: 3, title: 'Buch', color: 'teal', icon: null } as const;

const quest = (overrides: Partial<TodoEntry> = {}): TodoEntry => ({
  kind: 'todo',
  key: 'todo:7',
  todo: Object.assign(new TodoEntity(), {
    id: 7,
    parentId: 3,
    completedAt: null,
    focusBlock: 'always',
  }),
  date: TODAY,
  open: true,
  overdue: false,
  scheduledDate: TODAY,
  title: 'Kapitel 2',
  timeOfDay: null,
  plannedDurationMinutes: 45,
  dayPosition: 2,
  categoryName: 'Schreiben',
  categoryColor: 'teal',
  why: 'Damit es fertig wird',
  campaign: CAMPAIGN,
  timerEligible: true,
  postponed: { count: 3, since: '2026-11-12', question: null },
  ...overrides,
});

const run = (overrides: Partial<RunEntry> = {}): RunEntry => ({
  kind: 'run',
  key: 'habit:4:2026-11-16',
  habit: Object.assign(new HabitEntity(), { id: 4, focusBlock: 'never' }),
  run: Object.assign(new HabitOccurrenceEntity(), { id: 20 }),
  date: TODAY,
  open: true,
  overdue: true,
  title: 'Lesen',
  timeOfDay: '07:30',
  plannedDurationMinutes: 20,
  dayPosition: null,
  categoryName: 'Lernen',
  categoryColor: null,
  why: 'Weil es gut tut',
  campaign: null,
  cue: { kind: 'text', text: 'nach dem Frühstück' },
  status: HabitOccurrenceStatus.PENDING,
  slotDate: '2026-11-15',
  dueDate: '2026-11-16',
  moveUntil: '2026-11-18',
  scheduleType: HabitScheduleType.FIXED_WEEKDAYS,
  timerEligible: true,
  streak: { ...NO_STREAK, current: 12 },
  monthChallenge: true,
  ...overrides,
});

const event = (): EventEntry => ({
  kind: 'event',
  key: `event:9:${TODAY}`,
  event: Object.assign(new ExternalEventEntity(), {
    id: 9,
    start: new Date('2026-11-17T09:00:00Z'),
    end: new Date('2026-11-17T10:00:00Z'),
  }),
  date: TODAY,
  open: false,
  overdue: false,
  title: 'Zahnarzt',
  timeOfDay: '10:00',
  plannedDurationMinutes: null,
  dayPosition: 1,
});

describe('dayEntryDto', () => {
  it('carries every fact of a quest card, its labels and stopwatch flag among them', () => {
    expect(dayEntryDto(quest())).toEqual({
      type: 'todo',
      todoId: 7,
      parentId: 3,
      title: 'Kapitel 2',
      timeOfDay: null,
      plannedDurationMinutes: 45,
      isOverdue: false,
      dayPosition: 2,
      categoryName: 'Schreiben',
      categoryColor: 'teal',
      why: 'Damit es fertig wird',
      campaign: CAMPAIGN,
      status: 'pending',
      scheduledDate: TODAY,
      completedAt: null,
      timerEligible: true,
      focusBlock: 'always',
      postponed: { count: 3, since: '2026-11-12', question: null },
    });
  });

  it('says a done quest is completed, with when, and takes its flag as read', () => {
    const done = quest({ open: false, timerEligible: false });
    done.todo.completedAt = new Date('2026-11-17T08:15:00Z');
    expect(dayEntryDto(done)).toMatchObject({
      status: 'completed',
      completedAt: '2026-11-17T08:15:00.000Z',
      timerEligible: false,
    });
  });

  it('names an open run by the day it is due, with its series, challenge and cue', () => {
    expect(dayEntryDto(run())).toEqual({
      type: 'habit',
      habitId: 4,
      occurrenceId: 20,
      title: 'Lesen',
      timeOfDay: '07:30',
      plannedDurationMinutes: 20,
      isOverdue: true,
      dayPosition: null,
      categoryName: 'Lernen',
      categoryColor: null,
      why: 'Weil es gut tut',
      campaign: null,
      status: 'pending',
      scheduledDate: '2026-11-16',
      moveUntil: '2026-11-18',
      scheduleType: HabitScheduleType.FIXED_WEEKDAYS,
      timerEligible: true,
      streak: { ...NO_STREAK, current: 12 },
      monthChallenge: true,
      focusBlock: 'never',
      cue: { kind: 'text', text: 'nach dem Frühstück' },
    });
  });

  it('names a resolved run by its slot and never says cancelled', () => {
    expect(
      dayEntryDto(
        run({ open: false, status: HabitOccurrenceStatus.COMPLETED }),
      ),
    ).toMatchObject({ status: 'completed', scheduledDate: '2026-11-15' });
    expect(
      dayEntryDto(
        run({ open: false, status: HabitOccurrenceStatus.CANCELLED }),
      ),
    ).toMatchObject({ status: 'skipped' });
  });

  it('gives a forecast run no id and no stopwatch', () => {
    expect(
      dayEntryDto(run({ run: undefined, timerEligible: false })),
    ).toMatchObject({ occurrenceId: null, timerEligible: false });
  });

  it('gives a Google event its times and no labels', () => {
    expect(dayEntryDto(event())).toEqual({
      type: 'event',
      eventId: 9,
      title: 'Zahnarzt',
      timeOfDay: '10:00',
      plannedDurationMinutes: null,
      isOverdue: false,
      dayPosition: 1,
      categoryName: null,
      categoryColor: null,
      why: null,
      campaign: null,
      status: 'completed',
      start: '2026-11-17T09:00:00.000Z',
      end: '2026-11-17T10:00:00.000Z',
    });
  });
});

describe('todayItems', () => {
  const facts: TodayFacts = {
    parents: new Map([[3, 'Buch']]),
    habitGoals: new Map([
      [
        4,
        {
          title: 'Lesen im Herbst',
          completed: 9,
          target: 24,
          periodEnd: '2026-12-31',
        },
      ],
    ]),
    workedOn: ({ kind, id }) => (kind === 'todo' ? id * 2 : id),
  };

  it('puts the wire entry of each quest and stored run on Heute, with goal and minutes', () => {
    const [todo, habit] = todayItems([quest(), run(), event()], facts);
    expect(todo).toEqual({
      ...dayEntryDto(quest()),
      goal: { title: 'Buch', completed: null, target: null, periodEnd: null },
      workedMinutes: 14,
    });
    expect(habit).toEqual({
      ...dayEntryDto(run()),
      goal: {
        title: 'Lesen im Herbst',
        completed: 9,
        target: 24,
        periodEnd: '2026-12-31',
      },
      workedMinutes: 20,
    });
  });

  it('leaves out events and forecast runs; a loose quest serves no goal', () => {
    const loose = quest();
    loose.todo.parentId = null;
    const items = todayItems([loose, run({ run: undefined }), event()], facts);
    expect(items).toHaveLength(1);
    expect(items[0]).toMatchObject({ type: 'todo', goal: null });
  });
});
