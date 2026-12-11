# Planning a day: its day, an order, and appointments

## Model

Planning works by day and order, not by clock time.

- A planned todo has **its day** (`todos.scheduledDate`, a calendar day in
  Europe/Berlin). Without one it is in the backlog (the Questlog).
- Only an **appointment** also has a time (`todos.timeOfDay`, `HH:mm`). There is
  no separate "fixed" flag: fixed means "has a time". A database check keeps a
  time from existing without a day.
- Everything else on a day is worked through in **the order of the day**
  (`dayPosition` on `todos` and `habit_occurrences`). Todos and habit
  occurrences share one order.

`backend/src/todos/todo-agenda.ts` stays the one definition of planned,
overdue, completed-on-a-day and backlog; `backend/src/day-planner/day-order.ts`
is the one sorting rule:

1. Earlier day first (carried-over items).
2. Within a day one sequence by `dayPosition` (`sortInDay`); what was never
   sorted comes last, oldest first, so a new item joins at the end.
3. Appointments and timed habits are **anchors** in that sequence: they
   stand at their stored place, so an item can be sorted between two of
   them, but among each other they always follow the clock (one stored
   before an earlier one moves down to it). One never sorted stands right
   after the appointment before it on the clock, or at the head of the day.
   Any change of a todo's time resets its place: a new time anchors it
   anew right after the appointment before it on the clock, a cleared time
   sends it to the end of its day. A daily's new time does the same for its
   open runs (`HabitsService.update` clears their `dayPosition`). Migration
   `1796200000000-AnchoredAppointments` cleared the places timed todos
   carried from before, when they meant nothing; habit runs kept theirs.
4. A run of a Daily that follows another (its cue) and was never sorted
   stands right after that Daily's run of the day; see
   [routine-cues.md](routine-cues.md) › Order of the day.

The time-based replanner ("Neu planen"), the day-end setting and the per-calendar
"blocks planning" switch are gone: there are no time slots to redistribute.

## Rules

- Moving a todo to another day (PATCH `scheduledDate`, `POST /todos/:id/reschedule`,
  or an edit in Google) resets `dayPosition`: a todo without a time joins
  the new day at the end, an appointment stands right after the appointment
  before it on the clock.
- Putting a todo back into the backlog (`scheduledDate: null`) also drops its
  time and puts it at the end of the Questlog's order (below). Clearing only
  the time turns an appointment into a todo of its day, at the end of it.
- An appointment only moves with `confirmFixed`, as before, and keeps its time.
- Completing or skipping does not touch positions.
- Leaving a day of today or earlier for a later one counts the quest as
  put off once; completing or going back to the Questlog clears the count
  (`todos/postpone-count.ts`, see [postponed-quests.md](postponed-quests.md),
  which also has the question every move asks first).
