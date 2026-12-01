# Monats-Challenge

One Daily held for one calendar month: per person and month at most one
challenge, a reference to a Daily plus the month. It is done only when every
run the Daily's own rhythm made due in the month was done; otherwise the
result is an honest percentage ("90 % geschafft (27 von 30)"), never a
warning. The code lives in `backend/src/month-challenges/`; the UI in
`MonthChallengeSection.vue`, `MonthChallengeDialog.vue` and
`PastChallenges.vue` (Dailies), `AdoptionQuestion.vue` (the question, on
Heute and on the card), `ChallengeMark.vue` (the rows' marker), today's run
in Heute's order (`TodayView.vue`, `DayRows.vue`, `PlannerItem.vue`, the evening place in
`utils/today-agenda.ts`) and the words in `utils/month-challenge.ts`.

## Data

- `month_challenges (id, userId, habitId, month, startDate, title,
  reminderMinutes, remindedOn, doneCount, dueCount, createdAt, endedAt)`,
  unique `(userId, month)`.
  - `month` is the first day of the month; `startDate` the first counted
    day: the day it was created in the running month, the month's first
    for one prepared for the next month.
  - `title` keeps the Daily's title when the challenge is created; the API
    shows the live title while the Daily exists and this one once it is
    gone.
  - `reminderMinutes`: minutes after midnight (Berlin) of the daily
    reminder, 0–1439, default 1140 (19:00); null for none. `remindedOn` is
    the Berlin day the reminder was last handled.
  - `doneCount`/`dueCount`: the frozen result, null while it can still
    change (a check holds both null or `0 <= doneCount <= dueCount`).
  - `endedAt`: when it was ended before the month was over, by hand or
    because its Daily was deleted.
  - `createdHabit`: the Daily was created together with the challenge
    (`POST /month-challenges` with `newHabit`); only then the closed
    challenge asks whether to keep it (see In den Alltag übernehmen).
  - `adoption`: the answer, `'kept'` or `'retired'` (a check allows only
    these); null while not given.
- `habits.retiredAt`: when a Daily created for a challenge was not taken
  over ("Nicht übernehmen"). Such a Daily is also paused (`isActive`
  false) and left out of every list.
- `userId` references `users` (`ON DELETE CASCADE`); `habitId` references
  `habits` (`ON DELETE SET NULL`). Dailies are deleted softly, so deleting
  one sets `habitId` to null itself (`closeChallengesOfHabit`, called from
  `HabitsService.remove`).
- Migration `1796500000000-MonthChallenges` creates the table and lets
  `push_deliveries` hold the reminder (see Reminder);
  `1797800000000-ChallengeAdoption` adds `createdHabit`, `adoption` and
  `habits.retiredAt` (existing challenges count as on a Daily of their own).

## Counting (`challenge-progress.ts`)

The window is `startDate` to the month's last day (to the day it ended, for
one ended early). The rhythm is the Daily's own, version by version, read
with the scheduler's rules (`isScheduledOn`, `slotStartsAt`, `expiresAt` in
`habits/scheduling/schedule-rules.ts`), so a schedule change within the
month counts both rhythms on their days.

**Fixed rhythms** (every day, every n days, fixed weekdays) count slot by
slot. Every slot in the window is one due run:

| Slot | Counts as |
|---|---|
| run `completed`, done by the window's last day | done |
| run `completed` only after the month | missed |
| run `skipped`, by hand ("Überspringen"), by the scheduler or by a pause | missed (strict: unlike the series, skipping does not excuse) |
| run `cancelled` (schedule change, already done today) | not due |
| run `pending` or no run stored yet, window still open | still possible |
| run `pending` or no run stored yet, window closed or month over | missed |

A slot without a stored run (the scheduler has not generated it yet, or the
Daily was paused) counts by the clock like an open run, so pausing does not
excuse a run either.

