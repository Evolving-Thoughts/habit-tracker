import { addDays, weekRange } from '../../common/date/local-day';
import {
  DEFAULT_PROGRESS,
  easierDifficulties,
  type ProgressChange,
  type ProgressMode,
  type Difficulty,
} from './progress-rules';

/**
 * One unit of a Daily (docs/streaks.md): a due run at its slot, or a week
 * of a weekly goal at its Sunday. A run skipped by hand is `skipped`; what
 * an Auszeit, a pause or the system made neutral is `neutral`. A week is
 * `settled` once it is over, the goal covered all of it and no Auszeit
 * touched it: only then can it be missed.
 */
export type SeriesUnit =
  | {
      kind: 'run';
      at: string;
      outcome: 'done' | 'missed' | 'skipped' | 'neutral';
      /** Days from one run to the next on average; 1 when left out. */
      everyDays?: number;
    }
  | {
      kind: 'week';
      at: string;
      completions: number;
      target: number;
      settled: boolean;
    };

/** A change of mode or difficulty from the Daily's history, on its Berlin day. */
export type SeriesChange = ProgressChange & { day: string };

export type HeldSeries = {
  /** The day of the unit that would end it. */
  since: string;
  /** The difficulty it was held under. */
  from: Difficulty;
  /** The next easier difficulty that keeps it unbroken; null for none. */
  keepDifficulty: Difficulty | null;
};

export type Series = {
  mode: ProgressMode;
  difficulty: Difficulty;
  /** Done units (Entspannt: weeks) of the series now; a held one's while held. */
  current: number;
  /** The longest series ever, in the same measure. */
  best: number;
  /** Jokers held (Abenteuer only). */
  jokers: number;
  held: HeldSeries | null;
  /** The first day Entspannt may go up to Abenteuer; null while not Entspannt. */
  raiseFrom: string | null;
};

/** One joker per 7 done runs (4 met weeks) in a row, at most 2 held. */
const JOKER_EVERY = { run: 7, week: 4 } as const;
const MAX_JOKERS = 2;
/** Entspannt may go up after this many days without a missed unit. */
const CLEAN_DAYS_TO_RAISE = 14;

/**
 * The series of one Daily as of `today` from its units and its history of
 * modes and difficulties (oldest first). Each unit is judged by the difficulty in
 * force on its day:
 *
 * - Hardcore: a missed unit (a hand skip too) ends the series.
 * - Abenteuer: a missed unit uses a joker if one is held and the unit before
 *   was not missed; two missed units in a row end it.
 * - Entspannt: weeks (Monday to Sunday) count; a week with at most one missed
 *   unit and at least one done counts, the running week breaks nothing.
 *
 * A unit that would end a series in the series mode holds it instead,
 * until a decision in the history: `kept_by_easier` judges the held series
 * again from its start under the easier difficulty, `ended` lets it end. Units
 * after the break count towards a new series meanwhile. Units from before
 * the first history entry (Dailies older than the rule) never hold a
 * series, and a hand skip there is neutral, as it was then.
 */
export function series(
  units: SeriesUnit[],
  changes: SeriesChange[],
  today: string,
): Series {
  const walked = walk(units, changes, today);
  const { state, held } = walked;
  const weeks = state.difficulty === 'relaxed';
  const measure = (runs: number, weekCount: number) =>
    weeks ? weekCount : runs;
  const keepDifficulty =
    held &&
    (easierDifficulties(held.from).find((difficulty) =>
      keeps(
        walk(
          units,
          [
            ...changes,
            {
              day: today,
              mode: 'streak',
              difficulty,
              reason: 'kept_by_easier',
            },
          ],
          today,
        ),
      ),
    ) ??
      null);
  const streak = state.mode === 'streak';
  return {
    mode: state.mode,
    difficulty: state.difficulty,
    current: streak
      ? held
        ? measure(held.runs, held.weeks)
        : measure(state.runs, state.weeks.length)
      : 0,
    best: streak ? measure(state.bestRuns, state.bestWeeks) : 0,
    jokers: streak && state.difficulty === 'adventure' ? state.jokers : 0,
    held:
      streak && held
        ? {
            since: held.since,
            from: held.from,
            keepDifficulty: keepDifficulty ?? null,
          }
        : null,
    raiseFrom:
      state.difficulty === 'relaxed' ? raiseFrom(units, changes, today) : null,
  };
}