- One module applies these rules to a todo: `saveQuest` in
  `backend/src/todos/quest-commands.ts` (day, time, completion; it ends the
  stopwatch of a completed quest in the same transaction). `TodosService`
  and the Google sync both go through it, also when the sync takes over a new
  event of the own calendar as an appointment. The database checks what
  follows from completion: done exactly with a `completedAt`, never "Geblockt"
  and without a count of put-off days (`CHK_todos_*`). Daily runs move and change status
  through `HabitSchedulingService.moveRun` / `changeStatus`, which open the
  run (`openRun`: the user lock, its habit's runs brought up to now), ask
  `runRefusal` (`habits/scheduling/run-actionability.ts`) whether it may be
  acted on and end a resolved run's stopwatch; the Google sync moves runs
  through `moveRun` too.

## Tageseinträge Stand jetzt

`backend/src/day-planner/day-entries.ts` is the one answer to "what stands
on these days, as of now": `readDayEntries(manager, userId, now, scope)`
with the days, whether what is overdue and what is done count, and which
kinds. It decides

- which entries stand on which day: open quests on their day (overdue ones
  on today), done ones on the day they were done; the open runs of the
  habit forecast (stored where they exist, forecast where they do not yet),
  a completed run on the day it was done, a skipped one on its due day;
  Google events on every day they occupy (at 00:00 on a day they began
  before);
- every flag: `timerEligible` (`stopwatchRefusal` in
  `timers/stopwatch-target.ts`: a quest while open, a run by `runRefusal`,
  a forecast never), `postponed`, `moveUntil`, the
  labels (`agenda-context.ts`) and the Daily's standing
  (`habits/habit-standing.ts`: series and the Monats-Challenge marker, only
  within the challenge's month);
- the order of each day (`sortInDay`), forecast runs at their places
  (`habit_forecast_places`).

One pure serializer puts an entry on the wire, `dayEntryDto` in
`day-planner/entry-wire.ts` (shape in `dto/day-entry.dto.ts`): every fact
a card shows, flags and labels included. The Plan
(`GET /day-planner/plan`) sends it as it is; Heute
(`GET /day-planner/today`) adds the goal and today's worked minutes
(`todayItems`, also pure); the Kalender's planned rows (`GET /history` ›
`days[].planned`) take its facts under their own names (`id`, `date`, a
run's slot day as `scheduledDate`). It only reads, so Heute and the Plan call it inside
`answerAsOfNow` (today's runs stored) and the Kalender in its read-only
snapshot (the forecast stands in for runs not stored yet). The same module
stores a day's order (`storeDayOrder`, below), so reading and writing
places live together.

## API

- `CreateTodoDto` / `UpdateTodoDto`: `scheduledDate` (`YYYY-MM-DD` or null) and
  `timeOfDay` (`HH:mm` or null) replace `scheduledAt` and `isFixed`.
- `TodoResponseDto`, day planner and history items carry `scheduledDate` and
  `timeOfDay`. Day planner items also carry `campaign: { id, title } | null`,
  the topmost todo above the item (see `todo-ancestry.ts`). Heute and the Kalender label their
  entries (category, effective reason, campaign) through one module,
  `day-planner/agenda-context.ts`.
- `PUT /day-planner/order` with `{ items: [{ type: "todo" | "habit", id }] }`
  stores an order (`storeDayOrder` in `day-entries.ts`): each item takes its
  index as position. A habit's `id` is its
  occurrence id. All items must be the caller's own (Google events too, see
  below), otherwise 404 and nothing is written. It runs in the per-user unit of work. It orders any day, not only
  today: a position only counts among the items of the day an item is on. The
  Plan (`week-plan.md`) sorts every day of its board through it.
- `PUT /day-planner/places` gives places back as they stood, never sorted
  included (`restoreDayPlaces`): Heute's undo after a routine's cue; see
  routine-cues.md › API.
- `GET /day-planner/plan?from=<day>&days=<1–31>` answers the Plan's days in
  this order, with what is overdue apart; see `week-plan.md`.
- `PUT /todos/backlog/order` with `{ ids: number[] }` stores the Questlog's
  order (below).
- `PUT /day-planner/events/:id/done` with `{ done: boolean }` ticks a Google
  event off in the app or opens it again (below, Google-Termine abhaken).

## The Questlog's order

The backlog keeps an order of its own: `todos.backlogPosition` (nullable
integer, migration `1795800000000-BacklogOrder`, which numbers every todo
without a day by creation). A todo that enters the backlog, by being created
without a day or by losing its day, takes the place after the last one
(`nextBacklogPosition` in `todos/quest-commands.ts`); one that gets a day
loses its place, also when the day comes from Google.
`POST /todos` without a day takes `backlogPlace: 'top' | 'bottom'`
(default `bottom`): `top` puts the new quest before the first one
(`firstBacklogPosition`, the lowest position minus one, so positions may
go below zero), in the same transaction as the insert. The quick add of the
Questlog view and of the Plan's Questlog column sends it from the shared
↑ / ↓ choice; with a day the field is ignored.
`backlogTodos` lists by `backlogPosition` (nulls last), then creation, so
the Questlog view and the Plan's Questlog column show the same order. A todo
the Google sync puts back into the backlog has no place yet and follows.

`PUT /todos/backlog/order` takes ids of the caller's Questlog (the workable
backlog of `backlogTodos`) and stores them first, in that order, followed by
the rest of the Questlog in the order it had; every id must be in the
caller's Questlog and appear once (404 / 400, nothing is written). It runs
in the per-user unit of work. The Questlog view sorts by dragging the whole
card (`useSortable`, a finger after a long press) and by "Nach oben" /
"Nach unten" in each card's menu, the focus staying on its menu button; the
new order shows at once and a failed write takes it back.

Sorted by campaign: once at least one open quest has a `campaign`, the
Questlog view and the Plan's Questlog column show it in groups
(`utils/questlog-groups.ts`). Each campaign is a group, ordered by where its
highest quest stands in the stored order; quests without one form „Ohne
Kampagne“, always last; within a group the stored order stays. Without any
campaign the list stays flat. A quest only moves within its group: each
group is a list of its own (`SortableList.vue`), a card dropped into
another group's list goes to the nearest edge of its own group, and "Nach
oben" / "Nach unten" end at the group's edges (`questlogMove`,
`questlogStep` in `utils/day-move.ts`). A quest from a day dropped into the
column joins its own group the same way; a campaign new to the column lands
where it was dropped, between groups and above „Ohne Kampagne“. Every move
writes the whole Questlog in grouped order, so the stored order becomes
grouped by the first sort. Each group's head folds it (shared by both
places and kept on the device under `questlog:folded-groups`,
`useCampaignFolds`); a folded group's quests are not drawn. The done list
„N erledigt“ is never grouped.