**Weekly targets** ("3× pro Woche") count week by week, Monday to Sunday,
cut to the window. A week asks for the target in proportion to the days of
it the window covers, rounded to the nearest whole run
(`weeklyDue = round(target × coveredDays / 7)`; a seventh never lands on a
half): a whole week asks for the full target, 3× a week asks for 0, 1, 1, 2,
2, 3, 3 runs over 1–7 covered days, and never more runs than days. Done runs
(by the day they were done, within the covered days) count up to that, so a
fourth run does not make up for another week. In a week still running, what
is left counts as still possible as far as there are days left for it (one
run a day, today only while today's run is not done yet); the rest is missed
already. Weeks that are over count what is left as missed.

The tally is `{ done, missed, remaining }`; `total = done + missed +
remaining` is every due run of the month. `percent` is `floor(done × 100 /
total)`, so 100 % means every run.

**While it runs** Heute and the Dailies say "Tag 12 · 11 von 12 geschafft ·
noch 18": the day of the challenge (1 on `startDate`), the done runs of the
decided ones (today's open run is not decided yet, so it is not among them)
and what can still be done, today's open run included. Before anything is
decided only "Tag 1 · noch 19".

**Closed** is a challenge whose month is over or that was ended; whether it
is to come, runs or is closed is said in one place, `challengePhase` in
`challenge-rules.ts` (`challengeStatus` and `isClosed` ask it; the two SQL
queries for the running challenge spell out its `running` case). Its result
is one answer, `challengeResult` in `challenge-store.ts`: the stored one,
else counted the way storing it would, `done` of `due = done + missed`
decided runs, counted as of the moment it closed (`closedAt`: when it was
ended, else midnight after the month), so the clock of the first read does
not change it. Every read of a closed challenge asks it (the overview, Heute's
question); `freezeResult`, the one write, stores it once in `doneCount` and
`dueCount`, so later changes to the Daily's runs no longer move it. A month that is over has nothing left; a challenge
ended early drops what was still possible when it ended (today's open run
counts neither way). Status:

- `upcoming`: prepared for next month;
- `running`;
- `succeeded`: month over and `doneCount = dueCount > 0` ("Geschafft");
- `finished`: month over below 100 % ("90 % geschafft (27 von 30)");
- `ended`: ended early by hand or by deleting its Daily ("Beendet am 14.
  Nov. · 1 von 2 geschafft").

**Today's run** (`challengeToday`): the open run that can be done today
(also one carried over into today, not one moved to a later day), else
`done` when a run was done today, else `none`. It asks the scheduler's rule
`runRefusal`, pause included: while the Daily is paused no run is open, so
`todayRun` is `none` (or `done`), `todayOccurrenceId` null and the reminder
stays away, while the tally counts on as above. It leaves out only the
version in force (a run of an earlier version still counts while its window
is open), since the Daily is not always brought up to now first.

## Heute

The challenge has no card of its own on Heute: today's run stands in the
order of the day like any other item, and the focus card always heads the
list. The run's meta line names the challenge in words right after "Daily":
"Monats-Challenge · Tag 2 · noch 4" (`runLine`, the progress as
`progressLine`), on the focus card too when the run is the focus, and on
the done row with the new count; a run carried over into today that is
today's run carries it in "Nachholen". Other runs of the Daily wear only
the marker.
The open run's "…" has "Zur Monats-Challenge", which goes to
`#/dailies?abschnitt=challenge`. Without a run today (a weekly target not
due today, say) Heute shows nothing about it.

**In the evening** (`arrangeToday` → `eveningChallenge`): from the
challenge's reminder time, or 19:00 (`CHALLENGE_EVENING_MINUTES`) without
one, Berlin time, today's open run (`todayOccurrenceId`) stands second,
right below the focus card, until it is done or skipped; a run carried over
from an earlier day (a weekly target's, say) comes up out of "Nachholen"
for it; then it goes to the done items. When it is the focus itself it
simply stays the focus card. `nextChangeAt` names that minute, so the page
moves it on time. The promotion is display only: the stored order
(`sequence`) is unchanged. The run still drags like any card and the drag
stores its place (a drag of it, or onto it, sorts by what is on screen, as
for the focus card), but while it is open in the evening it shows second
regardless; its menu then offers only "Nach oben" (to the head, where it
becomes the focus), and the other rows step over it. A carried-over run
has no place in today's order: it neither drags nor steps, and the order
written around it leaves it out.

## API

All routes need a session and only touch the signed-in person's rows.

| Route | Body | Answer |
|---|---|---|
| `GET /month-challenges` | – | `{ today, current, next, past }`: this month's challenge (running or ended), next month's, earlier ones newest first |
| `POST /month-challenges` | `{ habitId \| newHabit, month: "YYYY-MM", reminderTime?: "HH:MM" \| null }` | the challenge (201); 400 for a month other than this or the next, a paused Daily, or not exactly one of `habitId`/`newHabit`; 404 for a Daily not one's own, 409 when the month has one |
| `PATCH /month-challenges/:id` | `{ reminderTime: "HH:MM" \| null }` | the challenge; 409 once closed |
| `POST /month-challenges/:id/end` | – | the ended challenge with its frozen result; 409 unless it runs |
| `POST /month-challenges/:id/adoption` | `{ adoption: "kept" \| "retired" }` | the challenge (200); 400 unless its Daily was created for it, 409 while it is not closed, once its Daily is deleted, for `retired` after `kept`, or for `retired` while the Daily carries another challenge not closed; 404 not one's own |
| `DELETE /month-challenges/:id` | – | 204, also when there was nothing |

A challenge answers `{ id, month, startDate, endDate, habitId, title,
reminderTime, status, endedAt, day, days, done, missed, remaining, total,
percent, todayRun, todayOccurrenceId, createdHabit, adoption, needsAnswer }`
(`past` entries of the overview too). Reading brings the running
challenge's Daily up to now first (`HabitSchedulingService.openHabit`), so today's
run is stored; closed results are frozen on the way. `GET /month-challenges`
decides that in a read without the user lock and takes the lock only when a
run is missing or ran out, or a result is still to be frozen.

Beside its own routes:

- `GET /day-planner/today` carries the running challenge as
  `monthChallenge` (null without one) for its run's line and evening place
  on Heute, and every habit item says `monthChallenge: true` when its Daily
  carries it (the marker); `challengeQuestion` is the question card (see
  In den Alltag übernehmen);
- `GET /day-planner/plan` marks runs of that Daily within its month, `GET
  /habits` and `GET /habits/:id` mark the Daily (`monthChallenge`) and say
  which challenge holds it (`inChallenge`, see One card per challenge); one
  rule decides both for all of them (`HabitStandings` in
  `habits/habit-standing.ts`: `carriesChallengeOn` for the marker,
  `challengeHolds` for `inChallenge`);
- `GET /week-review` answers `monthChallenge: { title, done, due }`: the
  challenge of the month of the week's last day (today in the running
  week), counted as of the end of that day: done of the decided runs. Null
  without one begun by then or once its Daily is deleted.

Next month's challenge can be created at any time; the Dailies offer
"Challenge für Dezember festlegen" from the 16th on. Without a challenge
this month, from the 16th that is the empty card's main action ("Der
November hat nur noch 6 Tage – wähle eins für Dezember.", the days left
counting today) with "Doch noch für November" beside it; before the 16th,
or once December is set, the card offers this month ("Challenge
starten"). The words come from `offerNextFirst` and `emptyLine` in
`frontend/src/utils/month-challenge.ts`.

## A new Daily for the challenge

The dialog creates a new Daily and its challenge in one request:
`POST /month-challenges` with `newHabit` (the body of `POST /habits`)
instead of `habitId`. Both are stored in one transaction under the user
lock (`HabitsService.insert`), so a refused challenge (month taken, wrong
month) leaves no Daily behind; exactly one of `habitId` and `newHabit` is
given. Without its own `startDate` the Daily starts where the challenge
begins counting (`habitStartDate` in `challenge-rules.ts`): today in the
running month, the month's first for next month's, so a Daily for
December has its first run on 1 December, not before. An explicit
`startDate` wins. Such a challenge has `createdHabit = true`; one on an
existing Daily never has.

In the frontend `MonthChallengeDialog` shows the same `CreateHabitForm` as
"Neues Daily", given `submit`: the form validates and hands its input over
instead of posting `/habits`, and the dialog sends it as `newHabit`. A
refusal stands in the form as its error, with what was typed. For next
month the form's start date shows the month's first ("01.12.2026", hint
"Ab 1. Dezember, wenn die Challenge beginnt.", `startDefault`); it is sent
only when the person changed it, so the server's default stays the rule.

## One card per challenge

Habit responses carry `inChallenge: { id, month, needsAnswer } | null`:
the challenge holding the Daily (`holdsDaily`), the oldest when there are
two:

- one to come (prepared for next month) or running;
- one closed and still waiting for the answer (`needsAnswer`), so the
  Daily does not show again in its group while the question stands.

The Dailies list such a Daily only in the challenge's card (`HabitsView`
leaves every Daily with `inChallenge` out of its groups). A challenge on
a Daily of its own holds it only until it is closed: then the Daily is back
in its group. Heute, Plan, Kalender and the Fokus-Modus show its runs as
before.

The cards (`MonthChallengeSection`): first the closed challenges still
waiting for the answer (from `past`, the oldest first), then this month's
and next month's. Each follows the card contract: a tap anywhere but its
own controls (`utils/card-click.ts`) opens its Daily's editor, the same one
as the row would, and the title is the button for keys ("Sport
bearbeiten"). A card whose Daily is gone (or not in the list) opens
nothing.

## In den Alltag übernehmen

A challenge asks "in den Alltag übernehmen?" (`needsAnswer` in
`challenge-rules.ts`) once it is closed (month over, or ended early), its
Daily was created for it and still exists, and `adoption` is null. A
challenge on a Daily that existed before asks nothing.

- `GET /day-planner/today` answers `challengeQuestion: { id, title, month,
  done, due, percent } | null`: the oldest challenge waiting for the
  answer, with its result (frozen, or counted the way freezing would count
  it, since Heute only reads).
- `POST /month-challenges/:id/adoption` with `kept`: the Daily stays as it
  is, the same row with its runs, series, level and history. With
  `retired`: the Daily is paused (`isActive` false) and `retiredAt` set,
  through the same edit as pausing in the editor (`HabitsService.editHabit`);
  its runs and the challenge's result stay. The result is frozen first.
- Answering again: `retired` → `kept` ("Doch als Daily behalten") clears
  `retiredAt` and makes the Daily active again; the scheduler goes on from
  today as after a pause (days in between are skipped runs). `kept` →
  `retired` is refused (pausing or deleting is the editor's), and so is
  retiring while the Daily carries another challenge not closed yet. The
  same answer again changes nothing. The rule is `adoptionRefusal`.
- `PATCH /habits/:id` with `isActive: true` on a retired Daily is refused
  (409): it comes back only through the answer, so `adoption` and the
  Daily never disagree.

**The question in the frontend** (`AdoptionQuestion`, words in
`utils/month-challenge.ts`): on Heute a calm card above the list, under
the quick add, while `challengeQuestion` is set: "„Sport“ in den Alltag
übernehmen?", the honest result ("Dezember: 90 % geschafft (27 von 30)" or
"Dezember geschafft: alle 31", `adoptionResult`), "Dann bleibt es ein
Daily mit seiner Serie und seinem Verlauf. Sonst pausiert es und
verschwindet aus den Dailies.", "Als Daily behalten"
(primary, `kept`) and "Nicht übernehmen" (`retired`). The answer reloads
Heute, and the status line says what it did ("„Sport“ ist pausiert und
ausgeblendet. Bei der Challenge kannst du es doch noch behalten." for
`retired`). The same question stands on
the challenge's card in the Dailies while `needsAnswer` (the card says the
result already). At the bottom of the Dailies, after the Auszeit,
"Vergangene Challenges" (`PastChallenges`, folded away, the count in its
header) lists `past` newest first: month, title, result; one with
`adoption = 'retired'` offers "Doch als Daily behalten" (`kept`), in the past list and on the card of this month's ended challenge (`canKeepAgain`, `KeepAsDailyButton`). The
Wochenrückblick keeps showing the challenge of its week.

Both answers are one step, `useAdoptionAnswer`: it writes through the view's
session (`useParentSession().childWrites`), so the view holds its refresh
while the answer runs and reloads once after it; the message is said before
that reload, which takes the asking card away. The challenge cards and the
Auszeit write the same way and hold the view while their dialogs are open
(`holdWhile`); the Dailies wait while any of them holds (`session.held`)
instead of keeping a flag per card.

**Where a retired Daily is left out.** Being paused already keeps it out
of everything that reads only active Dailies: the scheduler creates no runs
(`lifecycleChanges`), Heute (`todayRuns`), the Plan and the Kalender
forecast (`loadHabitForecast`, `history-planning.ts`), the nudges' focus
card (it reads Heute), the Google calendar sync, and an Auszeit for all
Dailies. Beside that, `retiredAt` filters `GET /habits` (the Dailies,
also the lists the Daily pickers read) and the Dailies of the search and
command menu (`SearchService`). `GET /habits/:id` still answers it, and its
past runs stay in the history, run notes and the Wochenrückblick.

## Reminder

One Web Push a day at the challenge's reminder time, only while today's run
is due and still open, only on devices with push switched on. The rule is
`challengeReminderDecision(now, state)` in `challenge-rules.ts`
(unit-tested in `challenge-rules.spec.ts`):

- due at the reminder time on Berlin's wall clock (`reminderWindowAt` in
  `push/reminder-window.ts`, shared with Das Beste des Tages), so 19:00 is
  18:00 UTC in winter and 17:00 UTC in summer, also on the change days;
- sendable for 60 minutes from then, never past midnight;
- nothing when the reminder is off, the challenge does not run today
  (not begun, ended, Daily deleted) or `remindedOn` is today;
- due while today's run is done, skipped or not due today, or the Daily is
  paused: marked handled without a push (`settled`);
- a window that passed unsent (server down) is marked handled, not caught
  up.

`PushService.enqueueChallengeReminders()` runs in the push worker's tick
after the Das-Beste reminders: a cheap SQL pass finds running challenges
with a reminder, not yet handled today, of people with a push device; for
each the Daily is reconciled and the decision taken again inside the
person's lock, then `remindedOn` is set and one `push_deliveries` row per
live device is queued with `kind = 'challenge'` and the `day`. The unique
index of deliveries is now `(subscriptionId, kind, day)`, so a device can
hold the challenge's and Das Beste's reminder of the same day.

Before sending and in the receipt `GET /push/deliveries/:id` the server
checks again that today's run is still open. The push payload holds only
ids and the expiry; the receipt answers `{ allowed, title }` with the
Daily's title behind the session, and the service worker shows "Monats-
Challenge" / "Sport ist heute noch offen." with the tag
`habit-month-challenge`, opening `/#/heute`. TTL at most an hour, urgency
`normal`.

## Tests

- `challenge-progress.spec.ts`: the counting rule (skip is missed, mid-month
  start, fixed weekdays, every n days, carry-over, schedule change, weekly
  targets with partial weeks and the running week);
- `challenge-rules.spec.ts`: months, status, window, the reminder decision
  incl. daylight saving; a new Daily's start, `needsAnswer`, `holdsDaily`
  and `adoptionRefusal`;
- `backend/test/month-challenges.e2e-spec.ts`: the API with a fake clock;
  `backend/test/challenge-adoption.e2e-spec.ts`: a new Daily with the
  challenge (start on the 1st, one transaction), the question on Heute,
  kept, retired and back, a retired Daily out of the Dailies, Heute and the
  search;
  `backend/test/push.e2e-spec.ts` ("daily reminder of the Monats-Challenge");
- `frontend/src/utils/month-challenge.spec.ts` (also the question's
  words), `scripts/push-worker.test.mjs`;
- `MonthChallengeSection.spec.ts`: the card opens the Daily's editor, the
  question on a closed card, a new Daily with its challenge in one request
  (start on the 1st shown, not sent); `CreateHabitForm.spec.ts`: `submit`
  and `startDefault`; `HabitsView.spec.ts`: the held Daily only in the
  card, "Vergangene Challenges" with "Doch als Daily behalten";
- `frontend/src/utils/today-agenda.spec.ts` and `today-order.spec.ts`: the
  evening place (before and after the threshold, own reminder time, none →
  19:00, done or skipped, run as focus, no run today, carried over, drag and
  steps); `TodayView.spec.ts`: the row's line, the focus card, the menu
  link, the question card answered;
- `frontend/e2e/month-challenge.spec.ts`: started on a Daily in the
  Dailies, the Daily only in the card (whose tap opens its editor), its run
  on Heute with its progress, the menu link, ticked there.
