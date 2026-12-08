# Hinweise nach Forschungsstand (hints)

One sentence from research, right where a decision is made: under the
field, in the card, never as a modal. "Warum?" opens two or three
sentences with the source (linked to its DOI); "Verstanden" puts the hint
away for good, on every device. Einstellungen lists every hint to read
again and switches all of them off. The catalog, its wording and the
evidence behind each hint are in `research/hinweise.md`; the texts are
taken from there word for word (`utils/hints.spec.ts` checks it).

## Rules

- **At most one hint per screen.** A view (Heute, Dailies, Fokus-Modus,
  Einstellungen)
  and every dialog (`ModalDialog`) is a screen of its own
  (`provideHintScreen`). Places say when their moment came (`HintSpot`,
  `trigger`); the screen shows the highest of them in the fixed rank
  (`HINT_RANK`, `chooseHint`).
- **A shown hint keeps its place** while the screen is open, even if a
  higher one's moment comes later (no jumping while someone reads).
- **After "Verstanden" the screen stays quiet**: the next hint does not
  move up into the gap; it waits for the next time the screen opens.
- **Off or tapped away means never shown.** Until the first read answers,
  and when it failed, no hint shows: they are an offer, never worth an
  error on a screen.
- `fixed-time` and `cue-anchor` sit in the quest form and the Daily form;
  the dialog shows one of the two forms at a time, so they never meet.
  They also rank first and second.

Rank, highest first: `cue-anchor`, `fixed-time`, `start-simple`,
`campaign-why`, `habit-two-months`, `effort-goal`, `obstacle-plan`,
`missed-day`, `micro-break`, `planning-buffer`, `kind-restart`,
`fresh-start`.

## The hints, where and when

| Hint | Where | Moment |
|---|---|---|
| `cue-anchor` | "Wann?" in "Neues Daily" and the Daily editor (`WhenField`), below the field | first focus in "Wann?" while nothing is chosen |
| `start-simple` | "Neues Daily", below the title (`CreateHabitForm`; also inside "Monats-Challenge starten" › Neues Daily) | the title left with text in it, before saving |
| `missed-day` | Dailies, at the end of the card | the Daily counts a series, had one (`best > 0`), stands at 0, and its last decided run (done or missed, before today, within the last 7 days) was missed |
| `planning-buffer` | Heute, under the quick add | before 20:00: today's open Soll (minus time already worked) reaches the minutes until 22:00, or 8 quests are open |
| `fixed-time` | Quest form and editor, below "Tag" (`PlanFields`) | a day taken away in this form (the quest had one, now none); the Questlog's own quests, which never had a day, never get it |
| `effort-goal` | Einstellungen › "Arbeitsziel und Feiern", below the weekdays and "Arbeitsziel übernehmen" (`CelebrationSettings`) | first focus in the work goal's weekdays or fields (`focusin` on the fieldset), with or without a goal or proposal; standing below, it never moves what is being set |
| `campaign-why` | "Neue Kampagne", below "Warum" (`CreateTodoForm` with `campaign`) | first focus in the Warum |
| `habit-two-months` | "Monats-Challenge starten", below the lead | the dialog opens |
| `obstacle-plan` | Dailies, at the end of the card | 3 or more missed runs in the 7 days before today |
| `fresh-start` | Heute, under the quick add | the 1st of a month, and a paused Daily exists or something open is left from an earlier day |
| `micro-break` | Heute under the quick add, and the Fokus-Modus under the stopwatch | the stopwatch has run 75 minutes since its stretch began (`runningSince`; pauses under a minute belong to the stretch) |
| `kind-restart` | Heute, under the quick add | from 20:00, a quest of today is still open |

Heute's moments: `TodayHints.vue` (one clock wakes it at 20:00). The
Dailies pick the first shown card per hint (`dailyHintPlaces`, after the
filter). The stopwatch moment: `useLongStretch` (one timeout, no polling).

## State

Server, per person: the switch and the hints tapped away.

```ts
// composables/useHints.ts
type HintsState =
  | { kind: "loading" }        // no hint shows
  | { kind: "unavailable" }    // the read failed: no hint shows, Einstellungen says it
  | {
      kind: "ready";
      enabled: boolean;                    // "Hinweise zeigen"
      acknowledged: ReadonlySet<HintId>;   // "Verstanden", for good
      writing: ReadonlySet<HintId>;        // a write on its way for this hint
    };
```

