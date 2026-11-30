import { BadRequestException } from '@nestjs/common';
import { TodoEntity } from '../todos/entities/todo.entity';
import type { TodoEntry } from './day-entries';
import { arrangePlan, MAX_PLAN_DAYS, planDates } from './week-plan';

const TODAY = '2026-11-17';
const WEEK = planDates('2026-11-16', 7);

/** A quest as the day entries hand it over, already in the order of its day. */
const quest = (id: number, overrides: Partial<TodoEntry> = {}): TodoEntry => ({
  kind: 'todo',
  key: `todo:${id}`,
  todo: Object.assign(new TodoEntity(), { id }),
  date: TODAY,
  open: true,
  overdue: false,
  scheduledDate: TODAY,
  title: `Quest ${id}`,
  timeOfDay: null,
  plannedDurationMinutes: null,
  dayPosition: null,
  categoryName: null,
  categoryColor: null,
  why: null,
  campaign: null,
  timerEligible: true,
  postponed: null,
  ...overrides,
});

const titlesOn = (
  date: string,
  days: ReturnType<typeof arrangePlan>['days'],
): string[] =>
  days.find((day) => day.date === date)!.entries.map(({ title }) => title);

describe('planDates', () => {
  it('lists the days from the first one, on any weekday and across a month', () => {
    expect(planDates('2026-11-28', 4)).toEqual([
      '2026-11-28',
      '2026-11-29',
      '2026-11-30',
      '2026-12-01',
    ]);
    expect(planDates('2026-11-20', 1)).toEqual(['2026-11-20']);
    expect(planDates('2026-11-20', MAX_PLAN_DAYS)).toHaveLength(MAX_PLAN_DAYS);
  });

  it.each([
    ['2026-11-20', 0],
    ['2026-11-20', MAX_PLAN_DAYS + 1],
    ['2026-11-20', 1.5],
    ['2026-02-30', 3],
    ['20.11.2026', 3],
    ['9999-12-30', 3],
  ])('refuses %s with %p days', (from, days) => {
    expect(() => planDates(from, days)).toThrow(BadRequestException);
  });
});

describe('arrangePlan', () => {
  it('keeps what is overdue apart, in its order, whatever days are shown', () => {
    const { days, overdue } = arrangePlan(
      ['2026-11-20', '2026-11-21'],
      [
        quest(2, { overdue: true, scheduledDate: '2026-11-12' }),
        quest(1, { overdue: true, scheduledDate: '2026-11-14' }),
        quest(3),
      ],
    );
    expect(overdue.map(({ title }) => title)).toEqual(['Quest 2', 'Quest 1']);
    expect(overdue[0]).toMatchObject({
      type: 'todo',
      isOverdue: true,
      scheduledDate: '2026-11-12',
      timerEligible: true,
    });
    expect(days.every(({ entries }) => entries.length === 0)).toBe(true);
  });

  it('puts what is done after what is open, each in the order of the day', () => {
    const { days } = arrangePlan(WEEK, [
      quest(1, { open: false }),
      quest(2),
      quest(3, { open: false }),
      quest(4),
    ]);
    expect(titlesOn(TODAY, days)).toEqual([
      'Quest 2',
      'Quest 4',
      'Quest 1',
      'Quest 3',
    ]);
    expect(days.find(({ date }) => date === TODAY)!.entries[2]).toMatchObject({
      status: 'completed',
    });
  });

  it('gives every day a column and drops what lies outside', () => {
    const { days } = arrangePlan(WEEK, [quest(1, { date: '2026-11-30' })]);
    expect(days.map(({ date }) => date)).toEqual(WEEK);
    expect(days.every(({ entries }) => entries.length === 0)).toBe(true);
  });
});
