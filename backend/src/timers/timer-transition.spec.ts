import { coveredMilliseconds } from '../work-logs/work-time';
import { elapsedAt, MAX_SEGMENT_MS, unloggedBlock } from './timer-math';
import {
  liveSpan,
  LogOperation,
  phaseOf,
  startedStopwatch,
  StopwatchEvent,
  StopwatchState,
  transition,
} from './timer-transition';

type Log = { id: number; startedAt: Date; endedAt: Date };

const at = (time: string): Date => new Date(`2026-11-20T${time}Z`);

/**
 * A stopwatch with an in-memory Logbuch: every event goes through
 * `transition`, and its log operations are applied the way
 * `recordTransition` applies them to the database.
 */
class Bench {
  logs: Log[] = [];
  ops: LogOperation[][] = [];
  state: StopwatchState;
  constructor(from: string, elapsed = 0) {
    this.state = startedStopwatch(elapsed, null, at(from));
  }
  private apply(type: 'pause' | 'stop' | 'resume', time: string): void {
    const log = this.logs.find((entry) => entry.id === this.state.workLogId);
    this.run(
      type === 'resume'
        ? { type }
        : { type, blockLog: log ? { startedAt: log.startedAt } : null },
      time,
    );
  }
  private run(event: StopwatchEvent, time: string): void {
    const next = transition(this.state, event, at(time));
    this.ops.push(next.logOps);
    for (const op of next.logOps) {
      if (op.type === 'extend') {
        this.logs.find((entry) => entry.id === op.id)!.endedAt = op.endedAt;
        continue;
      }
      if (op.type === 'reshape') {
        const log = this.logs.find((entry) => entry.id === op.id)!;
        log.startedAt = op.startedAt;
        log.endedAt = op.endedAt;
        continue;
      }
      const id = this.logs.length + 1;
      this.logs.push({ id, startedAt: op.startedAt, endedAt: op.endedAt });
      if (op.isBlockLog) next.state.workLogId = id;
    }
    this.state = next.state;
  }
  /** As `countedMilliseconds` in `stopwatch-store.ts`. */
  private counted(
    time: string,
    options: { instead?: Date; without?: number } = {},
  ): number {
    const state = { ...this.state };
    if (options.instead && state.state === 'running')
      state.segmentStartedAt = options.instead;
    const live = liveSpan(state, at(time));
    const logs = this.logs.filter((log) => log.id !== options.without);
    return coveredMilliseconds(live ? [...logs, live] : logs);
  }
  /** A hand-made change of the Logbuch, as `followStopwatch` follows it. */
  private correct(time: string, id: number | null, change: () => void): void {
    const before = this.counted(time);
    change();
    const log = this.logs.find((entry) => entry.id === id);
    this.run(
      {
        type: 'correctLogs',
        coveredDelta: this.counted(time) - before,
        blockLog:
          id !== null && id === this.state.workLogId
            ? log
              ? { startedAt: log.startedAt, endedAt: log.endedAt }
              : null
            : undefined,
      },
      time,
    );
  }
  edit = (time: string, id: number, from: string, to: string) =>
    this.correct(time, id, () => {
      const log = this.logs.find((entry) => entry.id === id)!;
      log.startedAt = at(from);
      log.endedAt = at(to);
    });
  remove = (time: string, id: number) =>
    this.correct(time, id, () => {
      this.logs = this.logs.filter((entry) => entry.id !== id);
    });
  add = (time: string, from: string, to: string) =>
    this.correct(time, null, () => {
      this.logs.push({
        id: this.logs.length + 100,
        startedAt: at(from),
        endedAt: at(to),
      });
    });
  moveStart = (time: string, from: string) => {
    const without = this.state.workLogId ?? undefined;
    const before = this.counted(time, { without });
    const after = this.counted(time, { without, instead: at(from) });
    this.run(
      { type: 'moveStart', startedAt: at(from), coveredDelta: after - before },
      time,
    );
  };
  pause = (time: string) => this.apply('pause', time);
  resume = (time: string) => this.apply('resume', time);
  stop = (time: string) => this.apply('stop', time);
  shown = (time: string) => elapsedAt(this.state, at(time));
  spans = () =>
    this.logs.map(({ startedAt, endedAt }) => [
      startedAt.toISOString().slice(11, 19),
      endedAt.toISOString().slice(11, 19),
    ]);
}