## Google Calendar

Of the plan, only appointments are written to the app's own Google calendar.
A todo that loses its time loses its event; an event deleted in Google puts the
todo back into the backlog. A new event in the app's calendar becomes an
appointment with the event's Berlin day and time.

An edit in Google that moves an appointment goes through `saveQuest` like a
move in the app, but on purpose without the checks of
`POST /todos/:id/reschedule` (past day, `confirmFixed`, open stopwatch):
Google already shows the new time, so it wins as `PATCH /todos/:id` does.
A completed quest is left alone. An edit that moves a daily run is taken
only where `POST /habit-occurrences/:id/reschedule` would take it
(`moveRun`: an open run of the active version of an active habit, within
its window, no open stopwatch); otherwise the run stays and the next sync
writes the event back to it. Finished work also goes out,
export only, as Logbuch events (see `logbook.md`).

These decisions (what an event asks for here, who wins a conflict, which
quests, runs and stretches get, keep or lose an event, the 60 days synced,
how the copy of the read calendars follows Google) are pure functions in
`backend/src/calendar/calendar-sync-rules.ts`; `CalendarSyncService` loads,
locks, calls Google and stores the links. Every write of a sync runs under
the user lock (`UserUnitOfWork.run`): the incoming phase in one
transaction, and after each request to Google a short one that stores what
came back; no lock is held while Google answers.

Events of the person's other calendars are kept as one row per event in
`external_events`, keyed by user, calendar and the event's Google id
(unique index `UQ_external_events_event`). A sync updates a row in place
while its event exists (title, start, end), adds a row for a new event and
deletes the rows whose event it no longer reads: deleted or cancelled in
Google, past the 31 days back it reads, or in a calendar no longer read
(`externalChanges`). So an event keeps its id across syncs, and its place
and its tick live on the row; a sync never writes them.

## Frontend

- `PlanFields.vue`: the day (with "Heute" / "Morgen"); `AppointmentFields.vue`:
  the optional fixed time behind the disclosure "Termin (feste Uhrzeit)", open
  when the quest has one, cleared when the day goes. Every quest form uses
  both; `utils/todo-input.ts` validates them.
- `utils/day-entry.ts`: one entry on a day (a quest, a stored run, a
  forecast run or a Google event) with one key (`entryKey`) and one name
  in a day's order (`orderRef`), whichever read it came from. Heute's and
  the Plan's reads share one wire entry (`types/day-entry.ts`) and one
  adapter (`wireEntry`; `todayRead` adds Heute's events on Berlin's clock,
  the challenge and the worked time, `planRead` the Plan's days), the
  Kalender's planned rows theirs (`historyEntry`). The adapters only
  rename: the stopwatch flag, labels and series come from the server. It also
  holds the window rule of a run (`withinWindow`), the drag data every
  dragged card carries (`dragData`, read back by `dragOf`) and a Google
  event's tick shown at once (`withEventDone`). The row rules read an
  entry through `entryRow`.
- `utils/day-move.ts` owns every change to an order, one engine for
  Heute, its other days, the Plan, the Questlog, the quick add and the
  Fokus-Modus: a place in the day held on the clock (`placedAt`), a step
  (`stepNeighbour`), the status line (`placeLine`, `movedLine`), a drop on
  a day pill (`pillDrop`), the board's moves (`planMove`, `boardStep`,
  below in `week-plan.md`), Heute's drag and step (`todayDrop`,
  `todayStep`), what follows a ticked cue and its undo
  (`routineFollowUp`, `restoredPlaces`; routine-cues.md), "Nicht jetzt"
  (`postponedToEnd`), a quick add on top
  (`insertedOnTop`: an appointment stays where the clock anchors it) and
  the Questlog's own order (`backlogMove`, `backlogStep`, shared with the
  Plan's column). Every change answers alike (`OrderOutcome`): what to
  show at once, its writes in order, the status line and the error text,
  or a refusal with its reason, or nothing. Heute's own rules come as
  input (`TodayDay`): the focus card and the evening's challenge run sort
  by what is on screen, a step passes over events and that run.
