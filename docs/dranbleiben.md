# Dranbleiben: series difficulties, level, Auszeit, postponed quests, nudges

Spec agreed with the user on 2026-11-29 after the prototype (artifact
"Dranbleiben-Prototyp"). Four parts, one PR. UI words in German as quoted.

## 1. Progress mode per Daily

Every Daily has its own **progress mode** (`progressMode`):

| Mode | Shows |
|---|---|
| `streak` (default for existing Dailies) | the series ("Serie") by its difficulty |
| `level` | a level value 0–100 ("Level") |
| `none` | nothing: no number, no history strip counts, only done/open |

With `streak` the Daily also has a **difficulty** (`difficulty`,
„Schwierigkeit“): `hardcore` („Hardcore“), `adventure` („Abenteuer“,
default), `relaxed` („Entspannt“). Mode and difficulty are chosen in the Daily's editor (new section „Fortschritt“) and when
creating a Daily. Cards in Heute, Plan, Fokus and the Dailies list show only
what the mode uses (series with its difficulty icon, or the level, or
nothing). Every difficulty and the level have their own colour **and** icon
**and** name (user is colour-blind; never colour alone): Hardcore shield,
Abenteuer flame, Entspannt leaf, Level bars (see the prototype).

### History of modes and difficulties

Every change of mode or difficulty is stored with its moment (table
`habit_progress_changes`: habitId, mode, difficulty, changedAt, reason:
`chosen | kept_by_easier | new_hardcore_series | ended`). The Dailies list
shows it in a Daily's detail/history (e.g. „Seit 3. Nov. Abenteuer, vorher
Hardcore“). The cards show none of it.

### Series rules per difficulty

The unit stays as in docs/streaks.md: a due run of a fixed rhythm, or a week
of a weekly goal ("n× pro Woche"). `done`, `missed`, `neutral` as there,
with these changes:

- **Hardcore:** a missed unit ends the series. „Überspringen“ by hand counts
  as missed. Auszeit only in advance (see 2). Hardcore can only be entered
  with a new series (current = 0, reason `new_hardcore_series`); whoever
  shows Hardcore has not missed a unit since that moment.
- **Abenteuer:** jokers. One joker per 7 done units in a row (weekly goal: per
  4 met weeks), at most 2 held. A missed unit uses a joker if one is held
  and the unit before was not missed: the series keeps its number but does
  not grow for that unit. „Überspringen“ by hand also uses a joker; without
  a joker it is a miss. Two missed units in a row end the series, jokers or
  not.
- **Entspannt:** counts **weeks** (Monday to Sunday), for every rhythm. A week
  counts as done when **at most one** due unit of that week was missed
  (Überspringen by hand counts as missed). Example: a daily „Lesen“ done 6
  of 7 days → the week counts; 5 of 7 → the week is missed and the series
  would end. For „3× pro Woche“: the week counts with at least 2. The
  running week breaks nothing until it is over. The number is weeks
  („6 Wochen“).

Auszeit units (see 2), paused stretches and runs cancelled by the system
are neutral in every difficulty.

### When a series would end

If a unit would end the series, the series is **held**, not ended, until the
person decides. The question appears the next time Heute opens (one dialog
per Daily, oldest first), worded without blame:

- from Hardcore: „Auf Abenteuer weitermachen, Serie behalten“ (Hardcore status is
  lost; only a new series brings it back) or „Serie enden lassen, neu
  anfangen“;
- from Abenteuer: „Auf Entspannt weitermachen, Serie behalten“ or end;
- from Entspannt: end, or „Zu Level wechseln“.

Keeping by an easier difficulty recomputes the series under the new
difficulty from the start of the old one (it must then not be broken; if it
still is, the next easier difficulty is offered). The best series („beste“) stays.

### Changing difficulty by hand

Down (Hardcore → Abenteuer → Entspannt) always, the series stays. Up only
Entspannt → Abenteuer, and only after 14 days without a missed unit;
Abenteuer → Hardcore only as a new series. Mode changes between streak,
level and none are always
allowed and keep the stored history.

### Level (`level`; Loop Habit Tracker's pace, per unit)

Per unit, in order: `s = s·f + d·(1−f)`, `d = 1` done, `0` missed; weekly
goals use `d = completions/goal` (capped at 1) per week. `f` keeps Loop's
half-life of `13/√(runs per day)` days, taken per unit:
`f = 0.5^(√(days · runs) / 13)` for a unit of `runs` over `days` — a run
every `n` days gives `√n / 13`, a week of a goal of `g` gives `√(7g) / 13`.
Unlike Loop there is no rolling window, so a done unit raises `s` at once.

Misses in a row cost more: the 1st costs only its step, the 2nd takes 10 %
of `s` on top, the 3rd and every further one 15 %. A miss is a missed run
or a week below half its goal; a done unit (a met week) ends the row, a
week at half its goal or more neither adds to it nor ends it.

Neutral units leave `s` unchanged. Starts at 0, shown rounded 0–100
(„Level 72“) with a bar in the Dailies list.

