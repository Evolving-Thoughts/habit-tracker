# Benachrichtigungen in der Android-App

Die Test-APK ist eine Capacitor-Hülle um die Web-App. In ihrer WebView gibt
es kein `PushManager`, Web Push (docs/timer-push.md) kommt dort also nie an.
Die App plant ihre Erinnerungen deshalb selbst als lokale Benachrichtigungen
des Handys. Der Browser und die installierte PWA behalten Web Push.

## Entscheidung: lokale Alarme, die beim Auslösen nachfragen, ohne FCM

**Kontext.** Vier Arten sollen auf dem Handy ankommen: Soll der Stoppuhr
erreicht, Das Beste des Tages, Monats-Challenge und neu Arbeitsbeginn ohne
Stoppuhr. Ihre Regeln liegen im Backend und hängen auch an dem, was auf
anderen Geräten passiert (eine Stoppuhr am PC gestartet, die Zeile des
Besten am PC geschrieben).

**Entscheidung.**

1. Der Server sagt, was heute geplant und noch gewollt ist:
   `GET /api/reminders/schedule`. Alle Regeln bleiben dort
   (`backend/src/reminders/reminder-rules.ts`), auf denselben Fenstern wie
   Web Push (`reminderWindow`, `reminderWindowAt`).
2. Das Handy plant nur: Es stellt einen Alarm auf die nächste fällige
   Erinnerung (`AlarmManager`, auf die Minute, wenn Android „Wecker und
   Erinnerungen“ erlaubt, sonst `setAndAllowWhileIdle`). Beim Auslösen fragt
   es den Server **noch einmal** und zeigt nur, was dann noch im Plan steht.
   Was am PC erledigt oder abgeschaltet wurde, erscheint also nicht.
3. Neues von anderen Geräten (eine am PC gestartete Stoppuhr) holt sich das
   Handy selbst: alle 15 Minuten ein Alarm, der das Handy nicht weckt,
   sondern mitläuft, sobald es ohnehin wach ist; außerdem beim Start des
   Handys, nach einem Update, bei geänderter Uhrzeit oder Zeitzone, beim
   Öffnen und Verlassen der App und nach jeder Änderung in der App (auch
   über Live-Sync von anderen Geräten).

**Kein FCM (`@capacitor/push-notifications`) als zweiter Transport.** Er
würde nur eine Lücke schließen: ein Ereignis auf einem anderen Gerät, das
bei schlafendem Handy *sofort* eine Meldung braucht. Das betrifft nur das
Soll einer am PC gestarteten Stoppuhr, und dort meldet sich der PC selbst
(Web Push). Die täglichen Erinnerungen stehen schon morgens im Plan.

**Folgen.** Pünktlich ist, was das Handy schon kennt. Eine Stoppuhr, die am
PC startet, während das Handy schläft, meldet sich am Handy erst, wenn es
das nächste Mal wach ist, und nur innerhalb von 10 Minuten nach dem Soll.

**Nachtrag: FCM als Weckruf (`phone-wake.md`).** Später sollte alles, was
das Handy außerhalb der App zeigt, Änderungen von anderswo sofort zeigen.
Seitdem weckt der Server das Handy über FCM nach jeder Änderung, und das
Handy macht den Durchgang oben sofort statt erst nach 15 Minuten. Die
Meldungen selbst bleiben lokale Benachrichtigungen nach dem Plan des
Servers; FCM trägt nur „changed“. Ohne Firebase-Einrichtung gilt das oben
Beschriebene unverändert.

## Regeln

Der Zustand jeder Erinnerung ist ein Typ (`ReminderPlan`): `planned` mit dem
Fenster `dueAt` bis `expiresAt`, oder `none` mit dem Grund `off`, `day-off`,
`settled` oder `missed`. Nur `planned` kommt in den Plan. Jede Erinnerung hat
einen `key`; das Handy zeigt jeden Key höchstens einmal.

