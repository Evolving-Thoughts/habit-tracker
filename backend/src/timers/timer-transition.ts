import {
  elapsedAt,
  hasReachedTarget,
  MAX_SEGMENT_MS,
  targetReachesAt,
} from './timer-math';

/**
 * How a stopwatch and the Logbuch move together, as one pure function: the
 * state of the stopwatch, an event and its moment go in, the next state and
 * the work log writes that belong to it come out (`transition`). Nothing
 * here touches the database; `recordTransition` in `stopwatch-store.ts` loads
 * what an event needs, stores the state and runs the log writes.
 *
 * The stopwatch logs **blocks**, not every stretch (`docs/timers-and-completion.md`):
 *
 * - resumed within `BLOCK_GAP_MS` of a pause, the stretch continues the block
 *   before it, so the block's log is extended instead of a second row;
 * - a block shorter than `MIN_BLOCK_MS` gets no log while it may still be a
 *   mis-tap; it gets one once work resumes after the gap, and none when the
 *   stopwatch is ended right away;
 * - what the stopwatch shows is only the time it ran (`elapsedAt`), so the
 *   time neither jumps back on a pause nor ahead on resume.
 *
 * It also keeps the Soll's bookkeeping: when a running stopwatch reaches
 * its target (`targetReachesAt`), when it did (`targetReachedAt`) and
 * whether the push worker has looked at it (`pushHandledAt`).
 */

/**
 * A pause shorter than this is part of the block: resuming within it
 * continues the block before the pause, and its log counts the pause as
 * worked (the shown time leaves it out, `idleMilliseconds`).
 */
export const BLOCK_GAP_MS = 60_000;
/**
 * A block shorter than this is not logged while it may still be a mis-tap:
 * the stopwatch shows its time (`unloggedBlock`), and the block gets its log
 * once work resumes after the gap. Ended right away, it stays unlogged.
 */
export const MIN_BLOCK_MS = 60_000;

/** The fields of a stopwatch that the transition reads and writes. */
export type StopwatchState = {
  state: 'running' | 'paused' | 'stopped';
  /** The base the stopwatch counts on from (see `timer-math.ts`). */
  elapsedMilliseconds: number;
  /** Short pauses inside the current block, counted by its log only. */
  idleMilliseconds: number;
  /** Start of the running stretch; a continued block starts at its start. */
  segmentStartedAt: Date | null;
  /** While paused: the last block. */
  blockStartedAt: Date | null;
  pausedAt: Date | null;
  /** The work log of the current block, once it is long enough to be one. */
  workLogId: number | null;
  /** The Soll in minutes, if the target has one. */
  targetMinutes: number | null;
  /** While running towards the Soll: the moment it is reached. */
  targetReachesAt: Date | null;
  /** When the Soll was reached; the notification hangs on this. */
  targetReachedAt: Date | null;
  /** When the push worker looked at the reached Soll, or set as handled. */
  pushHandledAt: Date | null;
};

export type StopwatchEvent =
  /**
   * Ends the running stretch: `pause` leaves the stopwatch paused, `stop`
   * ends it for good. `blockLog` is the stored log of `workLogId` as it is
   * now, or null when it was deleted meanwhile; it is only read when the
   * stopwatch has a block log.
   */
  | { type: 'pause' | 'stop'; blockLog?: { startedAt: Date } | null }
  /** Starts the next stretch of a paused stopwatch. */
  | { type: 'resume' }
  /** The running stopwatch reached its Soll at the event's moment. */
  | { type: 'reach' }
  /** The Soll is now `minutes`; the time worked stays. */
  | { type: 'changeTarget'; minutes: number }
  /** The push worker looked at the reached Soll; it does not look again. */
  | { type: 'markPushHandled' }
  /**
   * A log of the stopwatch's target was added, corrected or deleted by hand:
   * the time it counts on from moves by `coveredDelta`, what the change
   * added to the time covered by the target's logs and the stretch not yet
   * logged (`liveSpan`), overlaps counted once. `blockLog` is set when the
   * log was the paused block's own: its new times, or null once deleted.
   */
  | {
      type: 'correctLogs';
      coveredDelta: number;
      blockLog?: { startedAt: Date; endedAt: Date } | null;
    }
  /**
   * The running stretch started at `startedAt` instead. `coveredDelta` is
   * what that adds to the time covered by the target's other logs and the
   * stretch, so time it now shares with an earlier log counts once.
   */
  | { type: 'moveStart'; startedAt: Date; coveredDelta: number };

