import { HabitOccurrenceEntity } from '../habit-occurrences/entities/habit-occurrence.entity';
import { HabitOccurrenceStatus as Status } from '../habit-occurrences/enums/habit-occurrence-status.enum';
import { ScheduleDto } from '../habits/dto/schedule.dto';
import {
  buildVersion,
  normalizeSchedule,
} from '../habits/scheduling/schedule-rules';
import {
  refOf,
  type StopwatchSubject,
  stopwatchRefusal,
  targetColumns,
} from './stopwatch-target';

// Friday 2026-11-20, 11:00 in Berlin.
const NOW = new Date('2026-11-20T10:00:00.000Z');
/** Every day; a run's window closes at the next midnight. */
const daily = Object.assign(
  buildVersion(
    1,
    normalizeSchedule({
      type: 'interval',
      intervalDays: 1,
      missedOccurrencePolicy: 'skip',
    } as ScheduleDto),
    new Date('2026-10-31T23:00:00.000Z'),
  ),
  { id: 1, endsAt: null, cancelledAt: null },
);

const run = (overrides: Partial<HabitOccurrenceEntity> = {}) =>
  Object.assign(new HabitOccurrenceEntity(), {
    id: 7,
    scheduleVersionId: 1,
    scheduledDate: '2026-11-20',
    movedToDate: null,
    status: Status.PENDING,
    ...overrides,
  });

const ofRun = (
  overrides: Partial<HabitOccurrenceEntity> = {},
  habit = { isActive: true },
): StopwatchSubject => ({
  kind: 'occurrence',
  run: run(overrides),
  habit,
  version: daily,
});

describe('stopwatchRefusal', () => {
  it('lets an open quest carry a stopwatch, a completed one not', () => {
    expect(stopwatchRefusal({ kind: 'todo', todo: { completed: false } })).toBe(
      null,
    );
    expect(stopwatchRefusal({ kind: 'todo', todo: { completed: true } })).toBe(
      'completed',
    );
  });

  it.each([
    ['an open run due today', ofRun(), null],
    ['a run of a paused Daily', ofRun({}, { isActive: false }), 'paused'],
    ['a completed run', ofRun({ status: Status.COMPLETED }), 'resolved'],
    ['a skipped run', ofRun({ status: Status.SKIPPED }), 'resolved'],
    [
      'a run moved to a later day',
      ofRun({ movedToDate: '2026-11-21' }),
      'moved_ahead',
    ],
    [
      'a run whose window closed',
      ofRun({ scheduledDate: '2026-11-19' }),
      'ran_out',
    ],
    [
      'a run without its version',
      { ...ofRun(), version: undefined },
      'other_version',
    ],
  ] as const)('decides %s the way Heute does', (_name, subject, refusal) => {
    expect(stopwatchRefusal(subject, NOW)).toBe(refusal);
  });
});

describe('the target a stopwatch is attached to', () => {
  it('names a quest or a run, and the column a stopwatch row carries for it', () => {
    expect(refOf({ todoId: 3, occurrenceId: null })).toEqual({
      kind: 'todo',
      id: 3,
    });
    expect(refOf({ todoId: null, occurrenceId: 9 })).toEqual({
      kind: 'occurrence',
      id: 9,
    });
    expect(targetColumns({ kind: 'occurrence', id: 9 })).toEqual({
      occurrenceId: 9,
    });
  });
});