describe('The time a stopwatch shows', () => {
  it('keeps a stretch under a minute in view while paused', () => {
    const watch = new Bench('10:00:00');
    watch.pause('10:00:40');
    expect(watch.logs).toEqual([]);
    expect(watch.shown('10:00:50')).toBe(40_000);
    expect(unloggedBlock(watch.state)).toBe(40_000);
    // Resumed within the minute, it counts on from there.
    watch.resume('10:00:55');
    expect(watch.shown('10:00:55')).toBe(40_000);
    expect(watch.shown('10:01:05')).toBe(50_000);
  });

  it('never jumps on resume or pause, whatever the pause', () => {
    const watch = new Bench('10:00:00', 30 * 60_000);
    // A short stretch, a long pause, then on again.
    watch.pause('10:00:20');
    expect(watch.shown('10:05:00')).toBe(30 * 60_000 + 20_000);
    watch.resume('10:05:00');
    expect(watch.shown('10:05:00')).toBe(30 * 60_000 + 20_000);
    // A long stretch, a short pause, a long pause.
    expect(watch.shown('10:10:00')).toBe(30 * 60_000 + 20_000 + 5 * 60_000);
    watch.pause('10:10:00');
    expect(watch.shown('10:10:00')).toBe(30 * 60_000 + 20_000 + 5 * 60_000);
    watch.resume('10:10:30');
    watch.pause('10:12:00');
    const shown = 30 * 60_000 + 20_000 + 5 * 60_000 + 90_000;
    expect(watch.shown('10:12:30')).toBe(shown);
    watch.resume('10:20:00');
    expect(watch.shown('10:20:00')).toBe(shown);
    expect(watch.shown('10:21:00')).toBe(shown + 60_000);
  });

  it('keeps what it showed when it is ended', () => {
    const watch = new Bench('10:00:00');
    watch.pause('10:05:00');
    watch.resume('10:05:30');
    watch.stop('10:08:00');
    expect(watch.state.state).toBe('stopped');
    expect(watch.spans()).toEqual([['10:00:00', '10:08:00']]);
  });
});

describe('Work blocks of a stopwatch', () => {
  it('continues one log when resumed within a minute of the pause', () => {
    const watch = new Bench('10:00:00');
    watch.pause('10:05:00');
    watch.resume('10:05:40');
    // Within the block: no write, the stretch starts where the block did.
    expect(watch.ops.at(-1)).toEqual([]);
    expect(watch.state.segmentStartedAt).toEqual(at('10:00:00'));
    // The log counts the pause, the stopwatch does not: it runs on from 5:00.
    expect(watch.shown('10:05:40')).toBe(5 * 60_000);
    expect(watch.shown('10:06:00')).toBe(5 * 60_000 + 20_000);
    watch.pause('10:08:00');
    expect(watch.ops.at(-1)).toEqual([
      { type: 'extend', id: 1, endedAt: at('10:08:00') },
    ]);
    expect(watch.spans()).toEqual([['10:00:00', '10:08:00']]);
    expect(watch.shown('10:09:00')).toBe(7 * 60_000 + 20_000);
  });

  it('starts a second log after a pause of a minute or more', () => {
    const watch = new Bench('10:00:00');
    watch.pause('10:05:00');
    watch.resume('10:06:00');
    watch.pause('10:09:00');
    expect(watch.spans()).toEqual([
      ['10:00:00', '10:05:00'],
      ['10:06:00', '10:09:00'],
    ]);
    expect(watch.state.elapsedMilliseconds).toBe(8 * 60_000);
  });

  it('logs a block under a minute only once work resumes after the gap', () => {
    const watch = new Bench('10:00:00', 30 * 60_000);
    watch.pause('10:00:20');
    // Maybe a mis-tap: no log yet.
    expect(watch.logs).toEqual([]);
    expect(watch.state.elapsedMilliseconds).toBe(30 * 60_000);
    // Resumed later, it was work: it gets its own log, the new stretch
    // starts a block of its own.
    watch.resume('10:02:00');
    expect(watch.ops.at(-1)).toEqual([
      {
        type: 'insert',
        startedAt: at('10:00:00'),
        endedAt: at('10:00:20'),
        isBlockLog: false,
      },
    ]);
    expect(watch.state.workLogId).toBeNull();
    expect(watch.shown('10:02:00')).toBe(30 * 60_000 + 20_000);
    // A short stretch that is the last one stays unlogged.
    watch.pause('10:02:20');
    expect(watch.spans()).toEqual([['10:00:00', '10:00:20']]);
  });

  it('writes no log for a stopwatch ended right away', () => {
    const watch = new Bench('10:00:00');
    watch.stop('10:00:30');
    expect(watch.logs).toEqual([]);
    expect(watch.state).toMatchObject({
      state: 'stopped',
      segmentStartedAt: null,
      elapsedMilliseconds: 0,
    });
    // Nor for one paused briefly and then ended.
    const paused = new Bench('10:00:00');
    paused.pause('10:00:30');
    paused.stop('10:03:00');
    expect(paused.logs).toEqual([]);
  });

  it('logs a block of a minute when it ends', () => {
    const watch = new Bench('10:00:00');
    watch.stop('10:01:00');
    expect(watch.spans()).toEqual([['10:00:00', '10:01:00']]);
    expect(watch.state.workLogId).toBe(1);
  });

  it('extends the previous log by a short stretch resumed within a minute', () => {
    const watch = new Bench('10:00:00');
    watch.pause('10:10:00');
    watch.resume('10:10:30');
    watch.pause('10:10:50');
    expect(watch.spans()).toEqual([['10:00:00', '10:10:50']]);
    expect(watch.state.elapsedMilliseconds).toBe(10 * 60_000 + 50_000);
  });

  it('joins short stretches that together make a block of a minute', () => {
    const watch = new Bench('10:00:00');
    watch.pause('10:00:30');
    watch.resume('10:00:40');
    watch.pause('10:01:10');
    expect(watch.spans()).toEqual([['10:00:00', '10:01:10']]);
    expect(watch.state.elapsedMilliseconds).toBe(70_000);
  });

  it('starts anew when the log of the block was deleted meanwhile', () => {
    const watch = new Bench('10:00:00');
    watch.pause('10:05:00');
    watch.logs.splice(0);
    watch.resume('10:05:10');
    watch.pause('10:07:00');
    expect(watch.spans()).toEqual([['10:00:00', '10:07:00']]);
  });

  it('starts anew when the log was corrected to start after the new end', () => {
    const watch = new Bench('10:00:00');
    watch.pause('10:05:00');
    watch.logs[0].startedAt = at('10:30:00');
    watch.resume('10:05:10');
    watch.pause('10:07:00');
    expect(watch.ops.at(-1)).toEqual([
      {
        type: 'insert',
        startedAt: at('10:00:00'),
        endedAt: at('10:07:00'),
        isBlockLog: true,
      },
    ]);
  });

  it('cuts a stretch nobody ended at its limit', () => {
    const watch = new Bench('10:00:00');
    watch.pause('23:59:00');
    expect(watch.spans()).toEqual([
      [
        '10:00:00',
        new Date(at('10:00:00').getTime() + MAX_SEGMENT_MS)
          .toISOString()
          .slice(11, 19),
      ],
    ]);
    expect(watch.state.elapsedMilliseconds).toBe(MAX_SEGMENT_MS);
  });

  it('touches nothing it was not given', () => {
    const before = new Bench('10:00:00').state;
    const frozen = { ...before };
    transition(before, { type: 'pause' }, at('10:05:00'));
    expect(before).toEqual(frozen);
  });
});