export type LogOperation =
  /** Moves the end of the existing log `id`. */
  | { type: 'extend'; id: number; endedAt: Date }
  /**
   * Writes a new log. With `isBlockLog` it is the log of the current block:
   * the caller stores its id as the next state's `workLogId`.
   */
  | { type: 'insert'; startedAt: Date; endedAt: Date; isBlockLog: boolean }
  /** Sets both ends of the existing log `id`. */
  | { type: 'reshape'; id: number; startedAt: Date; endedAt: Date };

export type Transition = { state: StopwatchState; logOps: LogOperation[] };

/**
 * The next state of the stopwatch and the log writes for `event` at `now`.
 * An event that does not apply to the state (resuming a running stopwatch,
 * pausing a paused one) changes only `state`, as the callers never send it.
 * The Soll is due only while the stopwatch runs: a pause or stop clears its
 * moment, a resume computes it again unless it was reached already.
 */
export function transition(
  current: StopwatchState,
  event: StopwatchEvent,
  now: Date,
): Transition {
  switch (event.type) {
    case 'resume': {
      const resumed = resume(current, now);
      const { state } = resumed;
      // A block continued past its Soll stays reached; nothing is due again.
      state.targetReachesAt = state.targetReachedAt
        ? null
        : targetReachesAt(state);
      return resumed;
    }
    case 'pause':
    case 'stop': {
      const closed = closeStretch(current, now, event.blockLog ?? null);
      return {
        state: {
          ...closed.state,
          state: event.type === 'pause' ? 'paused' : 'stopped',
          targetReachesAt: null,
        },
        logOps: closed.logOps,
      };
    }
    case 'reach':
      return {
        state: { ...current, targetReachedAt: now, targetReachesAt: null },
        logOps: [],
      };
    case 'changeTarget':
      return {
        state: settleTarget({ ...current, targetMinutes: event.minutes }, now),
        logOps: [],
      };
    case 'markPushHandled':
      return { state: { ...current, pushHandledAt: now }, logOps: [] };
    case 'correctLogs':
      return {
        state: settleTarget(correctLogs(current, event), now),
        logOps: [],
      };
    case 'moveStart':
      return moveStart(current, event, now);
  }
}

/**
 * Where the stopwatch's work stands, as one value; the columns of
 * `StopwatchState` encode it (and `CHK_timer_segment` holds them together):
 *
 * - running: a stretch since `since`; when it continues a block resumed
 *   within the gap, `blockLogId` is that block's log, which covers `since`
 *   up to the pause and is extended when the stretch ends;
 * - paused: the last block, logged as `blockLogId` or still unlogged
 *   (`block` without a log, under a minute);
 * - stopped: nothing runs, all is logged.
 */
export type StopwatchPhase =
  | { kind: 'stopped' }
  | { kind: 'running'; since: Date; blockLogId: number | null }
  | {
      kind: 'paused';
      block: { startedAt: Date; endedAt: Date } | null;
      blockLogId: number | null;
    };

export function phaseOf(state: StopwatchState): StopwatchPhase {
  if (state.state === 'running' && state.segmentStartedAt)
    return {
      kind: 'running',
      since: state.segmentStartedAt,
      blockLogId: state.workLogId,
    };
  if (state.state === 'paused')
    return {
      kind: 'paused',
      block:
        state.blockStartedAt && state.pausedAt
          ? { startedAt: state.blockStartedAt, endedAt: state.pausedAt }
          : null,
      blockLogId: state.workLogId,
    };
  return { kind: 'stopped' };
}

