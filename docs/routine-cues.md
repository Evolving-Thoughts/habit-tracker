# Routine cues: "Wann?" for a Daily (Auslöser)

A Daily can say *when* it happens as a situation instead of a clock time:
right after another Daily ("nach Zähneputzen") or in the person's own words
("nach dem Frühstück"). Behaviour tied to something already done every day
keeps going after reminders stop; the app only repeats the sentence and puts
chained Dailies one after the other. No new notification.

The UI never says "Anker" or "Auslöser": the editor field is "Wann?", a card
says "nach …". In code it is the **cue** (`cueHabitId`, `cueText`), because
"anchor" already names timed items in the order of the day
(docs/day-order.md).

## Model

- `habits.cueHabitId` (integer like `habits.id`, null): the Daily this one
  follows. Foreign key `FK_habits_cue_habit` to `habits` (ON DELETE SET
  NULL, a safety net for hard deletes; Dailies are deleted softly), of the
  same user.
- `habits.cueText` (varchar(80), null, trimmed, never empty): the
  person's own words, stored as typed ("nach dem Frühstück",
  "wenn ich heimkomme"); the UI shows it as it is.
- A Daily has **at most one** of `timeOfDay`, `cueHabitId`, `cueText`
  (database check `CHK_habits_one_when`). Setting one through the API
  clears the other two; sending two with a value at once is refused (400).
- No cycles: a Daily cannot follow itself or a Daily that (through a chain)
  follows it. The server answers 400 "Dieses Daily hängt schon hinter
  „…“." where „…“ is the Daily being edited: the chosen Daily already
  hangs behind it, directly or through a chain. Chains (Zähneputzen → Dehnen → Tagesplan) are fine, and several
  Dailies may follow the same one.
- The cue Daily must be one of the user's Dailies that is not deleted
  (else 400 "Dieses Daily gibt es nicht."). A paused one may be chosen.
- **Deleting** the cue Daily turns every follower's `cueHabitId` into
  `cueText` "nach <title of the deleted Daily>" in the same transaction, so
  nothing is lost (cut to 80 characters with "…" for a very long title; the confirmation names the same cut words, `keptCueLines`). The delete confirmation names it: "„Dehnen“ behält „nach
  Zähneputzen“ als eigene Worte." (one line per follower, at most three, then
  "und N weitere").
- Pausing the cue Daily changes nothing stored.

## Order of the day

A habit run whose Daily has a `cueHabitId` and that was **never sorted**
(`dayPosition` null) stands **right after the run of its cue Daily on the
same day**, after earlier followers of that cue in their own order (a chain
follows on: Zähneputzen, Dehnen, Tagesplan). This is part of the one sorting
rule (`backend/src/day-planner/day-order.ts` and the frontend's
`utils/day-order.ts` where Heute merges items), not a per-view rule.

- No run of the cue Daily that day (not due, paused, done another day,
  deleted): the follower behaves like an untimed item (the end of the day).
- A follower that was sorted by hand keeps its stored place.
- `cueText` orders nothing.
- The rule sorts the items it is given: where a view sorts open and done
  runs apart (the Plan's columns, the Kalender's planned list), a follower
  whose cue run is already done that day stands at the end of the open
  ones. Heute sorts the whole day at once, so there it stays where the
  done cue run stood.
- The frontend needs no mirror: Heute takes the server's order, and its
  local re-sorts (`anchoredOrder`) only run after a drag, when every row
  gets a place.
- On an unsorted day the focus card (`currentItem`) passes over a follower whose cue Daily still has an open run today (`waitsForCue`): the cue comes first, even when its time is past.
- A follower is not an anchor: it can be dragged anywhere, and the cue run
  can be dragged without taking its followers along (they keep their stored
  places once the day is sorted).

## After ticking the cue (Heute)

When a run is completed in Heute and an open run of a follower is due today:

- The follower becomes the focus card ("Gerade dran"): Heute stores the
  order so that it is the first open item (the same store call as dragging).
  Exception: while a stopwatch runs or is paused on something else, the
  order stays and only the toast names the follower.
- The undo toast says "„Zähneputzen“ erledigt · Als Nächstes: Dehnen" (the
  first open follower in the order of the day). "Rückgängig" reopens the run
  and gives every place of the day back exactly as it stood: a day that was
  never sorted is never sorted again, so its appointments take the focus at
  their time as before (`PUT /day-planner/places`, below). Only that one
  step goes back: if the day was sorted while the toast showed, the run
  reopens and the person's order stays (`bringUpUndone`).
- Only in the app, no notification. Other views (Plan, Kalender, Dailies)
  show the usual toast.