The streak also carries `levelSteps` (the last 14 counted units with the
level before and after), `missesInARow` and `levelIfDone` (the level once
today's open run, or this week's, is done). The Dailies card shows the fall
since the current row of misses began (a down arrow from the app's icons
and „14 seit Mittwoch“, read aloud as „14 Punkte weniger seit Mittwoch“;
hatched in the bar) and, from the second miss in a row, a short note; tapping the bar opens
the Level sheet (every unit as a point, the last steps, the rule). Heute
says after a miss that it goes up again once done, and the completion toast
names the gain („Level 66 → 69“). No exact shares appear in the UI. Without a miss a daily rhythm
is at about 31 after a week, 80 after 30 days and 97 after 66 days.

## 2. Auszeit (absence)

„Auszeit“ in the Dailies view: from–to dates, by default **all active
Dailies**, each can be unticked. Due units inside it are neutral for series
and the level, and no reminders/pushes for those Dailies fire. It can start
up to **7 days in the past**; for Dailies on Hardcore only from tomorrow (the
picker says so per Daily). An ongoing Auszeit can be ended early; a past one
can be deleted only while it lies within the last 7 days. Stored as
`absences` (userId, from, to) + `absence_habits` (absenceId, habitId). The
existing „Aktiv“ checkbox (pause without end) stays.

## 3. Often postponed quests

Each quest stores how often it was put off (`postponedCount`) and since when
(`postponedSince`, its first planned day). A day counts at most once: the
quest was planned for that day (today or earlier) and the day ended without
it done, because it was moved to a later day (Morgen, Anderer Tag, drag,
„Auf morgen“, keyboard) or was left behind. Done, deleted, or put back into
the Questlog (no day) resets both.

From the 3rd time the card shows a calm chip „zum 3. Mal verschoben“ (icon +
text) with „seit Mo., 23. Nov.“. When such a quest is moved again, the
question comes first:

1. „„Steuer sortieren“ zum 3. Mal verschieben?“ / „Sie wartet seit Montag.
   Ist sie dir noch wichtig?“ → „Ja, heute machen“ · „Später, zurück in den
   Questlog“ · „Nicht mehr wichtig, löschen“ (with undo) · quiet „Trotzdem
   auf morgen“.
2. Only after „Ja, heute machen“: „Was hat dich bisher abgehalten?“ → four
   reasons, each with one suggestion and one button: zu groß → first step
   as a sub-quest; unklar → open the notes; keine Lust → „Nur 5 Minuten“
   (stopwatch with a 5-minute Soll); kam immer etwas dazwischen → pick a
   time today. Plus quiet „Einfach auf heute legen“.

After an answer the question waits for 3 more postponements. Setting
„Bei oft verschobenen Quests nachfragen“ in Einstellungen (on by default);
the very first question also offers „Nicht mehr nachfragen“.

As built: [postponed-quests.md](postponed-quests.md).

## 4. Nudges against procrastination (Android)

Only on Android with the Fokus-Sperre set up (its accessibility service
sees the app in front), only within the reminder hours.

- **Reminder hours** in Einstellungen › Fokus: weekdays + from/to (one
  range per day is enough), by default the Arbeitszeit from Planen und
  Ziele, or own ones (docs/nudges.md). Setting them switches nudges on
  (default on once set); „Erinnerungen bei Ablenkung“ can be switched off
  there.
- **Distracting** = what the Fokus-Sperre lists say: in block-list mode the
  listed apps, in allow-list mode every app not allowed (never the launcher,
  this app, phone or emergency). Version 1 counts **apps only**; websites
  need the VPN running all the time and come later.
- **Pause allowance:** worked today = logged time + running stopwatch, from
  the server, any device. Nothing worked yet → first nudge after 5 minutes
  in distracting apps; otherwise after `clamp(worked/5, 5, 30)` minutes
  (12 minutes per hour worked). Counted as continuous time in distracting
  apps; leaving them for 3 minutes starts over.
- **Escalation:** stage 1 „Bist du schon an „X“?“ (Stoppuhr starten ·
  Gleich · Heute frei); stage 2 after 5 more minutes „Nur 5 Minuten?“
  (5 Minuten starten · Gleich · Heute frei); stage 3 after 5 more minutes
  „Reinkommen mit der Fokus-Sperre?“ (10 Minuten sperren · Gleich · Heute
  frei); **stage 3 then repeats every 5 minutes** until the person acts
  (starts a stopwatch anywhere, starts the 5 minutes or the block, takes
  Heute frei) or leaves distracting apps. X = today's focus card quest.
- The **very first** nudge ever also offers „Erinnerungen ausschalten“;
  later ones never do (off only in Einstellungen).
- **„Heute frei“** opens the app with a confirmation: „Heute frei nehmen?“ /
  „Wenn du krank bist oder dir den Tag freinimmst: Gönn ihn dir, bis morgen
  kommt keine Erinnerung mehr.“ / „Ist es eher, dass du gerade keine Lust
  hast? Dann reichen oft 5 Minuten an „X“, um reinzukommen. Danach
  entscheidest du neu.“ → primary „Doch 5 Minuten“, secondary „Ja, heute
  frei“. Stored per day on the server.
- Privacy: which apps are used never leaves the phone; the server only
  serves work hours, worked minutes, the focus quest, the flags and stores
  „Heute frei“.

As built: [nudges.md](nudges.md).

## Tests

Rules as pure modules with table specs (series per difficulty, jokers, Entspannt
weeks, level, held series and keeping by an easier difficulty, postpone
counting, allowance and escalation). Backend e2e for the endpoints,
frontend specs for the dialogs and the editor section, one browser e2e per
part, Android unit tests for allowance/escalation.