/**
 * The work of the stopwatch that no log holds (yet): the running stretch up
 * to `now` (never past its limit), or a paused block too short for a log.
 * Together with the target's logs it is what the stopwatch counts.
 */
export function liveSpan(
  state: StopwatchState,
  now: Date,
): { startedAt: Date; endedAt: Date } | null {
  const phase = phaseOf(state);
  if (phase.kind === 'running') {
    const end = Math.min(now.getTime(), phase.since.getTime() + MAX_SEGMENT_MS);
    return end > phase.since.getTime()
      ? { startedAt: phase.since, endedAt: new Date(end) }
      : null;
  }
  if (phase.kind === 'paused' && phase.blockLogId === null && phase.block)
    return phase.block;
  return null;
}

/**
 * A hand-made change of the target's logs moves the time the stopwatch
 * counts on from by what it changed. When the paused block's own log was
 * corrected, the block follows it; once deleted, the block is gone and the
 * stopwatch carries what it showed, its short pauses left out, so resuming
 * starts a new block instead of continuing one without a log.
 */
function correctLogs(
  current: StopwatchState,
  event: Extract<StopwatchEvent, { type: 'correctLogs' }>,
): StopwatchState {
  const state = { ...current };
  const phase = phaseOf(current);
  if (
    event.blockLog !== undefined &&
    phase.kind === 'paused' &&
    phase.blockLogId !== null
  ) {
    if (event.blockLog) {
      state.blockStartedAt = event.blockLog.startedAt;
      state.pausedAt = event.blockLog.endedAt;
    } else {
      state.elapsedMilliseconds -= current.idleMilliseconds;
      state.idleMilliseconds = 0;
      state.workLogId = null;
      state.blockStartedAt = null;
      state.pausedAt = null;
    }
  }
  state.elapsedMilliseconds = Math.max(
    0,
    state.elapsedMilliseconds + event.coveredDelta,
  );
  return state;
}

/**
 * Moves the start of the running stretch. The shown time changes by exactly
 * `coveredDelta`: the base takes up whatever the new start adds beyond it.
 * A stretch continuing a block takes its log along, which then runs up to
 * `now` until the stretch ends and extends it. Only a running stopwatch has
 * a start to move.
 */
function moveStart(
  current: StopwatchState,
  event: Extract<StopwatchEvent, { type: 'moveStart' }>,
  now: Date,
): Transition {
  const phase = phaseOf(current);
  if (phase.kind !== 'running') return { state: current, logOps: [] };
  const shift = phase.since.getTime() - event.startedAt.getTime();
  const state = settleTarget(
    {
      ...current,
      segmentStartedAt: event.startedAt,
      elapsedMilliseconds: Math.max(
        0,
        current.elapsedMilliseconds + event.coveredDelta - shift,
      ),
    },
    now,
  );
  const logOps: LogOperation[] =
    phase.blockLogId === null
      ? []
      : [
          {
            type: 'reshape',
            id: phase.blockLogId,
            startedAt: event.startedAt,
            endedAt: now,
          },
        ];
  return { state, logOps };
}

/**
 * A new stopwatch, running from `now` on the time already logged for its
 * target. A Soll that this time already passed is reached silently.
 */
export function startedStopwatch(
  loggedMilliseconds: number,
  targetMinutes: number | null,
  now: Date,
): StopwatchState {
  return settleTarget(
    {
      state: 'running',
      elapsedMilliseconds: loggedMilliseconds,
      idleMilliseconds: 0,
      segmentStartedAt: now,
      blockStartedAt: null,
      pausedAt: null,
      workLogId: null,
      targetMinutes,
      targetReachesAt: null,
      targetReachedAt: null,
      pushHandledAt: null,
    },
    now,
  );
}

/**
 * The Soll after it or the time worked was set rather than counted (a
 * start, a new target). Already passed, it is reached without a
 * notification: marked reached and handled at `now`, nobody needs to hear
 * of it, and an earlier reach stays as it was. Otherwise it is due at its
 * moment (none while paused), with nothing reached or handled.
 */