type Soll = Pick<
  StopwatchState,
  'targetReachesAt' | 'targetReachedAt' | 'pushHandledAt'
>;
type Step = [StopwatchEvent, string];

const instant = (time: string | null) => (time === null ? null : at(time));

const soll = (
  reachesAt: string | null,
  reachedAt: string | null,
  handledAt: string | null,
): Soll => ({
  targetReachesAt: instant(reachesAt),
  targetReachedAt: instant(reachedAt),
  pushHandledAt: instant(handledAt),
});

describe('The Soll of a stopwatch', () => {
  // Started at 10:00 on nothing logged with a 30-minute Soll: due at 10:30.
  const fresh = (logged = 0, minutes: number | null = 30) =>
    startedStopwatch(logged, minutes, at('10:00:00'));
  const reached: Step[] = [[{ type: 'reach' }, '10:30:00']];

  it.each<[string, StopwatchState, Step[], Soll]>([
    ['start: due at its moment', fresh(), [], soll('10:30:00', null, null)],
    [
      'start on logged time: due that much earlier',
      fresh(10 * 60_000),
      [],
      soll('10:20:00', null, null),
    ],
    [
      'start with logged time past the Soll: reached silently',
      fresh(40 * 60_000),
      [],
      soll(null, '10:00:00', '10:00:00'),
    ],
    [
      'start without a Soll: nothing',
      fresh(0, null),
      [],
      soll(null, null, null),
    ],
    [
      'pause clears due',
      fresh(),
      [[{ type: 'pause' }, '10:10:00']],
      soll(null, null, null),
    ],
    [
      'resume recomputes due',
      fresh(),
      [
        [{ type: 'pause' }, '10:10:00'],
        [{ type: 'resume' }, '10:20:00'],
      ],
      soll('10:40:00', null, null),
    ],
    [
      'resume within the block: the short pause is not counted',
      fresh(),
      [
        [{ type: 'pause' }, '10:10:00'],
        [{ type: 'resume' }, '10:10:30'],
      ],
      soll('10:30:30', null, null),
    ],
    [
      'reach: reached, nothing due',
      fresh(),
      reached,
      soll(null, '10:30:00', null),
    ],
    [
      'resume after reached stays reached with nothing due',
      fresh(),
      [
        ...reached,
        [{ type: 'pause' }, '10:40:00'],
        [{ type: 'resume' }, '10:50:00'],
      ],
      soll(null, '10:30:00', null),
    ],
    [
      'stop clears due',
      fresh(),
      [[{ type: 'stop' }, '10:10:00']],
      soll(null, null, null),
    ],
    [
      'push handled: marked',
      fresh(),
      [...reached, [{ type: 'markPushHandled' }, '10:30:01']],
      soll(null, '10:30:00', '10:30:01'),
    ],
    [
      'new target below elapsed is reached silently',
      fresh(),
      [[{ type: 'changeTarget', minutes: 5 }, '10:10:00']],
      soll(null, '10:10:00', '10:10:00'),
    ],
    [
      'new target below elapsed keeps an earlier reach',
      fresh(),
      [...reached, [{ type: 'changeTarget', minutes: 20 }, '10:40:00']],
      soll(null, '10:30:00', null),
    ],
    [
      'new target above elapsed clears reached and handled and computes due',
      fresh(),
      [
        ...reached,
        [{ type: 'markPushHandled' }, '10:30:01'],
        [{ type: 'changeTarget', minutes: 60 }, '10:40:00'],
      ],
      soll('11:00:00', null, null),
    ],
    [
      'new target above elapsed while paused: nothing due until resumed',
      fresh(),
      [
        ...reached,
        [{ type: 'pause' }, '10:40:00'],
        [{ type: 'changeTarget', minutes: 60 }, '10:45:00'],
      ],
      soll(null, null, null),
    ],
  ])('%s', (_name, start, steps, expected) => {
    // A block log gets an id, as `recordTransition` gives it.
    const end = steps.reduce((state, [event, time]) => {
      const next = transition(state, event, at(time));
      if (
        next.logOps.some((op) => op.type === 'insert' && op.isBlockLog === true)
      )
        next.state.workLogId = 1;
      return next.state;
    }, start);
    expect(end).toMatchObject(expected);
  });

  it('takes the new minutes and leaves the time worked alone', () => {
    const before = fresh();
    const { state, logOps } = transition(
      before,
      { type: 'changeTarget', minutes: 45 },
      at('10:10:00'),
    );
    expect(logOps).toEqual([]);
    expect(state).toEqual({
      ...before,
      targetMinutes: 45,
      targetReachesAt: at('10:45:00'),
    });
  });
});

