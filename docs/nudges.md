# Erinnerungen bei Ablenkung (nudges)

During the work hours the person set, the Android phone notices a long
stretch in distracting apps and nudges towards today's focus quest: first
a friendly question, then "Nur 5 Minuten?", then the Fokus-Sperre. The
spec (docs/dranbleiben.md › 4) says why; this page is the rule as built.

## Rules

- **Where:** only the Android app with the Fokus-Sperre's accessibility
  service switched on (it alone sees the app in front), only within the
  **reminder hours**, not on a day taken off, and only while nudges are on.
- **Reminder hours:** per weekday one range "from–to" (the end not
  included; no range across midnight). Own hours (`nudgeHours`) or, while
  those are `null`, the Arbeitszeit (`workHours`): `reminderHours` in
  `nudge-rules.ts`. `[]` means own hours with none, so no nudges. No hours,
  no nudges. Setting them switches the nudges on (`enabled` defaults to
  true); the switch "Erinnerungen bei Ablenkung" in Einstellungen turns
  them off and keeps the hours.
- **Arbeitszeit** (`workHours`) is set in Einstellungen › Planen und Ziele
  together with the work goal (docs/celebrations.md). „Arbeitsbeginn ohne
  Stoppuhr“ and the goal suggestion read the Arbeitszeit, never the own
  reminder hours.
- **Distracting** is what the Fokus-Sperre's lists say, whether a block
  holds or not (`FocusBlockPolicy.isPackageBlocked`): in Sperrliste mode
  the listed apps, in strict mode every app not on the Erlaubt-Liste. Never
  this app, launchers, the dialer and every app that calls, emergency,
  Settings, the system UI, the alarm clock and keyboards (the Fokus-Sperre's
  fixed list). Apps only; websites would need the VPN all day and come later.
  The system UI (notification shade) and keyboards coming to the front
  change nothing: the app below them stays in front for the clock.
- **Pause allowance** (`NudgePolicy.allowanceMs`): worked today = logged
  time plus the running stopwatch, from the server, any device. Nothing
  worked → 5 minutes; else `clamp(worked / 5, 5, 30)` minutes (12 minutes
  per hour worked).
- **Distraction clock** (`NudgeTracker`): time in distracting apps since the
  last start-over. A trip out under 3 minutes pauses it; 3 minutes away
  start it over.
- **Escalation:** the first nudge at the allowance, each further one 5
  minutes of distraction after the last: stage 1, stage 2, stage 3, then
  stage 3 again every 5 minutes. A nudge only appears while a distracting
  app is in front.
- **Acting starts over:** a stopwatch running anywhere (also one started
  from a nudge, with its 5 or 10 minutes), a Fokus-Sperre holding, "Heute
  frei" taken, or outside the work hours / switched off. An answer from the
  server older than 3 minutes is not trusted for a nudge: the clock keeps
  running, nothing is shown, until a fresh one arrives. A "not now" (outside
  the hours, off, day off) is trusted for 15 minutes, so time before the work
  hours begin never counts.

### The nudges

| Stage | Title | Buttons |
|---|---|---|
| 1 | „Bist du schon an „X“?“ | Stoppuhr starten · Gleich · Heute frei |
| 2 | „Nur 5 Minuten?“ („X“ below) | 5 Minuten starten · Gleich · Heute frei |
| 3 | „Reinkommen mit der Fokus-Sperre?“ („X“ below) | 10 Minuten sperren · Gleich · Heute frei |

X is today's focus card (`focusOf` in `backend/src/nudges/nudge-rules.ts`,
the same rule as Heute's `currentItem`/`arrangeToday`: what the stopwatch
is on while open; else the first open item of a stored order; else the
appointment whose turn it is; else the first item without a time). A Daily's
run can be X too. Without an X, stage 1 asks „Bist du schon an deiner
Quest?“ and the stage's button opens the app on Heute.

- **Stoppuhr starten / 5 Minuten starten:** `POST /api/timers` on X (with
  `targetMinutes: 5` for stage 2), replacing a paused stopwatch if there is
  one (`replaceTimerId`).
- **10 Minuten sperren:** the stopwatch on X with a 10-minute Soll, then
  `POST /api/focus-block` (the Fokus-Modus' "Sperre starten", no trigger
  rule), in the default mode from Einstellungen. The block belongs to the
  stopwatch like every block (docs/focus-block.md): Soft holds until it is
  paused or stopped, the Soll marks the 10 minutes.
- **Gleich:** dismisses; the next stage follows 5 minutes later. Swiping the
  nudge away does the same.
- **Heute frei:** opens the app (`MainActivity` with the extra
  `NUDGE_DAY_OFF`); the plugin `Nudges` tells the page (`dayOff`, kept
  until the page listens), which opens `#/heute?frage=heute-frei`:
  „Heute frei nehmen?“ / „Wenn du krank bist oder dir den Tag freinimmst:
  Gönn ihn dir, bis morgen kommt keine Erinnerung mehr.“ / „Ist es eher,
  dass du gerade keine Lust hast? Dann reichen oft 5 Minuten an „X“, um
  reinzukommen. Danach entscheidest du neu.“ → primary „Doch 5 Minuten“
  (the stopwatch on X with a 5-minute Soll, through the app's stopwatch, so
  a paused one asks first), secondary „Ja, heute frei“ (`POST
  /nudges/day-off`). Without an X only „Ja, heute frei“. Closing does nothing.