- `composables/useOrderChanges.ts` applies a change the one way: it shows
  it at once with its status line, sends its writes (`sendOrderWrites`),
  takes it back on failure (a change of several writes also reloads, it
  may have landed in part), says a refusal in sight, asks first before an
  often postponed quest moves on, and after a step by key keeps the focus
  on the moved row. Every view that sorts uses it; the board's lists drag
  through `useBoardList` (the list names its day or the Questlog column
  itself, `boardDrop` reads it back).
- `utils/today-agenda.ts` arranges Heute on today's entries
  (`arrangeToday` over `todayRead`), for Heute and the Fokus-Modus; the
  other days read theirs from the Plan (`planRead`), and both count a day
  by `tallyOfEntries`. Both hand it the stopwatch's card (`timedKey`,
  `timed`). The order is the person's: the focus is what is due (`due`,
  `currentItem`), and a card of today whose stopwatch runs or is paused
  keeps its place, so it can be dragged down and stays there. Only a
  carried-over card the stopwatch is on, which has no place today, becomes
  the focus. Starting a stopwatch on a card in Heute brings it up once
  (`startedOnTop` in `day-move.ts`, stored like a drag; only this device's
  own start while Heute is shown, not a pause, resume or a stopwatch read
  from another device). The Fokus-Modus shows the stopwatch's card
  (`timed`), else the focus, and names a due appointment the stopwatch
  keeps out of view. `currentItem` is the one rule for
  what is up now, shared by Heute's focus card and the Fokus-Modus. Once the
  day has a saved order (an open item carries a `dayPosition`), its first
  open item in that order is the focus, an appointment too, even one that
  has not started yet. Before the day is sorted the clock decides: an
  appointment (a todo or habit with a time) from its start until its end, the
  start plus its planned duration or `DEFAULT_APPOINTMENT_MINUTES` (30) without
  one; when several overlap, the one that began last. Otherwise the first
  item without a time in the order. Every other appointment sits in Heute's
  list with its time, anchored in the order of the day (`list`, the server's
  order, with the calendar's events at their places among them, see
  "Google-Termine in der Reihenfolge" below). When nothing is up (only appointments are left, none running, and
  the day was never sorted) Heute says "In der Reihenfolge ist nichts mehr
  offen." and names the next appointment. One that is over and
  still open (`past`) asks quietly "Vorbei – erledigt?" in one line below
  its meta; the ring answers it, and "Anderer Tag …" leads its menu
  (`rowMenu` with `past`). A row with its time in the time column
  leaves "Termin" out of its meta line; the column says it. `nextChangeAt` names the next minute at which this can
  change (a start, an end), and `composables/useDayClock.ts` sets one
  timeout for exactly that minute instead of polling; it catches up when a
  hidden tab becomes visible again. From 64rem the day calendar
  (`DayCalendar.vue`, see `logbook.md`) stands beside the list and shows
  the events there too.
- The focus card always heads Heute's list. In the evening (from the
  Monats-Challenge's reminder time, 19:00 without one) today's open run of
  the challenge stands right below it, out of its stored place, until it is
  done or skipped, also one carried over from an earlier day
  (`eveningChallenge`; see `challenges.md` › Heute). The
  stored order is untouched; a drag of the run, or onto it, sorts by what
  is on screen like the focus card, and its menu has no "Nach unten" then.
- The Kalender lists a day's open entries in the same order: `GET /history`
  takes `days[].planned` from the day entries (below) like Heute and the
  Plan: carried-over first, then the stored order with the appointments
  anchored in it, forecast runs at the place they were sorted into, or,
  never sorted, untimed ones last by title and timed ones right after the
  appointment before them on the clock. See `history.md`.