const MIN = 60_000;

describe('A Logbuch corrected while the stopwatch is open', () => {
  it('counts an earlier block moved earlier while running on (the 4-hour case)', () => {
    // Four hours from 08:00, a break, then on again at 13:00.
    const watch = new Bench('08:00:00');
    watch.stop('12:00:00');
    const resumed = new Bench('13:00:00', 240 * MIN);
    resumed.logs = watch.logs;
    expect(resumed.shown('13:30:00')).toBe(270 * MIN);
    // The first block really started at 07:15.
    resumed.edit('13:30:00', 1, '07:15:00', '12:00:00');
    expect(resumed.shown('13:30:00')).toBe(315 * MIN);
    expect(resumed.shown('13:40:00')).toBe(325 * MIN);
    // Stopped, the logs hold exactly what it showed.
    resumed.stop('13:40:00');
    expect(resumed.shown('13:40:00')).toBe(coveredMilliseconds(resumed.logs));
  });

  it('follows an added, shortened and deleted log', () => {
    const watch = new Bench('10:00:00', 60 * MIN);
    watch.logs = [
      { id: 1, startedAt: at('08:00:00'), endedAt: at('09:00:00') },
    ];
    watch.add('10:10:00', '07:00:00', '07:30:00');
    expect(watch.shown('10:10:00')).toBe(100 * MIN);
    watch.edit('10:10:00', 1, '08:30:00', '09:00:00');
    expect(watch.shown('10:10:00')).toBe(70 * MIN);
    watch.remove('10:10:00', 1);
    expect(watch.shown('10:10:00')).toBe(40 * MIN);
  });

  it('counts a log added over the running stretch once', () => {
    const watch = new Bench('10:00:00');
    watch.add('10:30:00', '09:50:00', '10:20:00');
    // Only the ten minutes before the stretch are new.
    expect(watch.shown('10:30:00')).toBe(40 * MIN);
  });

  it('moves a paused block with its corrected log, and drops it once deleted', () => {
    const watch = new Bench('10:00:00');
    watch.pause('10:20:00');
    watch.edit('10:20:30', 1, '09:50:00', '10:20:00');
    expect(watch.shown('10:20:30')).toBe(30 * MIN);
    // Resumed within the gap, the block goes on from its corrected start.
    watch.resume('10:20:40');
    expect(watch.state.segmentStartedAt).toEqual(at('09:50:00'));
    watch.pause('10:30:00');
    expect(watch.spans()).toEqual([['09:50:00', '10:30:00']]);
    expect(watch.shown('10:30:00')).toBe(40 * MIN - 40_000);

    watch.remove('10:30:10', 1);
    expect(watch.shown('10:30:10')).toBe(0);
    expect(phaseOf(watch.state)).toEqual({
      kind: 'paused',
      block: null,
      blockLogId: null,
    });
    // Resuming starts a new block instead of one without a log.
    watch.resume('10:30:20');
    watch.stop('10:35:20');
    expect(watch.spans()).toEqual([['10:30:20', '10:35:20']]);
  });

  it('re-arms the Soll when a correction takes the time below it', () => {
    let state = startedStopwatch(70 * MIN, 60, at('10:00:00'));
    expect(state.targetReachedAt).toEqual(at('10:00:00'));
    state = transition(
      state,
      { type: 'correctLogs', coveredDelta: -30 * MIN },
      at('10:05:00'),
    ).state;
    expect(state.targetReachedAt).toBeNull();
    // 45 minutes shown at 10:05, so 15 to go.
    expect(state.targetReachesAt).toEqual(at('10:20:00'));
  });
});