/** A unit that counts against the series, before any difficulty is applied. */
function missedOn(unit: SeriesUnit, legacy: (day: string) => boolean): boolean {
  if (unit.kind === 'week')
    return unit.settled && unit.completions < unit.target;
  return (
    unit.outcome === 'missed' ||
    (unit.outcome === 'skipped' && !legacy(unit.at))
  );
}

/** 14 days after the last missed unit, and not before the history began. */
function raiseFrom(
  units: SeriesUnit[],
  changes: SeriesChange[],
  today: string,
): string {
  const legacy = legacyBefore(changes);
  const lastMissed = units
    .filter((unit) => missedOn(unit, legacy))
    .reduce<string | null>(
      (last, unit) => (last === null || unit.at > last ? unit.at : last),
      null,
    );
  const firstDay = changes[0]?.day ?? today;
  const cleanSince =
    lastMissed !== null && addDays(lastMissed, 1) > firstDay
      ? addDays(lastMissed, 1)
      : firstDay;
  return addDays(cleanSince, CLEAN_DAYS_TO_RAISE);
}

function legacyBefore(changes: SeriesChange[]): (day: string) => boolean {
  const first = changes[0]?.day;
  return (day) => first === undefined || day < first;
}

type Bucket = { monday: string; done: number; missed: number; runs: number };

type State = {
  mode: ProgressMode;
  difficulty: Difficulty;
  /** Done units of the series now. */
  runs: number;
  /** Mondays of the weeks with a done unit in the series now. */
  weeks: string[];
  bestRuns: number;
  bestWeeks: number;
  jokers: number;
  inARow: number;
  lastMissed: boolean;
  /** Entspannt: the units of the week being counted. */
  bucket: Bucket | null;
};

type Start = { index: number; state: State };
type Held = {
  since: string;
  from: Difficulty;
  runs: number;
  weeks: number;
  start: Start;
};

type Walked = { state: State; held: Held | null; brokeKept: boolean };

/** An easier difficulty keeps a held series when judging it again breaks nothing. */
const keeps = (walked: Walked) => walked.held === null && !walked.brokeKept;

type Event =
  { type: 'unit'; unit: SeriesUnit } | { type: 'change'; change: SeriesChange };

/** Changes of a day come before its units; both keep their order. */
function events(units: SeriesUnit[], changes: SeriesChange[]): Event[] {
  const sorted = [...units].sort((a, b) => a.at.localeCompare(b.at));
  const result: Event[] = [];
  let next = 0;
  for (const change of changes) {
    while (next < sorted.length && sorted[next].at < change.day)
      result.push({ type: 'unit', unit: sorted[next++] });
    result.push({ type: 'change', change });
  }
  while (next < sorted.length)
    result.push({ type: 'unit', unit: sorted[next++] });
  return result;
}

const mondayOf = (day: string) => weekRange(day).startDate;

/** An Entspannt week that is over (by `asOf`) with more than one miss. */
const weekBroke = (bucket: Bucket, asOf: string) =>
  !(bucket.done > 0 && bucket.missed <= 1) &&
  bucket.missed > 0 &&
  addDays(bucket.monday, 6) < asOf;