- Heute sorts by drag and drop: the focus card and the rows after it are one
  list (`useSortable`, SortableJS). Quests, stored runs and appointments drag.
  Timed cards can cross flexible cards and stop at the adjacent appointment
  in clock order. Google events drag too, among the untimed cards, with
  their time fixed (below). Every write sends the whole day. A card passes another once the pointer crosses its
  middle (`swapThreshold` 0.5), so cards of different heights do not jump. A mouse lifts
  it after 6px, a finger only after a 300ms press (`delayOnTouchOnly`), so a
  swipe still scrolls and a short tap still opens the editor; the card's own
  controls never start a drag, except the title: it is the edit button for
  keyboards and screen readers, but a press on the words lifts the card like
  one anywhere else. Once a finger has held long enough, the card rises
  under it (`card-drag--held`: larger, shadow, outline) and the device buzzes
  briefly (`navigator.vibrate`, the app's `VIBRATE` permission), before the
  finger moves; a mouse gets no such sign, it drags as soon as it moves.
  The card under the finger (`.sortable-fallback`) has no transition: it
  follows the finger with every move instead of trailing behind it. The keyboard sorts with "Nach oben" and "Nach
  unten" in the card's menu; the focus stays on its menu button and a status
  line announces the new place. The new order shows at once and is
  confirmed, or taken back, by the reload after the write.
- Moving a single entry sits in its menu "Aktionen für …" (Morgen, Nächste
  Woche, "Anderer Tag …"; an appointment only "Termin verschieben …", where
  the move is confirmed; a past, still open one "Anderer Tag …" first). The quick days run the same step as D and W
  (`utils/row-actions.ts` `movesOf` decides which days apply; `useRowHost`
  performs the step and says "„X“ steht jetzt bei morgen." in the status line).
- `QuickAddQuest.vue`: type a title, press Enter, the quest is planned for
  today, at the end or at the head of the order. Two small toggles beside the
  field, ↑ "Oben einfügen" and ↓ "Unten einfügen" (`aria-pressed`), choose
  which; the choice holds per device for every quick add
  (`composables/useInsertPlace.ts`, `localStorage` `quickAdd:place`). The
  Plan puts one on top of every day.
- "Auf morgen" (the pill before ‹ › in the head) moves everything open to
  tomorrow after asking: today's entries in their order, then what is
  carried over ("Nachholen"); an appointment keeps its time. What cannot
  move stays, and the question names it with its reason
  (`utils/postpone.ts`): a run whose window ends today, an entry whose
  stopwatch runs. Google events are not part of it. It and "Alle heute
  einplanen" run as one batch (`composables/useBatch.ts`): both stay shut
  until the last card is written, and a failure stops the batch and says
  how far it got ("1 von 3 Einträgen steht jetzt bei heute."); the failed
  write names the reason.
- Creating: below 64rem the floating plus button (`CreateButton.vue`, a long
  press dictates); in the split layout from 64rem, where it would cover the
  rows' ▶, "Neue Quest" in the head opens the same dialog instead, as a
  pill on the ground (`btn--ground`), so the focus card's "Starten" stays
  the one primary action. N still focuses the quick add.
- An empty day says "Für heute ist nichts geplant." A brand-new account (no
  quest and no daily, asked with `GET /todos` and `GET /habits` only while
  the day is empty; a campaign is a quest) gets `TodayWelcome.vue`
  instead: Quest, Daily, Kampagne and Questlog in one sentence each, three
  starters that only fill in a title (a quest the quick add, a daily the
  "Neues Daily" dialog) and "Erste Quest anlegen" (below 64rem; beside the
  calendar "Neue Quest" in the head is that action). A failed question
  keeps the calm line.
- Heute stays alive while another view is shown: `App.vue` wraps the
  `RouterView` in `<KeepAlive include="TodayView">` (only Heute; the
  Fokus-Modus must unmount, its sound stops by design). Coming back from the
  Fokus-Modus or a tab puts the built page back instead of building it
  again, so the cards are there at once, with the pane (Liste · Logbuch),
  open "Nachholen", text in the quick add and the scroll place the router
  keeps. While hidden, Heute rests: `composables/useActive.ts`
  (`whileActive`) stops its data-change listener, day clocks (Heute, Das
  Beste, the day calendar's now line), keys (`useShortcutHandlers`), the
  plus button's scroll listener and the quick add's share of
  `useInsertPlace`; each starts again when Heute is shown. `useLoader`
  then loads quietly once (`onShownAgain`, no skeleton), Heute's data and
  the day calendar's, so a quest completed elsewhere is there after the
  reload; while shown, changes from other devices arrive live
  ([live-sync.md](live-sync.md)). Leaving ends what belongs to the view, as unmounting did: open
  dialogs close (their scroll lock with them), an open "…" menu and a
  Logbuch drag end, dictation in the quick add stops, the campaign
  question says no, a held undo goes through and old notices go.

### Andere Tage

‹ › in Heute's head leaf through the days; "Heute" beside them leads back.
The day lives only in the address (`#/heute?tag=YYYY-MM-DD`, replaced, not
pushed), so the tab bar always opens today. Another day
(`TodayOtherDay.vue`) reads the Plan's endpoint for that one day
(`GET /day-planner/plan?from=…&days=1`), so it follows the Plan's rules: a
past day lists what was done and skipped, a later day what is planned,
with the runs the schedule forecasts. Its entries are the Plan's read as
day entries (`utils/day-entry.ts` `planRead`) on Heute's cards: the same
rows (`DayRows.vue`, which draws every list of a day on Heute, today's
too, so a card feature such as the chain line reaches every day at once;
only the engine behind the rows differs), above them the relation
("Gestern", "Morgen", "in 3 Tagen") and the day counted as every view
counts one.

- A later day takes quests in its quick add, sorts its open quests and
  stored runs by dragging (the Plan's `planMove` in `utils/day-move.ts`,
  applied by `useOrderChanges`)
  and moves them with the quick moves of their menu.
- A card's menu is Heute's where it means something on another day
  (`rowMenu`, performed by `useRowHost` the same way, status line
  included): quick moves, "Anderer Tag …", Überspringen for a due run,
  Bearbeiten, "In Kampagne verschieben …", Löschen; not the order's steps,
  the Fokus-Modus or the stopwatch. Its dialogs are Heute's
  (`useRowDialogs`, handed down as `dialogs`), so Heute holds its reload
  while one is open, like the other day. Quests tick as on
  today (`useTicks`: the sound, the undo toast, the campaign question);
  runs only tick on their own day.
- Its Google events are entries of the Plan's day, at their places; on a
  later day they drag like on today (the Plan's `planMove`).
- A run the schedule only forecasts (an entry of kind `forecast`: no
  occurrence stored yet) shows as planned, not there: no ring, no fill, a dashed edge, here
  and in the Plan. See "Vorhergesagte Läufe" below.
- A past day shows its reflection and its best below the list.
- No focus card, no stopwatch, no "Nachholen", no "Alles Offene auf morgen" there:
  they belong to now. The Logbuch pane shows that day's calendar; on a day
  after today the pane is called "Termine", as the calendar calls itself
  there.
- A tap opens the same editor as on today.

### Vorhergesagte Läufe

A habit has one open run at a time (`UQ_habit_occurrences_pending`), so a
daily's run on a later day is not stored before its day; the Plan forecasts
it from the schedule. It still takes a place in that day's order:

- It drags within its day like a card (`data-forecast-id` from
  `dragData`, `boardDrop` kind `forecast`, `planMove`) and is written as
  `{ type: "forecast", id: habitId, date }` among the day's items
  (`PUT /day-planner/order`).
- `habit_forecast_places` (habit, day, position) keeps the place; the day
  entries sort the forecast by it, so the Plan and the Kalender show it
  there.
- When its day comes and the run is stored (`reconcile`), the run takes the
  place over as its `dayPosition`, and the habit's places up to today go.
- It never moves to another day: dropped there, or on "Heute" in the head,
  it stays and says so ("… ist erst eingeplant und bleibt an seinem Tag.").

### Ablegen auf "Auf morgen" und "Heute"

‹ › close Heute's head on every day, in the same place. Before them stands
one pill: on today "Auf morgen" (everything open after asking), on
another day "Heute" (back). The pill is a drop target (`data-day-drop`
with the day in `data-date`): a card dragged onto it and released there
moves to that day, without a question. The rule is `useSortable`'s `dropTarget`, shared by every list
that sorts by dragging: while a card is dragged the pointer is followed
(the drag layer lets it through), the target under it is marked
(`drop-target--over`), and on release the card goes back to its place in
the list and `onDrop` runs instead of `onMove`. Today and its other days
take the drop the same way: `composables/useDayDrop.ts` reads the card
(`dragOf`), asks `pillDrop` (`utils/day-move.ts`) and moves it.

- A quest moves at once, an appointment with its time (`confirmFixed`;
  the menu's "Termin verschieben …" still asks); a run takes only a day
  of its window (`withinWindow` in `utils/day-entry.ts`, the one rule of a
  run's window). A line above the list says where it went.
- What a target does not take does not light up but fades
  (`drop-target--refused`), and on release it says why (`onRefuse`,
  words in `utils/day-drop.ts`): a Google event and a forecast stay on
  their day, a run outside its window names where its window ends.

### Google-Termine abhaken

A Google event in Heute's list and on its other days has a ring. Ticked
off, it leaves the open list for "abgeschlossen" (crossed out), the day
calendar on the side keeps it, and it counts in no tally; the same ring
opens it again there. Only by hand: an event that is over is only shown
quieter.

- `external_events.doneAt` holds the tick, only the app's: nothing is
  written to Google. The row keeps it across syncs. The tick runs under the
  user lock, so a sync running meanwhile comes before or after it.
- `GET /day-planner/today` sends `done` per event; the Plan's entries say
  `status: "completed"` and stand among the day's done entries.
- The frontend shows the tick at once and writes it after
  (`useEventTick`, the same in Heute and on its other days); a failure
  takes it back. An event deleted in Google meanwhile answers 404, and the
  view loads the day again.

### Google-Termine in der Reihenfolge

Events from the person's other Google calendars are read only
(`calendar.events.readonly`); the app never writes there. Everywhere a day
is sorted (Heute, its other days, the Plan) they still stand in the order
of the day like an appointment: at their start on the clock among the
timed items, and between those wherever the person put them or the quests
around them. Their time and day never change.

- `external_events.dayPosition` holds the place, counted like the items'
  (`PUT /day-planner/order` takes `{ type: "event", id }` among the
  items). The row keeps it across syncs, also when the event moves in
  Google. An event deleted in Google meanwhile is not found: the write
  answers 404 like for any other item, and nothing is written.
- `GET /day-planner/plan` puts them among each day's entries
  (`type: "event"`, from the day entries), sorted by the one rule
  (`sortInDay`); one that began the day before stands at 00:00 there.
- `GET /day-planner/today` sends each event's `dayPosition`. Heute joins
  them into the server's order (`withAnchors` in `utils/day-order.ts`):
  on the clock among the timed items and, between them, before the first
  item stored after it; one never sorted right after the appointment
  before it, or at the head of the day.
- An event counts as a row: a card dropped right after it stays after it,
  and the event itself drags among the untimed cards, stopping at the
  appointments and events before and after it on the clock
  (`clockBoundIndex` in `placedAt`, `utils/day-move.ts`, which Heute's
  `todayDrop` and the Plan's `planMove` share). It opens no editor and
  counts in no tally. On Heute the keyboard's "Nach oben" / "Nach unten"
  step over events (`todayStep`); they have no menu.

## Migration

`1794960000000-DayOrder` adds the columns, converts existing rows (a fixed todo
keeps its Berlin wall clock as `timeOfDay`, a flexible one only its Berlin day)
and drops `scheduledAt`, `isFixed`, `users.dayEndMinutes`,
`external_calendars.blocksPlanning` and `external_events.busy`. The migration
test starts from the baseline schema with data and checks the conversion.

`1796700000000-EventPlaces` adds `external_events.eventId` and
`dayPosition`; rows from before get their id at the next sync.

`1797200000000-ExternalEventIdentity` makes the event's id the row's
identity: of rows with the same user, calendar and event id (possible while
every sync replaced the rows) the one with a tick, else with a place, else
the oldest stays and the others are deleted; then the unique index
`UQ_external_events_event` is created. Rows without an event id stay out of
the index and untouched; the next sync of their user deletes them. `down`
drops the index (deleted duplicates do not come back).
