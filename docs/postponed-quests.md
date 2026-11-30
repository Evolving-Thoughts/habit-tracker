# Often postponed quests

A quest that keeps moving to later counts how often, says so on its card
from the 3rd time, and the next move asks first whether it still matters.
The spec (docs/dranbleiben.md › 3) says why; this page is the rule as
built.

## Counting (`backend/src/todos/postpone-count.ts`)

A planned day counts at most once: the quest was planned for it, the day
is today or earlier, and it ended without the quest done, because the
quest moved to a later day (any route: the menu, D, "Anderer Tag …", a
drag, "Auf morgen", PATCH, the Google sync) or was left behind. Moving
from a later day to an even later one counts nothing; no day ended
without it.

`todos` keeps four columns (migration `1797400000000-PostponedQuests`):

| Column | Meaning |
|---|---|
| `postponedCount` | days counted and stored |
| `postponedSince` | the first planned day of the stretch |
| `postponedThrough` | the last day counted, so no day counts twice |
| `postponeAskedAt` | the count at which the question was last answered |

Counting happens in two places that agree, so nothing has to run at
midnight:

- **On write** (`afterMove`, called by `saveQuest` in
  `quest-commands.ts`): leaving a day of today or earlier for a later one
  stores that day as counted. Every move of a quest goes through
  `saveQuest`, so every route counts the same.
- **On read** (`postponedOf`): a quest still open on a day before today
  counts that day too, until a move stores it. Only the quest's current
  day can be uncounted, so `postponedThrough` keeps every day to one count.

Done (also when opened again later) and back in the Questlog (no day)
clear all four. A deleted quest is gone from every list; "Rückgängig"
after a delete brings it back with its count.

## What the server says

Every quest item that carries its day (`GET /day-planner/today`, the Plan's
`GET /day-planner/plan`, the Kalender's `days[].planned`, `TodoResponse`
and so the Questlog) has `postponed: { count, since, question } | null`:
`count` as of today, `since` its first planned day, `question` the count a
move to a later day would bring when that move should ask first (else
null). It asks when the move puts a quest due by today off for the 3rd
time or later, and, after an answer, again only three postponements
later (`asks`).

- `POST /todos/:id/postpone-answer` (204): the question was answered; it
  stores the count the move brings as `postponeAskedAt` and marks the
  first question as shown.
- `GET` / `PUT /postpone-settings` (`{ askOnPostpone }`): "Bei oft
  verschobenen Quests nachfragen" (default on) and `firstQuestionShown`.
  One row per person in `postpone_settings`, written on the first change.
- `POST /todos/:id/restore`: undoes a delete; the quest and every quest
  deleted with it (the same `deletedAt`) come back, their stopwatches do
  not. A quest below a deleted one cannot come back alone (409).
- `POST /timers` takes `targetMinutes`: a Soll for this stopwatch alone,
  so many minutes on top of what is logged; the quest's planned minutes
  stay. "Nur 5 Minuten" uses it.

## Frontend

- **The chip** (`utils/card-facts.ts`, `CardMeta`): from the 3rd time an
  open quest's meta line says "zum 3. Mal verschoben" with the Morgen icon,
  then "seit Mo., 23. Nov." (`utils/postpone-question.ts`). Calm ink, never
  a warning colour. On Heute, its other days, the Plan (there it replaces
  the plain "seit 20. Nov." of a quest left behind) and the Kalender.
- **The gate** (`composables/usePostponeQuestion.ts`): every move reaches
  the server through one of three doors, and each asks
  `askBeforePostpone(target, date)` first: `useTicks().move` (Heute's menu,
  D and W, the day pills, "Auf morgen"), `useOrderChanges().run` (the
  Plan's board, drag and keys, Heute's other days) and `MoveItemDialog` ("Anderer
  Tag …"). The row hands its `postponed` along through `entryRow` and
  `targetOf`; a move that cannot ask (`mayAskBeforePostpone`) goes on at
  once without waiting. The setting is read once and kept.
- **The question** (`components/PostponeQuestion.vue`, once in `App.vue`):
  step 1 "„Steuer sortieren“ zum 3. Mal verschieben?" / "Sie wartet seit
  Montag. Ist sie dir noch wichtig?" with "Ja, heute machen" (primary),
  "Später, zurück in den Questlog", "Nicht mehr wichtig, löschen" (undo in
  its own toast) and quiet "Trotzdem auf morgen" (or "Trotzdem auf
  Mo., 30. Nov." for another day); the very first question also "Nicht
  mehr nachfragen", which switches the setting off and moves on. Each of
  these stores the answer; closing the dialog keeps the quest where it was
  and stores none. Only "Ja, heute machen" leads to step 2: the quest is on
  today (one left behind is moved there), and "Was hat dich bisher
  abgehalten?" offers four reasons, one suggestion each: Zu groß → the
  first step as a sub-quest on today; Unklar → the quest's notes right
  there; Keine Lust → "Nur 5 Minuten", the stopwatch with a 5-minute Soll;
  Kam immer etwas dazwischen → a time today (it becomes an appointment).
  Quiet "Einfach auf heute legen" closes.
- "Auf morgen" asks for each such quest in turn; one kept by its answer
  stays, the rest move, and the line counts what moved.
- Einstellungen › Oft verschobene Quests: the switch
  (`PostponeSetting.vue`).