function walk(
  units: SeriesUnit[],
  changes: SeriesChange[],
  today: string,
): Walked {
  const legacy = legacyBefore(changes);
  const list = events(units, changes);
  let s: State = {
    ...DEFAULT_PROGRESS,
    runs: 0,
    weeks: [],
    bestRuns: 0,
    bestWeeks: 0,
    jokers: 0,
    inARow: 0,
    lastMissed: false,
    bucket: null,
  };
  let start: Start = { index: 0, state: structuredClone(s) };
  let held: Held | null = null;
  /** While a kept series is judged again: its difficulty, up to the decision. */
  let forced: { difficulty: Difficulty; until: number } | null = null;
  const consumed = new Set<number>();
  let brokeKept = false;
  const difficulty = () => forced?.difficulty ?? s.difficulty;

  const count = (runs: number, monday: string) => {
    s.runs += runs;
    if (!s.weeks.includes(monday)) s.weeks.push(monday);
    s.bestRuns = Math.max(s.bestRuns, s.runs);
    s.bestWeeks = Math.max(s.bestWeeks, s.weeks.length);
  };
  const resetRow = () => {
    s.jokers = 0;
    s.inARow = 0;
    s.lastMissed = false;
  };
  const endSeries = (next: number) => {
    s.runs = 0;
    s.weeks = [];
    resetRow();
    start = { index: next, state: structuredClone(s) };
  };
  const breaks = (at: string, next: number) => {
    // A kept series judged again breaks: the easier difficulty does not keep it,
    // even where nothing was counted yet (an Entspannt week counts once over).
    if (forced) brokeKept = true;
    if (s.runs > 0 && !held && !legacy(at) && s.mode === 'streak')
      held = {
        since: at,
        from: difficulty(),
        runs: s.runs,
        weeks: s.weeks.length,
        start,
      };
    endSeries(next);
  };
  const judge = (
    outcome: 'done' | 'missed',
    kind: SeriesUnit['kind'],
    at: string,
    next: number,
  ) => {
    if (outcome === 'done') {
      count(1, mondayOf(at));
      s.lastMissed = false;
      if (difficulty() === 'adventure' && ++s.inARow % JOKER_EVERY[kind] === 0)
        s.jokers = Math.min(MAX_JOKERS, s.jokers + 1);
    } else if (difficulty() === 'adventure' && !s.lastMissed && s.jokers > 0) {
      s.jokers -= 1;
      s.lastMissed = true;
      s.inARow = 0;
    } else breaks(at, next);
  };
  /** Counts the Entspannt week (`asOf` tells whether it is over). */
  const flush = (next: number, asOf: string) => {
    const bucket = s.bucket;
    if (!bucket) return;
    s.bucket = null;
    if (bucket.done > 0 && bucket.missed <= 1)
      count(bucket.runs, bucket.monday);
    else if (weekBroke(bucket, asOf)) breaks(addDays(bucket.monday, 6), next);
  };
  const intoWeek = (unit: SeriesUnit, index: number) => {
    const monday = mondayOf(unit.at);
    if (s.bucket && s.bucket.monday !== monday) flush(index, unit.at);
    s.bucket ??= { monday, done: 0, missed: 0, runs: 0 };
    const bucket = s.bucket;
    if (unit.kind === 'week') {
      if (unit.completions >= Math.max(1, unit.target - 1)) {
        bucket.done += 1;
        bucket.runs += 1;
      } else if (unit.settled) bucket.missed += 2;
    } else if (unit.outcome === 'done') {
      bucket.done += 1;
      bucket.runs += 1;
    } else if (missedOn(unit, legacy)) bucket.missed += 1;
  };

  for (let index = 0; index < list.length; index++) {
    const event = list[index];
    if (event.type === 'unit') {
      const unit = event.unit;
      if (difficulty() === 'relaxed') intoWeek(unit, index);
      else if (unit.kind === 'week') {
        if (unit.completions >= unit.target)
          judge('done', 'week', unit.at, index + 1);
        else if (unit.settled) judge('missed', 'week', unit.at, index + 1);
      } else if (unit.outcome === 'done')
        judge('done', 'run', unit.at, index + 1);
      else if (missedOn(unit, legacy))
        judge('missed', 'run', unit.at, index + 1);
      continue;
    }
    const change = event.change;
    if (forced && index === forced.until) {
      // A week of the kept series that is over by the decision counts too.
      if (s.bucket && weekBroke(s.bucket, change.day)) brokeKept = true;
      forced = null;
      s.mode = change.mode;
      s.difficulty = change.difficulty;
      continue;
    }
    if (change.reason === 'kept_by_easier' && held && !consumed.has(index)) {
      consumed.add(index);
      const from: Start = (held as Held).start;
      held = null;
      s = structuredClone(from.state);
      start = from;
      forced = { difficulty: change.difficulty, until: index };
      index = from.index - 1;
      continue;
    }
    s.mode = change.mode;
    if (change.reason === 'new_hardcore_series' || change.reason === 'ended')
      held = null;
    if (forced) continue;
    if (
      change.difficulty !== s.difficulty ||
      change.reason === 'new_hardcore_series'
    ) {
      flush(index, change.day);
      resetRow();
      s.difficulty = change.difficulty;
    }
    if (change.reason === 'new_hardcore_series') endSeries(index + 1);
  }
  flush(list.length, today);
  return { state: s, held, brokeKept };
}