A hint is shown when the state is `ready`, `enabled`, it is not in
`acknowledged`, its moment came on the screen and the screen picks it. The
store reads once, again after every data change (also another device's,
through live sync), and every write bumps a revision: a read that started
before a write never lands after it. "Verstanden" waits for the server
(the button is busy meanwhile); a failure keeps the hint with the sentence
"Das ließ sich gerade nicht speichern. Versuch es gleich noch einmal." The
store lives in `HintsProvider`, inside the per-user part of `App.vue`, so
another sign-in starts with a store of its own.

## Data

- `hint_settings (userId PK, enabled default true)`; no row means on.
- `hint_acknowledgements (userId, hintId varchar(40), acknowledgedAt)`,
  primary key both. Writing it twice keeps the first (`ON CONFLICT DO
  NOTHING`).
- Both reference `users` with `ON DELETE CASCADE` (migration
  `1798600000000-Hints`). The ids are checked in the app
  (`backend/src/hints/hint-ids.ts`), not by the database, so a new hint
  needs no migration.

## API

Protected, like every endpoint; every query names the signed-in person.
Each answers `HintsResponse { enabled, acknowledged: HintId[] }`
(catalog order).

| Route | Body | |
|---|---|---|
| `GET /hints` | – | |
| `PUT /hint-settings` | `{ enabled: boolean }` | 400 without it |
| `PUT /hints/:id/acknowledgement` | – | "Verstanden"; idempotent; 400 "Diesen Hinweis gibt es nicht." for an unknown id |
| `DELETE /hints/:id/acknowledgement` | – | "Wieder zeigen"; idempotent |

Writes run under the user lock (`UserUnitOfWork.run`). The stopwatch's
`TimerResponse.timer` carries `runningSince` (start of the running
stretch, null while paused) for `micro-break`.

## Einstellungen

`HintSettings.vue` (`#/einstellungen?abschnitt=hinweise`): the switch
"Hinweise zeigen", then "Alle Hinweise": every hint of the catalog
(`PLACED_HINTS`, all twelve in rank, `effort-goal` as "Einstellungen ›
Arbeitsziel, beim Festlegen"), per hint its sentence, where it stands, "Gesehen" (tapped "Verstanden") or "Noch nicht", "Warum?" with
reason and sources, and for a seen one "Wieder zeigen".

## Offen

Thresholds chosen for the product, not given by the research; change them
in `utils/hints.ts`:

- **Voller Tag** (`planning-buffer`): open Soll ≥ minutes until 22:00
  (`DAY_END_MINUTES`), or 8 open quests (`FULL_DAY_QUESTS`); only before
  20:00, so it never meets `kind-restart`.
- **Lange am Stück** (`micro-break`): 75 minutes (`LONG_STRETCH_MINUTES`),
  the middle of the catalog's 60–90.
- **Abend** (`kind-restart`): 20:00 (`EVENING_MINUTES`), the default time
  of Das Beste des Tages; not tied to that setting.
- **Mehrmals offen** (`obstacle-plan`): 3 missed runs in 7 days
  (`OBSTACLE_MISSES`).
- **Gerade gerissen** (`missed-day`): the last decided run missed within 7
  days; on the Dailies only, since Heute's read carries no recent days.
- **Monatsanfang** (`fresh-start`): only the 1st, not Mondays.
- **Quest ohne Termin** (`fixed-time`): shown when a day is taken away,
  not when a quest is created without one (the Questlog's normal case).
- **Arbeitsziel** (`effort-goal`): on the first step into the goal, not
  only for someone who never had one; a goal set before the hint came gets
  it the next time it is changed. Not on Heute's goal line: that reads a
  goal, it does not set one.

## Tests

- Backend e2e: `test/hints.e2e-spec.ts` (session, idempotent "Verstanden",
  "Wieder zeigen", the switch, unknown ids, people kept apart).
- Contract: `HintsResponse`, `SaveHintSettingsDto` and the id list in
  `test/contract.check.ts`.
- Frontend unit: `utils/hints.spec.ts` (rank, one per screen, sticky,
  spent, off, tapped away, every moment, texts word for word),
  `composables/useHints.spec.ts` (store, stale reads, write failure,
  screens, `HintNote`), `components/CelebrationSettings.spec.ts`
  (`effort-goal`: waits for the focus, stands below the button, stays away
  once understood).
- Playwright: `e2e/hints.spec.ts` (shown, "Warum?", "Verstanden", gone
  after reload, Einstellungen "Wieder zeigen"; evening on Heute and the
  switch; the work goal in Einstellungen). Every other spec runs with hints off (fixture option `hints`).