| Art | Fällig | Fenster | Gewollt, solange | Key | Antippen |
|---|---|---|---|---|---|
| `timer` | wenn die laufende Stoppuhr ihr Soll erreicht (`targetReachesAt`, danach `targetReachedAt`) | 10 Minuten | sie läuft (nicht pausiert, nicht gestoppt) und ein Soll hat | `timer:<id>:<dueAt>` | Fokus-Modus |
| `day-best` | eine Stunde nach der Kartenzeit | 1 Stunde, nie über Mitternacht | die Erinnerung an ist und der Tag keine Zeile hat | `day-best:<Tag>` | Das Beste mit dem Feld für heute, bereit zum Schreiben (`/das-beste?tag=<Tag>`) |
| `challenge` | zur Erinnerungszeit der laufenden Challenge | 1 Stunde | der Lauf von heute offen ist (nicht erledigt, keine Auszeit) | `challenge:<Tag>` | Heute |
| `work-start` | 15 Minuten nach Beginn der heutigen Arbeitszeit | 1 Stunde, nie über ihr Ende | der Schalter an ist, kein freier Tag („Heute frei“ oder eine Auszeit), keine Stoppuhr läuft und kein Abschnitt seit Beginn der Arbeitszeit geloggt ist | `work-start:<Tag>` | Fokus-Modus, ohne Fokus-Quest Heute |
| `work-goal` | wenn die gemessene Zeit des Tages das Arbeitsziel erreicht (mit laufender Stoppuhr vorausberechnet) | 1 Stunde | der Schalter an ist, der Tag ein Ziel hat (kein freier Tag) und sein Moment noch nicht gezeigt wurde | `work-goal:<Tag>` | Heute |

- Ein erhöhtes Soll gibt einen neuen Key: Die Stoppuhr meldet sich wieder.
- Eine Stoppuhr, die schon vor der Arbeitszeit läuft, zählt als gemessen.
- Es gilt die Arbeitszeit (Einstellungen › Planen und Ziele,
  `nudge_settings.workHours`), nie die eigenen Zeiten der Erinnerungen bei
  Ablenkung, und „Heute frei“ (docs/nudges.md). Der Schalter „Arbeitsbeginn ohne Stoppuhr“
  (`nudge_settings.workStartReminder`, voreingestellt an) ist unabhängig vom
  Schalter der Ablenkungs-Erinnerungen und braucht keine Fokus-Sperre.
- Die Monats-Challenge folgt `challengeReminderTitle`, Das Beste
  `reminderStillWanted`. Die Marken des Web Push (`remindedOn`) bleiben
  unberührt: Ein PC mit Web Push und das Handy melden sich unabhängig.

### Texte

Ruhig, ohne Vorwurf (DESIGN.md › The No-Guilt Rule):

- Soll: „Soll erreicht: <Titel>“ / „Die Stoppuhr läuft weiter.“
- Das Beste: „Was war heute das Beste?“ / „Eine Zeile reicht.“
- Challenge: „Monats-Challenge“ / „<Daily> ist heute noch offen.“
- Arbeitsbeginn: „Schon dran und nur die Stoppuhr vergessen?“ / „Oder magst
  du mit „<Fokus-Quest>“ anfangen?“ (ohne Fokus-Quest: „Oder magst du
  anfangen?“).
- Arbeitsziel: „Arbeitsziel erreicht“ / „<4 Std.> geschafft, wie vorgenommen.“
  Ist die App gerade vorn, zeigt das Handy sie nicht: Dann kommt der Moment
  in der App (docs/celebrations.md); der Key gilt trotzdem als gezeigt.

Auf dem Sperrbildschirm steht nur „Soll erreicht“ oder „Erinnerung“, kein
eigener Titel (`VISIBILITY_PRIVATE` mit neutraler öffentlicher Fassung).

### Bitte nicht stören

Jede Art ist eine Erinnerung (`CATEGORY_REMINDER`), auch das Soll, nie ein
Wecker. Android lässt Wecker (`CATEGORY_ALARM`) im Modus „Bitte nicht
stören“ von sich aus klingeln; bis Dezember 2026 trug das Soll diese
Kategorie und kam deshalb mit Ton und Vibration durch. Jetzt gilt Androids
Regel: Während „Bitte nicht stören“ klingelt und vibriert nichts, die
Benachrichtigung liegt still in der Leiste, wenn der Modus endet. Durch
kommt sie nur, wenn man es in Android selbst erlaubt: die App als Ausnahme
von „Bitte nicht stören“ (oder einen ihrer Kanäle) oder dort „Erinnerungen“
zulassen.

Die Kanäle bleiben, wie sie sind (`reminder_timer`, `reminder_daily`): Sie
haben nie `setBypassDnd` gesetzt, und die Kategorie hängt an jeder einzelnen
Benachrichtigung, nicht am Kanal. Bestehende Installationen sind mit dem
Update richtig, ohne neuen Kanal; Ton, Wichtigkeit und eine Ausnahme, die
jemand in Android gewählt hat, bleiben erhalten. Keine Art benutzt einen
Vollbild-Intent, `setAlarmClock` oder eigene Vibration.

## Nutzer getrennt