describe('Moving the start of the running stretch', () => {
  it('shows the time from the new start, earlier or later', () => {
    const watch = new Bench('10:00:00', 30 * MIN);
    watch.moveStart('10:20:00', '09:45:00');
    expect(watch.shown('10:20:00')).toBe(65 * MIN);
    watch.moveStart('10:20:00', '10:10:00');
    expect(watch.shown('10:20:00')).toBe(40 * MIN);
    watch.stop('10:30:00');
    expect(watch.spans()).toEqual([['10:10:00', '10:30:00']]);
  });

  it('counts time shared with an earlier log once', () => {
    const watch = new Bench('10:00:00', 30 * MIN);
    watch.logs = [
      { id: 1, startedAt: at('09:30:00'), endedAt: at('09:50:00') },
    ];
    watch.moveStart('10:10:00', '09:40:00');
    // 09:40-09:50 is in the log already: only 09:50-10:00 is new.
    expect(watch.shown('10:10:00')).toBe(50 * MIN);
    watch.stop('10:10:00');
    expect(watch.shown('10:10:00')).toBe(50 * MIN);
  });

  it('takes the log of a continued block along', () => {
    const watch = new Bench('10:00:00');
    watch.pause('10:10:00');
    watch.resume('10:10:30');
    expect(phaseOf(watch.state)).toMatchObject({
      kind: 'running',
      blockLogId: 1,
    });
    watch.moveStart('10:20:00', '09:50:00');
    expect(watch.spans()).toEqual([['09:50:00', '10:20:00']]);
    expect(watch.shown('10:20:00')).toBe(30 * MIN - 30_000);
    watch.pause('10:25:00');
    expect(watch.spans()).toEqual([['09:50:00', '10:25:00']]);
    expect(watch.shown('10:25:00')).toBe(35 * MIN - 30_000);
  });

  it('moves when the Soll is reached', () => {
    const state = startedStopwatch(0, 60, at('10:00:00'));
    const { state: moved } = transition(
      state,
      { type: 'moveStart', startedAt: at('09:30:00'), coveredDelta: 30 * MIN },
      at('10:10:00'),
    );
    expect(moved.targetReachesAt).toEqual(at('10:30:00'));
  });

  it('does nothing to a paused stopwatch', () => {
    const watch = new Bench('10:00:00');
    watch.pause('10:10:00');
    const before = watch.state;
    watch.moveStart('10:20:00', '09:00:00');
    expect(watch.state).toEqual(before);
  });

  it('keeps the running stretch within its limit', () => {
    const state = startedStopwatch(0, null, at('10:00:00'));
    expect(
      liveSpan(
        state,
        new Date(at('10:00:00').getTime() + MAX_SEGMENT_MS + MIN),
      ),
    ).toEqual({
      startedAt: at('10:00:00'),
      endedAt: new Date(at('10:00:00').getTime() + MAX_SEGMENT_MS),
    });
  });
});