- **The very first nudge ever** also offers „Erinnerungen ausschalten“
  (`POST /nudges/off`). Android shows at most three buttons, so that nudge
  trades „Gleich“ for it and says „Wegwischen heißt: gleich.“ instead. Once
  shown, the phone says so (`POST /nudges/first-shown`); later nudges never
  offer it (off only in Einstellungen).
- When a start does not reach the server, a quiet notification "Die
  Stoppuhr ließ sich nicht starten" opens the app on a tap (Android does not
  let a notification's broadcast open an activity itself).

## Data

- `nudge_settings (userId PK, enabled default true, workHours jsonb default
  '[]', nudgeHours jsonb NULL, firstNudgeShown default false,
  workStartReminder default true)`; no row means no work hours. `nudgeHours`
  (migration `1798910000000-NudgeHours`, additive) holds the own reminder
  hours, `NULL` = like the Arbeitszeit. `workStartReminder` is the phone's „Arbeitsbeginn
  ohne Stoppuhr“ (docs/native-notifications.md), which uses the same work
  hours and days off but not the nudges' switch. Work
  hours: `[{ weekday: 'monday'…'sunday', from: 'HH:MM', to: 'HH:MM' }]`,
  Monday first, one per weekday, `from < to`.
- `nudge_days_off (userId, date)`, primary key both: „Heute frei“ for that
  Berlin day.
- Both reference `users` with `ON DELETE CASCADE` (migration
  `1797500000000-Nudges`).

## API

Protected, like every endpoint.

- `GET /nudge-settings` → `{ workHours, nudgeHours, enabled,
  firstNudgeShown, workStartReminder }`; `PUT /nudge-settings` with
  `workHours`, `nudgeHours` (`null` follows the Arbeitszeit again),
  `enabled` and/or `workStartReminder` (400 for two ranges
  on a day, an end not after the start, a bad time or weekday).
- `GET /nudges/state` → `NudgeStateResponse`: `serverNow`, `active` (on and
  work hours set), `withinWorkHours` (Berlin, now), `dayOff`,
  `workedMinutes` (today's logs plus the running stretch, overlap counted
  once, `workedMinutes` in `work-time.ts`), `stopwatchRunning` (not paused),
  `openTimerId` (running or paused), `focus` (`{ kind: 'todo' | 'occurrence',
  id, title }` or null), `firstNudgeShown`. Heute and the rest come from one
  snapshot (`DayPlannerService.readToday`).
- `POST /nudges/day-off`, `POST /nudges/first-shown`, `POST /nudges/off`
  answer 200 with the state. `off` also counts as the first nudge shown.

The code: `backend/src/nudges/`.

## Web

`NudgeSettings.vue` in Einstellungen › Fokus (`#/einstellungen?abschnitt=ablenkung`,
DESIGN.md › Erinnerungen bei Ablenkung): the day rows (`DayRangeRows`,
without goal) showing the reminder hours, saved as own `nudgeHours` when a
drag ends or a field is done, „Arbeitszeit übernehmen“ (only with own
hours) saving `null`, the switch once hours exist, the sentence
on Android, Fokus-Sperre and apps only. In the app it also offers what the
phone lacks: the accessibility service ("Bedienungshilfe einschalten") and
the notification permission ("Benachrichtigungen erlauben", plugin
`Nudges`). `DayOffQuestion.vue`, once in `App.vue`, asks „Heute frei
nehmen?“ whenever the address carries `?frage=heute-frei`.

## Android

`frontend/android/app/src/main/java/local/habittracker/app/nudge/`:

- `NudgeTracker` and `NudgePolicy`: the clock, allowance, escalation and
  when to hold, plain Java with JVM tests (`NudgePolicyTest`).
- `NudgeMonitor`: lives in `FocusAccessibilityService` (so only while the
  Fokus-Sperre is set up), gets every app that comes to the front, looks at
  the clock on that and every 30 seconds, and shows the nudge due.
- `NudgeApi`: the requests, signed in like the Fokus-Sperre's
  (`FocusBlockSync`): the WebView's session cookie, and for writes the
  app's `Origin` with JSON. The API's address comes from what the page
  handed the Fokus-Sperre (`FocusBlockStore.pollUrl`, `/focus-block`
  stripped), so nothing happens before the app was opened signed in.
- `NudgeNotifier`: channel "Erinnerungen bei Ablenkung" (high importance,
  so the nudge shows over the app), one notification replaced by each
  stage. Nothing is shown without the notification permission (Android 13
  and newer ask, through the plugin; the nudge waits).
- `NudgeActionReceiver`: the buttons, without opening the app.
- `NudgePlugin` (`Nudges`): `getStatus`, `requestNotificationPermission`,
  event `dayOff`.

## Privacy

Which apps run never leaves the phone, and neither does when: the phone
asks the server on a fixed beat (every minute within the work hours, every
ten outside them, `NudgePolicy.pollIntervalMs`), never because an app came
to the front. The server serves the work hours' answer, the minutes worked,
the stopwatch, the focus quest and the flags, and stores „Heute frei“, the
switch and the first-nudge flag. A button on a nudge sends what any
stopwatch start sends.

## Tests

- Backend unit: `nudge-rules.spec.ts` (work hours, refusals, focus card).
- Backend e2e: `test/nudges.e2e-spec.ts`.
- Frontend unit: `NudgeSettings.spec.ts`, `DayOffQuestion.spec.ts`.
- Playwright: `e2e/nudges.spec.ts` (Einstellungen, the question with both
  answers).
- Android JVM: `NudgePolicyTest` (allowance table, escalation, trips out
  and the 3-minute start-over, acting, not now, stale answers, poll beat).