function settleTarget(state: StopwatchState, now: Date): StopwatchState {
  if (!hasReachedTarget(state, now))
    return {
      ...state,
      targetReachesAt: targetReachesAt(state),
      targetReachedAt: null,
      pushHandledAt: null,
    };
  if (state.targetReachedAt) return { ...state, targetReachesAt: null };
  return {
    ...state,
    targetReachesAt: null,
    targetReachedAt: now,
    pushHandledAt: now,
  };
}

/**
 * Ends the running stretch at `end`. The log of its block is extended when
 * the stretch continues one that can still be found (same id, its start
 * before the new end); else a block of at least `MIN_BLOCK_MS` becomes a new
 * log and a shorter one is dropped. The time of a logged block joins what
 * was worked before.
 */
function closeStretch(
  current: StopwatchState,
  end: Date,
  blockLog: { startedAt: Date } | null,
): Transition {
  const state = { ...current, segmentStartedAt: null };
  const startedAt = current.segmentStartedAt;
  if (!startedAt) return { state, logOps: [] };
  // A stretch nobody ended never counts for more than its limit.
  const endedAt = new Date(
    Math.max(
      startedAt.getTime(),
      Math.min(end.getTime(), startedAt.getTime() + MAX_SEGMENT_MS),
    ),
  );
  const length = endedAt.getTime() - startedAt.getTime();
  state.blockStartedAt = startedAt;
  state.pausedAt = endedAt;
  if (state.workLogId !== null) {
    // The log may have been corrected or deleted meanwhile: then start anew.
    if (blockLog && blockLog.startedAt < endedAt) {
      state.elapsedMilliseconds += length;
      return {
        state,
        logOps: [{ type: 'extend', id: state.workLogId, endedAt }],
      };
    }
    state.workLogId = null;
  }
  if (length < MIN_BLOCK_MS) return { state, logOps: [] };
  state.elapsedMilliseconds += length;
  return {
    state,
    logOps: [{ type: 'insert', startedAt, endedAt, isBlockLog: true }],
  };
}

/**
 * Starts the next stretch at `now`. Within `BLOCK_GAP_MS` of the pause it
 * continues the block before it: the stretch starts where that block
 * started, so the block's log counts the pause as worked and is extended
 * when it ends; the shown time leaves the pause out. Otherwise a new block
 * begins, and a block before it that was too short for a log gets one now:
 * work resumed later was work, not a mis-tap.
 */
function resume(current: StopwatchState, now: Date): Transition {
  const { blockStartedAt, pausedAt } = current;
  const state: StopwatchState = {
    ...current,
    blockStartedAt: null,
    pausedAt: null,
    state: 'running',
  };
  const gap = pausedAt ? now.getTime() - pausedAt.getTime() : Infinity;
  if (blockStartedAt && pausedAt && gap >= 0 && gap < BLOCK_GAP_MS) {
    // The block is counted again, whole, when this stretch ends.
    if (current.workLogId !== null)
      state.elapsedMilliseconds -=
        pausedAt.getTime() - blockStartedAt.getTime();
    // The log counts the pause; the stopwatch does not show it.
    state.idleMilliseconds = current.idleMilliseconds + gap;
    state.segmentStartedAt = blockStartedAt;
    return { state, logOps: [] };
  }
  const logOps: LogOperation[] =
    current.workLogId === null &&
    blockStartedAt &&
    pausedAt &&
    pausedAt > blockStartedAt
      ? [
          {
            type: 'insert',
            startedAt: blockStartedAt,
            endedAt: pausedAt,
            isBlockLog: false,
          },
        ]
      : [];
  // The block before is over: from here on it counts as it was shown, its
  // pauses left out.
  state.elapsedMilliseconds = elapsedAt(current, now);
  state.idleMilliseconds = 0;
  state.workLogId = null;
  state.segmentStartedAt = now;
  return { state, logOps };
}