Der Endpunkt liest nur die angemeldete Person (`@CurrentUser`), nur lesend.
Das Handy hält Plan und gezeigte Keys je Konto: Abmelden, eine abgelaufene
Sitzung (401) oder ein anderes Konto löschen Plan, Keys, Alarme und
sichtbare Erinnerungen.

## Erlaubnis

- **Beim ersten Start** fragt Heute einmal mit einer ruhigen Karte
  (`NotificationAsk`): „Darf die App dich erinnern?“, „Erlauben“ und „Nicht
  jetzt“. „Erlauben“ öffnet die Abfrage von Android 13+ (`POST_NOTIFICATIONS`).
  Beide Antworten merkt sich das Gerät (`localStorage`
  `notification-ask-answered`); die Karte kommt nicht wieder.
- **Einstellungen › Benachrichtigungen** zeigt in der App
  `NativeNotificationSettings` statt der Web-Push-Einstellung: „Erlaubt“,
  „Erlauben“ (solange Android noch fragen darf) oder „Blockiert“ mit dem Weg
  über die App-Info und einem Knopf zu Androids Benachrichtigungs-Seite. Fehlt
  „Wecker und Erinnerungen“, bietet sie das an. Darunter, was kommt und wo
  man es abschaltet, und der Schalter „Arbeitsbeginn ohne Stoppuhr“.
- Ob Android noch fragen darf, steht in `ReminderPlugin.notifications()`:
  nie gefragt oder einmal abgelehnt (`shouldShowRequestPermissionRationale`)
  heißt `prompt`, sonst `denied`. Vor Android 13 heißt „aus“ immer `denied`.
- Dieselbe Erlaubnis gilt für die Benachrichtigung „Laufende Stoppuhr“
  (docs/widgets.md); sie fragt nicht selbst und erscheint, sobald die
  Erlaubnis erteilt ist. Jeder Durchgang von `ReminderSync` fragt dazu
  `GET /timers/current`, damit sie auch bei geschlossener App folgt.

## Code

- Backend: `backend/src/reminders/` (Regeln mit Unit-Tests, Service,
  `GET /reminders/schedule`), Spalte `nudge_settings.workStartReminder`
  (Migration `1798400000000-WorkStartReminder`).
- Android: `frontend/android/app/src/main/java/local/habittracker/app/reminders/`
  - `ReminderPolicy`: was jetzt fällig ist, der nächste Alarm, Serverzeit auf
    Handyzeit; JVM-Tests (`ReminderPolicyTest`).
  - `ReminderSync`: ein Durchgang (Plan holen, sonst den letzten nehmen,
    Fälliges zeigen, Alarme stellen), alle nacheinander auf einem Thread,
    damit nichts doppelt erscheint.
  - `ReminderApi`, `ReminderStore`, `ReminderNotifier` (Kanäle „Soll der
    Stoppuhr“, hohe Wichtigkeit, und „Erinnerungen“; Kategorie
    `categoryOf`, JVM-Tests `ReminderNotifierTest`), `ReminderReceiver`
    (eigene Alarme), `ReminderSystemReceiver` (Start, Update, Uhrzeit,
    Zeitzone, Erlaubnis für genaue Alarme).
  - `ReminderPlugin` (`Reminders`): `configure`, `refresh`, `getStatus`,
    `requestNotificationPermission`, `openNotificationSettings`,
    `openExactAlarmSettings`, Ereignis `open`.
- Web: `frontend/src/native/reminder-plugin.ts`,
  `frontend/src/composables/native-reminders.ts` (in `App.vue`, folgt der
  angemeldeten Person; `openablePath` lässt nur Ansichten der App mit ihrer
  Abfrage durch, alles andere öffnet Heute), `NotificationAsk.vue` (Heute),
  `NativeNotificationSettings.vue` (Einstellungen).

## Grenzen

- Ohne Netz zeigt das Handy aus dem zuletzt geholten Plan. Was inzwischen
  anderswo erledigt wurde, kann dann trotzdem erscheinen.
- „Stopp erzwingen“ in Android löscht alle Alarme bis zum nächsten Öffnen.
- Hersteller mit scharfer Akku-Optimierung können auch genaue Alarme
  verzögern.

## Tests

- Backend unit: `reminder-rules.spec.ts`; e2e: `test/reminders.e2e-spec.ts`.
- Frontend unit: `NotificationAsk.spec.ts`,
  `NativeNotificationSettings.spec.ts`, `native-reminders.spec.ts`,
  `DayBestView.spec.ts` (das Feld für heute hat den Fokus).
- Android JVM: `ReminderPolicyTest`, `ReminderNotifierTest`.
- Am Gerät: docs/android-test.md › Benachrichtigungen am Handy prüfen.
