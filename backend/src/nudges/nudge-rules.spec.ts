import type { DayPlannerItemDto } from '../day-planner/dto/day-planner-response.dto';
import { Weekday } from '../habits/enums/weekday.enum';
import {
  focusOf,
  nudgesActive,
  reminderHours,
  sortedWorkHours,
  withinWorkHours,
  workHoursRefusal,
} from './nudge-rules';

const monday = { weekday: Weekday.MONDAY, from: '09:00', to: '17:00' };

describe('work hours', () => {
  it.each([
    ['08:59', false],
    ['09:00', true],
    ['16:59', true],
    ['17:00', false],
  ])('Monday 09:00–17:00 at %s: %s', (time, expected) => {
    expect(withinWorkHours([monday], Weekday.MONDAY, time)).toBe(expected);
  });

  it('holds only on its weekday', () => {
    expect(withinWorkHours([monday], Weekday.TUESDAY, '10:00')).toBe(false);
  });

  it('refuses two ranges on a day and an end before the start', () => {
    expect(workHoursRefusal([monday, monday])?.status).toBe(400);
    expect(
      workHoursRefusal([{ ...monday, from: '17:00', to: '09:00' }])?.status,
    ).toBe(400);
    expect(workHoursRefusal([{ ...monday, to: '09:00' }])?.status).toBe(400);
    expect(workHoursRefusal([monday])).toBeNull();
  });

  it('sorts Monday first', () => {
    const sunday = { ...monday, weekday: Weekday.SUNDAY };
    expect(sortedWorkHours([sunday, monday])).toEqual([monday, sunday]);
  });

  it.each([
    [true, [monday], true],
    [true, [], false],
    [false, [monday], false],
  ])('enabled %s with %j: active %s', (enabled, workHours, expected) => {
    expect(nudgesActive({ enabled, workHours, nudgeHours: null })).toBe(
      expected,
    );
  });
});

describe('reminder hours', () => {
  const tuesday = { weekday: Weekday.TUESDAY, from: '10:00', to: '12:00' };

  it('follow the Arbeitszeit while none of their own are set', () => {
    expect(reminderHours({ workHours: [monday], nudgeHours: null })).toEqual([
      monday,
    ]);
  });

  it('are their own once set, even when the Arbeitszeit differs', () => {
    const settings = { workHours: [monday], nudgeHours: [tuesday] };
    expect(reminderHours(settings)).toEqual([tuesday]);
    expect(nudgesActive({ enabled: true, ...settings })).toBe(true);
  });

  it('an empty list of their own means no nudges, whatever the Arbeitszeit', () => {
    expect(
      nudgesActive({ enabled: true, workHours: [monday], nudgeHours: [] }),
    ).toBe(false);
  });

  it('can nudge without any Arbeitszeit', () => {
    expect(
      nudgesActive({ enabled: true, workHours: [], nudgeHours: [tuesday] }),
    ).toBe(true);
  });
});

describe('focusOf', () => {
  const todo = (
    todoId: number,
    extra: Partial<DayPlannerItemDto> = {},
  ): DayPlannerItemDto =>
    ({
      type: 'todo',
      todoId,
      title: `Quest ${todoId}`,
      status: 'pending',
      isOverdue: false,
      timeOfDay: null,
      plannedDurationMinutes: null,
      dayPosition: null,
      ...extra,
    }) as DayPlannerItemDto;
  const run = (occurrenceId: number): DayPlannerItemDto =>
    ({
      type: 'habit',
      occurrenceId,
      title: 'Lesen',
      status: 'pending',
      isOverdue: false,
      timeOfDay: null,
      plannedDurationMinutes: null,
      dayPosition: null,
    }) as DayPlannerItemDto;
  const ten = 10 * 60;

  it('is the first open item without a time', () => {
    expect(
      focusOf([todo(1, { status: 'completed' }), todo(2)], ten, null),
    ).toEqual({ kind: 'todo', id: 2, title: 'Quest 2' });
  });

  it('is an appointment while it is its turn', () => {
    const call = todo(3, { timeOfDay: '09:45', plannedDurationMinutes: 30 });
    expect(focusOf([todo(1), call], ten, null)?.id).toBe(3);
    expect(focusOf([todo(1), call], ten + 15, null)?.id).toBe(1);
  });

  it('follows the stored order, an appointment not yet begun too', () => {
    const later = todo(3, { timeOfDay: '15:00', dayPosition: 0 });
    expect(focusOf([later, todo(1, { dayPosition: 1 })], ten, null)?.id).toBe(
      3,
    );
  });

  it('is what the stopwatch is on, carried over too', () => {
    expect(
      focusOf([todo(1), todo(2, { isOverdue: true })], ten, {
        kind: 'todo',
        id: 2,
      })?.id,
    ).toBe(2);
    expect(
      focusOf([todo(1), run(7)], ten, { kind: 'occurrence', id: 7 }),
    ).toEqual({ kind: 'occurrence', id: 7, title: 'Lesen' });
  });

  it('is null for an empty day and leaves carried-over items out', () => {
    expect(focusOf([], ten, null)).toBeNull();
    expect(focusOf([todo(1, { isOverdue: true })], ten, null)).toBeNull();
  });
});