- In code: `routineFollowUp` in `utils/day-move.ts` is the one rule: the
  follower (`nextInRoutine` in `utils/routine-cue.ts`), the bring-up as an
  order change (`todayDrop` onto the focus card's place), null while the
  agenda's `timed` (the stopwatch's open card, `arrangeToday`) is another
  card, and the places as they stood (`before`). `TodayView` gives an open
  run's row call a `next` (the toast line is built once, `doneLabel` in
  `useTicks`) and a `ticked` hook (`routineStep`) that runs the bring-up
  and its undo (`restoredPlaces`) through `useOrderChanges`, shown at once
  and taken back on failure.

## UI

- **Editor** (Neues Daily and Daily bearbeiten): the field "Uhrzeit ·
  optional" becomes "Wann? · optional" (`WhenField`, shared by both forms),
  a segment choice of pressed buttons (`aria-pressed` in a named group)
  Uhrzeit · Nach Daily · Eigene Worte, nothing chosen by default for a new
  Daily. Below it, depending on the choice: the time input; an Auswahlfeld
  "Nach welchem Daily?" with the active Dailies, without this one and without
  those that follow it (directly or through a chain), and the hint "In Heute
  steht „<title>“ direkt dahinter. An Tagen ohne „<cue>“ steht es am Ende.";
  or a text input "Wonach?" (placeholder "nach dem Frühstück", max 80) with
  three tappable suggestions: "nach dem Aufstehen", "nach dem Mittagessen",
  "wenn ich heimkomme". Switching the choice keeps the other values in the
  form (switching back finds them again); only the chosen kind is sent.
  Tapping the pressed segment again clears all (no "Keins" option: three
  segments already fill a phone's width). The editor sends only what
  changed: the new value and null for the one it replaces
  (`utils/routine-cue.ts` holds the field's rules).
- **Cards** (Heute, other days, forecast runs, Plan, Kalender lists, Fokus,
  Dailies): the meta line says "nach Zähneputzen" (a habit cue: "nach " +
  its title; a text cue: the text) in ink 600 right after "Daily", where a
  timed Daily shows its time; where no "Daily" leads (Fokus, Dailies, the
  Kalender's done rows) it comes first. Long own words end in an ellipsis.
  One place decides this: `utils/card-facts.ts`.
- **Chain line in Heute and its other days:** a run (stored or forecast)
  that stands directly after its cue run (or
  after another follower of the same chain) gets a 2px line in strong line
  ink at its left that reaches the row above (the focus card too), in
  addition to the words, never colour alone (`chainLinks` in
  `utils/routine-cue.ts`, read over a day's rows by `chainIndents` there,
  drawn by `DayRows.vue`). Below 40rem the row is a shallow indent with the
  line near the left edge; from 40rem it is indented under the cue's ring.
  A quest of a Questreihe right after its parent quest (or after another
  quest below it) hangs the same way (`seriesLinks`; the day entry carries
  `parentId`).
- **Delete confirmation** (card menu and editor): `KeptCueNote` names the
  followers from the habit's `followers`; the card's dialog loads the habit
  for them.

## API

- `POST /habits`, `PATCH /habits/:id`: optional `cueHabitId` (integer or
  null) and `cueText` (string or null). Sending one of `timeOfDay`,
  `cueHabitId`, `cueText` with a value clears the other two.
- Habit responses add `cueHabitId`, `cueText`, `cueHabit: { id, title } |
  null` and `followers: { id, title }[]` (the Dailies following this one,
  for the delete confirmation; there is no deletion preview for Dailies),
  read with the rest of a Daily's standing (`HabitStandings` in
  `habits/habit-standing.ts`). Day-planner items for habit runs carry the same `cue` facts the
  cards need: `cue: { kind: 'habit', habitId, title } | { kind: 'text',
  text } | null`: Heute's items, the Plan's habit entries (stored, forecast
  and resolved runs) and the Kalender's runs (`days[].items` and
  `days[].planned`, null for a quest). They come through the one labeller
  `day-planner/agenda-context.ts`, carried on each run of the day entries
  (`readDayEntries`), which also sorts the followers; the pure rules live
  in `habits/cue.ts`.
- Changing a Daily's cue clears `dayPosition` of its open runs, like a new
  time does (docs/day-order.md), so they join their new place.
- `PUT /day-planner/places` with `{ places: [{ type: "todo" | "habit" |
  "event", id, dayPosition: number | null }] }` gives places back exactly
  as they stood, null for never sorted (`restoreDayPlaces` in
  `day-planner/day-entries.ts`, beside `storeDayOrder`): Heute's undo of
  the order it stored after a tick. All items must be the caller's own
  (404, nothing written); it runs in the per-user unit of work.
