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
  nothing is lost (cut to 80 characters with "…" for a very long title). The delete confirmation names it: "„Dehnen“ behält „nach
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
- A follower is not an anchor: it can be dragged anywhere, and the cue run
  can be dragged without taking its followers along (they keep their stored
  places once the day is sorted).

## After ticking the cue (Heute)

When a run is completed in Heute and an open run of a follower is due today:

- The follower becomes the focus card ("Gerade dran"): Heute stores the
  order so that it is the first open item (the same store call as dragging).
  Exception, the Turn Rule: while a stopwatch runs or is paused on something
  else, the focus card stays there and only the toast names the follower.
- The undo toast says "„Zähneputzen“ erledigt · Als Nächstes: Dehnen" (the
  first open follower in the order of the day). "Rückgängig" reopens the run
  and restores the previous order.
- Only in the app, no notification. Other views (Plan, Kalender, Dailies)
  show the usual toast.

## UI

- **Editor** (Neues Daily and Daily bearbeiten): the field "Uhrzeit ·
  optional" becomes "Wann? · optional", a segment choice (radio group)
  Uhrzeit · Nach Daily · Eigene Worte, nothing chosen by default for a new
  Daily. Below it, depending on the choice: the time input; an Auswahlfeld
  "Nach welchem Daily?" with the active Dailies, without this one and without
  those that follow it (directly or through a chain), and the hint "In Heute
  steht „<title>“ direkt dahinter. An Tagen ohne „<cue>“ steht es am Ende.";
  or a text input "Wonach?" (placeholder "nach dem Frühstück", max 80) with
  three tappable suggestions: "nach dem Aufstehen", "nach dem Mittagessen",
  "wenn ich heimkomme". Switching the choice clears the other values.
  Choosing the selected segment again (or a "Keins" option) clears all.
- **Cards** (Heute, other days, forecast runs, Plan, Kalender lists, Fokus,
  Dailies): the meta line says "nach Zähneputzen" (a habit cue: "nach " +
  its title; a text cue: the text) in ink 600 right after "Daily", where a
  timed Daily shows its time. One place decides this: `utils/card-facts.ts`.
- **Chain line in Heute:** a run that stands directly after its cue run (or
  after another follower of the same chain) gets a 2px line in strong line
  ink at its left, indented under the cue's ring, in addition to the words,
  never colour alone.

## API

- `POST /habits`, `PATCH /habits/:id`: optional `cueHabitId` (uuid or
  null) and `cueText` (string or null). Sending one of `timeOfDay`,
  `cueHabitId`, `cueText` with a value clears the other two.
- Habit responses add `cueHabitId`, `cueText`, `cueHabit: { id, title } |
  null` and `followers: { id, title }[]` (the Dailies following this one,
  for the delete confirmation; there is no deletion preview for Dailies). Day-planner items for habit runs carry the same `cue` facts the
  cards need: `cue: { kind: 'habit', habitId, title } | { kind: 'text',
  text } | null`: Heute's items, the Plan's habit entries (stored, forecast
  and resolved runs) and the Kalender's runs (`days[].items` and
  `days[].planned`, null for a quest). They come through the one labeller
  `day-planner/agenda-context.ts`; the pure rules live in `habits/cue.ts`.
- Changing a Daily's cue clears `dayPosition` of its open runs, like a new
  time does (docs/day-order.md), so they join their new place.
