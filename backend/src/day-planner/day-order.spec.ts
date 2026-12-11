import { Orderable, sortInDay } from './day-order';

const item = (
  id: number,
  dayPosition: number | null = null,
  timeOfDay: string | null = null,
  scheduledDate = '2026-11-17',
): Orderable => ({ id, dayPosition, timeOfDay, scheduledDate });
const order = (items: Orderable[]): number[] =>
  sortInDay(items, (entry) => entry).map(({ id }) => id);

describe('sortInDay', () => {
  it('follows the sorted positions', () => {
    expect(order([item(1, 2), item(2, 0), item(3, 1)])).toEqual([2, 3, 1]);
  });

  it('puts what was never sorted at the end, oldest first', () => {
    expect(order([item(9), item(4), item(1, 5), item(2, 0)])).toEqual([
      2, 1, 4, 9,
    ]);
  });

  it('puts appointments that were never sorted first, by clock', () => {
    expect(
      order([item(1, 0), item(2, null, '14:00'), item(3, null, '09:30')]),
    ).toEqual([3, 2, 1]);
  });

  it('keeps an item sorted between two appointments there', () => {
    expect(
      order([
        item(1, 0),
        item(2, 1, '10:00'),
        item(3, 2),
        item(4, 3, '14:30'),
        item(5, 4),
      ]),
    ).toEqual([1, 2, 3, 4, 5]);
  });

  it('keeps appointments on the clock among each other', () => {
    // The 14:30 one was stored before the 10:00 one: it moves down to it.
    expect(
      order([item(1, 0, '14:30'), item(2, 1), item(3, 2, '10:00'), item(4, 3)]),
    ).toEqual([2, 3, 1, 4]);
  });

  it('puts a new appointment right after the one before it on the clock', () => {
    expect(
      order([
        item(1, 0, '10:00'),
        item(2, 1),
        item(3, 2, '14:00'),
        item(4, 3),
        item(5, null, '18:00'),
      ]),
    ).toEqual([1, 2, 3, 5, 4]);
  });

  describe('a quest dragged into the day calendar (docs/timebox.md)', () => {
    // Zahnarzt at 14:00 heads the sorted day, Lesen and Putzen follow.
    const zahnarzt = item(1, 0, '14:00');
    const lesen = item(2, 1);

    it('jumps above the appointment it now comes before on the clock', () => {
      // Dropped on 13:00: a new time anchors it anew (dayPosition null).
      const putzen = item(3, null, '13:00');
      expect(order([zahnarzt, lesen, putzen])).toEqual([3, 1, 2]);
    });

    it('stands right after the appointment before it on the clock', () => {
      const putzen = item(3, null, '15:00');
      expect(order([zahnarzt, lesen, putzen])).toEqual([1, 3, 2]);
    });
  });

  it('separates days before anything else', () => {
    expect(
      order([
        item(1, 0),
        item(2, 9, null, '2026-11-16'),
        item(3, null, '08:00'),
      ]),
    ).toEqual([2, 3, 1]);
  });

  it('is stable for equal times and equal positions', () => {
    expect(order([item(5, null, '10:00'), item(2, null, '10:00')])).toEqual([
      2, 5,
    ]);
    expect(order([item(5, 1), item(2, 1)])).toEqual([2, 5]);
  });

  it('asks the tie-breaker when place and id are equal', () => {
    const titled = [
      { title: 'b', ...item(0) },
      { title: 'a', ...item(0) },
    ];
    expect(
      sortInDay(
        titled,
        (entry) => entry,
        (first, second) => first.title.localeCompare(second.title),
      ).map(({ title }) => title),
    ).toEqual(['a', 'b']);
  });

  describe('a run that follows another Daily (its cue)', () => {
    /** A run `id` of Daily `habitId`, following Daily `cueHabitId`. */
    const run = (
      id: number,
      habitId: number,
      cueHabitId: number | null = null,
      dayPosition: number | null = null,
      timeOfDay: string | null = null,
      scheduledDate = '2026-11-17',
    ): Orderable => ({
      ...item(id, dayPosition, timeOfDay, scheduledDate),
      habitId,
      cueHabitId,
    });

    it('stands right after its cue run when it was never sorted', () => {
      expect(
        order([item(1, 0), run(2, 20, null, 1), item(3, 2), run(4, 40, 20)]),
      ).toEqual([1, 2, 4, 3]);
    });

    it('follows a timed cue run like any item, without being an anchor', () => {
      expect(
        order([item(1, 0), run(2, 20, null, null, '07:00'), run(3, 30, 20)]),
      ).toEqual([2, 3, 1]);
    });

    it('chains: a follower of a follower comes next, then later followers of the cue', () => {
      expect(
        order([
          run(5, 50, 20),
          run(4, 40, 30),
          run(3, 30, 20),
          run(2, 20, null, 0),
          item(1, 1),
        ]),
      ).toEqual([2, 3, 4, 5, 1]);
    });

    it('keeps the place it was sorted into', () => {
      expect(
        order([run(2, 20, null, 0), item(1, 1), run(3, 30, 20, 2)]),
      ).toEqual([2, 1, 3]);
    });

    it('is an untimed item on a day without its cue run', () => {
      expect(
        order([
          run(2, 20, null, 0, null, '2026-11-18'),
          item(1, 0),
          run(3, 30, 20),
          item(4),
        ]),
      ).toEqual([1, 3, 4, 2]);
    });

    it('never stands before its cue run when the cue run itself comes late', () => {
      expect(order([item(1, 0), run(3, 30, 20), run(2, 20)])).toEqual([
        1, 2, 3,
      ]);
    });

    it('still lists runs whose cues would close a cycle', () => {
      expect(
        order([item(1, 0), run(2, 20, 30), run(3, 30, 20)]).sort(),
      ).toEqual([1, 2, 3]);
    });
  });
});
