# Streaks: a Daily's series (Serie)

How many due units of a habit in a row were done, and the longest such
series ever. The UI calls it "Serie" and shows the series: "12 in Folge ·
Rekord 21" in the Dailies list, "12 in Folge" on a run's row in Heute, Plan
and the Fokus-Modus (left out while it is 0). A broken series is a number
like any other, never a warning.

Since Dranbleiben (docs/dranbleiben.md) every Daily has a progress mode
(`streak`, `level`, `none`) and, for the series, a difficulty (`hardcore`
Hardcore, `adventure` Abenteuer, `relaxed` Entspannt). This page is the rule as built;
the spec says why.

## Units (`backend/src/habits/streaks.ts`, `habitStreak`)

Computed in the backend from all of a habit's occurrences and schedule
versions, as of now (Europe/Berlin days). Every occurrence becomes one unit
at its slot (`scheduledDate`):

| Occurrence | Unit |
|---|---|
| `completed` | done, at its slot, even when it was done late |
| `skipped` by hand ("Überspringen") | skipped: counts as missed (Abenteuer: uses a joker) |
| `skipped` by the scheduler (its window closed) | missed |
| `pending`, window still open (today's run, a run carried over) | neutral: today's open run breaks nothing |
| `pending`, window over (not reconciled yet) | missed |
| `skipped` by the pause (its window closed while the Daily was paused) | neutral |
| `pending`, window closed after the Daily was paused (still paused) | neutral |
| `cancelled` (schedule change, weekly goal reached, already done today) | neutral |
| any but `completed`, on a day of an Auszeit of this Daily | neutral |

Both skips store `status: skipped`, and `skippedBy` says who skipped:
`person` (`changeStatus`, only while the run is still actionable, before
`expiresAt(version, scheduledDate)`) or `scheduler` (`occurrence-lifecycle.ts`
`endedSlot`, once that moment passed). A missed run of the "carry over"
policy is therefore missed only once its next slot arrived, a run of the
"skip" policy the day after its slot. Runs stored before the column got the
cause the day implied (migration `OccurrenceStates`: by hand when
`resolvedDate` lay before the day the window closed).

The database checks the fields of a run against its status: only a resolved
run has a `resolvedDate`, only a pending one has no `resolvedAt`, exactly a
cancelled one has a `cancellationReason`, exactly a skipped one a
`skippedBy`.

**Days and stamps.** The day of everything is the Europe/Berlin calendar
day, the same for every person whatever their device's zone
(`common/date/local-day.ts`): a run's window closes at Berlin midnight,
summer time included. Nothing runs at midnight; runs are brought up to now
when they are read or written (`HabitSchedulingService`), so a stamp written
then comes in two kinds:

- *the day it was noticed*: a run the scheduler skips gets `resolvedDate` of
  the day the server looked, which can be days after its window closed.
  No rule reads a meaning into that day: who skipped is `skippedBy`, and a
  skip counts at its slot;
- *the moment it happened*, back-dated: a stopwatch that reached its Soll or
  ran past its limit while nobody looked stores the moment it did
  (`stopwatch-catch-up.ts`), and a Fokus-Sperre past its end stores
  `endedAt = endsAt` (focus-block.md).

Both are pinned by tests (`occurrence-lifecycle.spec.ts`,
`stopwatch-catch-up.spec.ts`, `local-day.spec.ts`).

**Weekly goals** ("n× pro Woche", `weekly_target`) count weeks instead of
runs. A week (Monday to Sunday) carries its completions (by `resolvedDate`)
and its goal. It is *settled* once it is over, the goal covered all of it
(its version neither began after that Monday nor ended before the next one)
and no Auszeit touched it; only a settled week below its goal can be missed.
A week without any run (the Daily was paused) is no unit. Skipping a single
day of a weekly goal changes nothing.

A change of rhythm keeps the series: units of every version are sorted
together. Versions that are not cancelled never overlap in time
(`[effectiveAt, endsAt)` per Daily): the database refuses an overlapping one
(`XCL_habit_schedule_versions_overlap`, an exclusion constraint with
`btree_gist`), reading them still checks it (`assertNoOverlap`).

### Pause

A pause is neutral. `habits.pausedAt` holds since when a Daily is paused,
exactly while `isActive` is false (`CHK_habits_paused`; a retired Daily is
never active, `CHK_habits_retired`); `editHabit` keeps it in step. While
paused, no runs are created and an open run whose window closes after
`pausedAt` stays neutral. On resuming, the scheduler catches up with the
pause's start (`catchUpRuns(…, resumedFrom)`): the run open when pausing and
every slot of the paused days whose window closed after that moment are
stored as `skipped` with `skippedBy: 'pause'`, neutral like an Auszeit. A run
that had already run out before the pause stays missed. A weekly goal's week
that a pause touched is not settled. Only the Monats-Challenge stays strict
and counts paused days as missed (challenges.md).

## Series by difficulty (`habits/progress/series.ts`, `series`)

The history `habit_progress_changes` (mode, difficulty, `changedAt`, reason)
says which difficulty was in force on each day; each unit is judged by it.

- **Hardcore**: a missed unit ends the series.
- **Abenteuer**: one joker per 7 done runs in a row (4 met weeks of a weekly
  goal), at most 2. A missed unit uses a joker if one is held and the unit
  before was not missed (neutral units between do not count); the series
  keeps its number. Two missed units in a row end it.
- **Entspannt**: counts weeks for every rhythm. A week counts when at least one
  unit was done and at most one was missed; a weekly goal's week when its
  completions reach `max(1, goal − 1)`. A week with two misses (or only a
  miss) ends the series once it is over; the running week breaks nothing
  and counts as soon as it qualifies.

**Held series.** A unit that would end a series of at least one, while the
mode is `streak`, holds it instead (`held`). Units after the break already
count towards a new series. The person decides (`POST
/habits/:id/held-series`), which writes a history row:

- `keep` → `kept_by_easier` with `held.keepDifficulty`, the first easier difficulty
  under which the series, judged again from its start, is unbroken. Offered
  only when there is one.
- `end` → `ended`: the held series ends, the new one after the break stays.
- `level` → mode `level`, reason `ended`; only when no easier difficulty
  keeps it (always from Entspannt).

Leaving the `streak` mode while held writes `ended` too. Units before the
first history row (Dailies older than Dranbleiben: the migration wrote one
row at its moment) never hold a series, and a hand skip there stays neutral
as it was then; Abenteuer's jokers apply to them.

**Changing difficulty by hand** (`PATCH /habits/:id`, `progressEdit` in
`progress-rules.ts`): down always (series kept, from then on judged by the
new difficulty); Entspannt → Abenteuer only from `raiseFrom` (14 days after the last
missed unit, never before the first history row); Hardcore only with
`newSeries: true` (reason `new_hardcore_series`, the series starts at 0).
While a series is held, the difficulty changes only through the decision
(or a new Hardcore series): 409 otherwise. Mode changes are always allowed.

The numbers: `current` and `best` count runs (weekly-goal weeks as one
each), on Entspannt the weeks with a done unit. `unit` is `weeks` on Entspannt or
while the rhythm in force (else the first one) is a weekly goal, otherwise
`runs`. In the modes `level` and `none` current, best and jokers are 0
and `held` is null; breaks there end the series silently.

## Level (`habits/progress/level.ts`)

Per unit in order `s = s·f + d·(1−f)`; `d` is 1 for done, 0 for missed or
skipped by hand, `completions / goal` for a settled weekly goal week below
its goal. `f = 0.5^(√(days · runs) / 13)` keeps Loop's half-life per unit:
a run carries `everyDays` (interval, or 7 / weekdays), a week `7 · goal`.
The 2nd miss in a row takes another 10 % of `s`, the 3rd and later 15 %; a
week below half its goal is a miss, one at half or more leaves the row as it
is. Neutral units (Auszeit, pauses, open runs) leave `s` as it is. Shown
rounded 0–100, only while the mode is `level`. Rationale and numbers:
docs/dranbleiben.md › Level.

## Auszeit (`backend/src/absences`)

`absences` (userId, `startDate`, `endDate`) and `absence_habits`. The units
of its Dailies on its days are neutral, as above, and the Monats-Challenge
reminder of such a Daily stays quiet that day (`challenge-reminder.ts`).

- `GET /absences`: all, latest start first: `{ id, from, to, habitIds }`.
- `POST /absences { from, to, habitIds? }`: starts at most 7 days back.
  Without `habitIds` all active Dailies, those on Hardcore only when it starts
  tomorrow or later; listing a Hardcore Daily with a start today or earlier is
  a 409.
- `PATCH /absences/:id { to }`: a new last day, yesterday at the earliest
  (to end it early); not for one that ended before yesterday. Lengthening
  one that ended yesterday into today is a 409 when it covers a Hardcore
  Daily.
- `DELETE /absences/:id`: only while it starts within the last 7 days (or
  later).

The daily history strip marks a run of an Auszeit that was not done as
`free`.

**Auszeit and Hardcore.** Hardcore limits when an Auszeit may cover a
Daily, not what it does: no Auszeit may reach a Hardcore Daily on today or
an earlier day, neither a new one nor one lengthened (`absence-rules.ts`,
so a run already at risk cannot be saved afterwards). On the days it covers,
the runs are neutral whatever the difficulty, also for a Daily that switched
to Hardcore (a new series) after the Auszeit was taken: it was taken in
advance of those days.

## API

`streak` on

- every habit response (`GET /habits`, `GET /habits/:id`, create, update,
  schedule changes and the held-series decision),
- every habit item of `GET /day-planner/today`,
- every habit entry of `GET /day-planner/plan` (forecast runs too):

```ts
{
  mode: 'streak' | 'level' | 'none';
  difficulty: 'hardcore' | 'adventure' | 'relaxed';
  current: number;
  best: number;
  unit: 'runs' | 'weeks';
  jokers: number; // 0–2, Abenteuer only
  held: { since: string; from: Difficulty; keepDifficulty: Difficulty | null } | null;
  level: number | null; // 0–100 in the mode level
  levelSteps: LevelStep[] | null; // the level's last 14 counted units
  missesInARow: number;
  levelIfDone: number | null; // the level once today's run is done
  raiseFrom: string | null; // Entspannt: first day Abenteuer is allowed
}
```

Every habit response also carries `progressMode`, `difficulty` and
`progressHistory: { mode, difficulty, changedAt, reason }[]` (oldest first).
Create takes `progressMode` and `difficulty`; update also `newSeries`.

Only `GET /habits` (`HabitsService.findAll`, `loadHabitStandings` with
`recentDays`) adds
`recentDays?: { date: string; state: 'done' | 'missed' | 'open' | 'skipped' | 'free' }[]`
to the streak: exactly 14 entries, the Berlin days from 13 days ago up to
today, oldest first (`habitStreak` with `includeRecentDays`). A run of a
fixed rhythm marks its scheduled day with its outcome (`done`, `missed`,
`open` while pending and not yet missed, `skipped` when skipped by hand);
cancelled runs mark nothing. A weekly goal marks only completions, on their
`resolvedDate`. With several runs on one day the strongest state wins
(`done` over `missed` over `open` over `skipped`); a day without a run stays
`free`. The other responses leave the field out.

The category-grouped Dailies list shows the strip on each card
(`HabitHistoryStrip.vue`). One legend above the first card
(`HabitHistoryLegend.vue`) names the marks; strip and legend draw them with
the same component (`HistoryDayMark.vue`, glyphs and words in
`utils/day-marks.ts`).

`loadHabitStandings(manager, userId, habitIds, now, { recentDays? })` in
`habits/habit-standing.ts` is the one loader of where Dailies stand as of
now: it reads the versions, the few occurrence columns the rule needs, the
progress history (once, for the series and for `progressHistory`), the
Auszeiten and the running Monats-Challenge for all habits at once, and
answers each habit's series, campaign, inherited reason, history and
challenge marker (`of(habitId)`, `carriesChallengeOn(habitId, date)`). Heute,
the Plan and the Kalender (through the day entries, `day-order.md`) and the
habit responses all read through it, once per request.

## Frontend

- `utils/streak.ts` words it: `progressParts` gives what a card shows for
  the Daily's mode only (series by difficulty with Abenteuer's jokers and
  Hardcore's „· Hardcore“, „Level 72“, nothing for `none`); `card-facts.ts`
  turns it into the meta line's `progress` and `joker` parts (and on the
  Dailies page the Level's fall as `drop`), `CardMeta` draws them with the
  difficulty's icon in its colour (`--color-difficulty-*`, the level's
  `--color-level`; class `progress-mark--<mark>`).
- `utils/daily-progress.ts`, only in the Dailies list: the Entspannt week
  („Diese Woche 5 von 7 geschafft, 1 Aussetzer noch frei“, from
  `recentDays` up to today and the week's forecast runs; a weekly goal
  from `weeklyTargets`), the level bar, the history line from
  `progressHistory` („Seit 3. Nov. Abenteuer, vorher Hardcore“), and the
  strip's `away` mark for a free day inside one of the Daily's Auszeiten
  (from `GET /absences`).
- `ProgressFields.vue` (section „Fortschritt“ of the editor and of „Neues
  Daily“) offers what `progressEdit` allows (`utils/progress-choice.ts`)
  and sends `newSeries` for „Neue Serie auf Hardcore beginnen …“.
- `HeldSeriesQuestion.vue` (once in `App.vue`) asks about held series
  each time Heute opens, oldest `held.since` first (`utils/held-series.ts`).
- `AbsenceSection.vue` at the end of the Dailies lists and edits the
  Auszeiten by the rules above (`utils/absence.ts`).
