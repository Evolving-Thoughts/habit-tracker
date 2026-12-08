# Widgets und Shortcuts in der Android-App

Roadmap-Punkt 6. Die Android-App bekommt Wege auf den Startbildschirm und in
die Benachrichtigungen, damit man für einen Haken, eine neue Quest oder eine
Pause die App nicht erst öffnen muss.

## Was es gibt

1. **Shortcuts am App-Symbol** (langes Drücken): „Neue Quest“, „Heute“ und
   „Fokus“ (Fokus-Modus mit der Stoppuhr groß).
2. **Widget „Heute“**: der Tag zum Abhaken, auch ohne Netz.
3. **Widget „Neue Quest“** (Schnell hinzufügen): ein Tipp öffnet Heute mit dem Cursor im
   Feld „Quest hinzufügen“.
4. **Benachrichtigung „Laufende Stoppuhr“** (statt eines eigenen Widgets, wie
   bei einem Musik-Player): die laufende oder pausierte Stoppuhr mit Titel,
   Zeit und „Pausieren“ bzw. „Fortsetzen“. Ab Android 16 ein Live Update mit
   einem Chip in der Statusleiste.

Die Widgets fragen den Server nicht selbst nach Daten. Gesendet wird, was man
antippt; nur die Stoppuhr fragt nach (siehe unten).

## Entscheidungen

**Kotlin und Jetpack Glance.** Glance baut die RemoteViews aus Compose-artigem
Code; Kotlin ist in AGP 9 eingebaut, dazu kommt nur das Compose-Compiler-Plugin.
Abhängigkeiten: `glance-appwidget` und `work-runtime` (Glance braucht
WorkManager ohnehin), für die JVM-Tests `org.json`. `androidx.core` steht
jetzt ausdrücklich in `app/build.gradle` (Capacitors Version 1.19.1, mit der
die App ohnehin läuft), damit `setRequestPromotedOngoing` und
`setShortCriticalText` kompilieren.

**Die Kopie kommt von der Seite.** Die Web-App kennt die Regeln von Heute
(Reihenfolge, was gerade dran ist, die Stoppuhr zuerst). Sie liest nach jeder
Änderung (`notifyDataChanged`, also auch nach Live-Sync von anderen Geräten)
`GET /day-planner/today` und `GET /timers/current`, baut daraus die Kopie
(`frontend/src/utils/widget-copy.ts`) und gibt sie dem Plugin `Widgets`. Geht
die App in den Hintergrund, gibt sie die letzte Kopie mit der aktuellen Uhrzeit
neu ab und liest noch einmal. Der Server bleibt unverändert.

**Anmeldung wie bei den Erinnerungen.** Die Seite nennt dem Handy das Konto,
die Adresse der API und ihren Origin. Das Handy schreibt mit dem Sitzungs-Cookie
der WebView und diesem Origin, wie `NudgeApi` und `ReminderApi`.

## Die Kopie

`WidgetCopy`: Konto, Tag, Zeitpunkt (`takenAt`, Uhr des Handys), Zeilen und
Stoppuhr.

- Zeilen in der Reihenfolge von Heute: zuerst der Fokus (die Quest der
  Stoppuhr, sonst was dran ist), dann die übrigen offenen Quests und Läufe,
  Termine mit ihrer Uhrzeit, dann das heute Erledigte. Höchstens 30.
- Nicht drin: Liegengebliebenes von früheren Tagen (außer die Stoppuhr läuft
  darauf), übersprungene Läufe, Google-Termine (das Widget kann sie nicht
  abhaken).
- Ist die Kopie älter als 30 Minuten oder von einem anderen Tag, steht leise
  unter „Heute“: „Stand 14:05“, „Stand gestern 21:14“ oder „Stand 03.12.
  21:14“. Das Widget zeichnet sich alle 30 Minuten neu, damit das erscheint.

## Abhaken: der Zustand eines Hakens

Ein Tipp im Widget wird sofort gezeigt und kommt in eine Warteschlange
(`TickQueue`). Der Zustand jedes Tipps ist ein Typ (`TickPhase`):

| Phase | Bedeutung | Weiter mit |
|---|---|---|
| `Waiting` | gezeigt, noch nicht gesendet | Worker nimmt ihn: `Sending` |
| `Sending` | unterwegs zum Server | Antwort |
| `Sent(atMs)` | der Server hat ihn | eine Kopie, die nach `atMs` genommen wurde: fällt weg |

Antworten (`SendOutcome`):

- **angenommen** (200, 201, 204): `Sent`.
- **abgelehnt** (400, 403, 404, 409, 410, 422, etwa Quest gelöscht oder Lauf
  nicht mehr offen): der Tipp fällt aus der Schlange, das Widget zeigt wieder
  die Kopie. Still, ohne Meldung.
- **keine Antwort** (offline, 5xx, 429): wieder `Waiting`; WorkManager
  versucht es mit wachsendem Abstand erneut.
- **abgemeldet** (401): Kopie und Schlange werden gelöscht, das Widget zeigt
  „In der App anmelden“.

Regeln:

- Je Ziel höchstens ein Tipp. Ein neuer Tipp ersetzt den alten. War der alte
  noch nicht gesendet und will der neue, was die Kopie schon sagt, heben sich
  beide auf: nichts geht an den Server.
- Jeder Tipp hat eine Nummer (`seq`). Die Antwort auf einen inzwischen
  ersetzten Tipp ändert nichts; der neue wird danach selbst gesendet.
- Endpunkte, die einen Zustand setzen statt umzuschalten, deshalb zählt ein
  doppelt gesendeter Tipp nur einmal:
  - Quest: `PATCH /todos/:id` mit `{ completed }` (ein wiederholtes
    `completed: true` lässt `completedAt` stehen).
  - Daily-Lauf: `PATCH /habit-occurrences/:id/status` mit `completed` bzw.
    `pending` (derselbe Status ist kein Fehler und ändert nichts).
  - Stoppuhr: `POST /timers/:id/pause` bzw. `/resume` (eine pausierte pausieren
    ändert nichts). Die Antwort ersetzt die Stoppuhr der Kopie.
- Ein erledigter Eintrag lässt sich im Widget wieder öffnen (zweiter Tipp).
- Stirbt der Prozess beim Senden, geht `Sending` beim nächsten Lauf wieder
  als `Waiting` hinaus (`recover`).
- Gesendet wird von einem `CoroutineWorker` (eindeutige Arbeit
  `widget-queue`, `APPEND_OR_REPLACE`, nur mit Netz), der die Schlange in
  Tipp-Reihenfolge abarbeitet. Alles Lesen und Schreiben des Speichers geht
  unter einer Sperre (`WidgetStore.edit`).

## Die Stoppuhr als Benachrichtigung

Die Stoppuhr der Kopie, als laufende Benachrichtigung (`StopwatchNotifier`).
Was sie zeigt, ist ein Typ (`StopwatchNotice`, aus `StopwatchNotices.of`):

| Zustand | Bedeutung | Anzeige |
|---|---|---|
| `Hidden` | abgemeldet, keine Kopie, keine Stoppuhr | keine Benachrichtigung |
| `Running(startedAtMs)` | läuft | Titel, Android-Chronometer ab `setWhen(startedAtMs)`, „Pausieren“ |
| `Paused(elapsedMs)` | pausiert | Titel, „Pausiert · 06:55“ als Text, „Fortsetzen“ |

- Pausiert steht genau die gespeicherte Zeit da, als Text, nie ein
  Chronometer: Der sprang beim Neuzeichnen (06:56, 06:58). Die Zeit ist
  abgeschnitten auf Sekunden wie beim Chronometer („06:55“, „1:02:03“).
- „Pausieren“ und „Fortsetzen“ gehen als Tipp in dieselbe Schlange wie die
  Haken (`StopwatchActionReceiver` → `WidgetSync.tap`) und zeigen sich sofort:
  pausiert steht die Zeit beim Tipp, fortgesetzt zählt sie von dort weiter.
- Ein Tipp auf die Benachrichtigung öffnet den Fokus-Modus.
- Kanal „Laufende Stoppuhr“ (`stopwatch_ongoing`), niedrige Wichtigkeit,
  ohne Ton und Badge, `CATEGORY_STOPWATCH`. Auf dem Sperrbildschirm steht
  nur „Stoppuhr“ und die Zeit, nie der Titel (wie bei den Erinnerungen).
- **Live Update** (Android 16+): `setRequestPromotedOngoing(true)` und die
  Berechtigung `POST_PROMOTED_NOTIFICATIONS` (wird bei der Installation
  gewährt, die Person kann sie in den App-Infos abschalten). Pausiert ist
  der kurze Text des Chips die Zeit („06:55“); läuft sie, zeigt der Chip
  den Chronometer. Vor Android 16 ist es eine normale laufende
  Benachrichtigung.
- **Erlaubnis:** nur mit der Benachrichtigungs-Erlaubnis der Erinnerungen
  (docs/native-notifications.md › Erlaubnis), keine eigene Abfrage. Wird sie
  erteilt, erscheint die Stoppuhr sofort.
- **Woher sie weiß, was läuft:** aus der Kopie. Start, Pause, Ende oder eine
  Änderung am PC kommen über die Kopie der App (auch per Live-Sync), solange
  sie läuft. Ist die App zu, fragt der Durchgang der Erinnerungen
  (`ReminderSync`, mindestens alle 15 Minuten, wenn das Handy wach wird)
  `GET /timers/current`.
- **Nach dem Server richten (Fehler 2 aus dem Gerätetest):** Lehnt der Server
  eine Pause oder ein Fortsetzen ab, oder wurde eine Quest oder ein Lauf
  abgehakt, während eine Stoppuhr in der Kopie ist (Abhaken ihres Ziels
  stoppt sie), fragt der Worker `GET /timers/current` und übernimmt die
  Antwort (`StopwatchNotices.asksServerAfter`, `withCurrentStopwatch`). Die
  Benachrichtigung zeigt dann die Stoppuhr des Servers oder verschwindet.
- **Neben den anderen Benachrichtigungen:** „Soll erreicht“ der Erinnerungen
  ist eine einmalige Meldung, die man wegwischt; sie bleibt eigen, weil sie
  laut sein soll, die Stoppuhr leise. Der Fokus-Klang hat eine eigene
  Medien-Benachrichtigung (Media3, Pflicht für seinen Vordergrund-Dienst),
  die nur den Klang zeigt, nicht die Zeit. Zusammenlegen hieße, die Stoppuhr
  an die Lebensdauer des Klangs und an Media3s Layout zu binden; deshalb
  stehen bei laufendem Klang zwei Benachrichtigungen da, aber nur eine mit
  der Stoppuhr.

## Nutzer getrennt

- Kopie und Schlange gehören einem Konto. Abmelden (`configure(null)`), ein
  anderes Konto oder eine abgelaufene Sitzung (401 beim Senden oder Fragen)
  löschen beide, brechen die Arbeit `widget-queue` ab und nehmen die
  Benachrichtigung der Stoppuhr weg.
- Eine Kopie eines anderen Kontos nimmt das Handy nicht an, Tipps eines
  anderen Kontos sendet es nicht.

## Öffnen der App

Widgets und Shortcuts öffnen `MainActivity` mit dem Extra
`local.habittracker.app.OPEN`: `heute`, `neue-quest` oder `fokus`. Das Plugin
meldet es als Ereignis `open` (bis die Seite zuhört, auch über die Anmeldung
hinweg). `neue-quest` öffnet `#/heute?neu=quest`; Heute setzt den Cursor in
„Quest hinzufügen“ und nimmt die Abfrage wieder aus der Adresse.

## Aussehen

Farben aus den Tokens (`style.css`) hell und dunkel nach dem Gerät:
Apricot-Grund, weiße Zeilen, warme Tinte, Orange nur auf Antippbarem (Haken,
Plus, „Neue Quest“). Der Haken ist der Ring von Heute;
erledigt füllt er sich, der Titel wird durchgestrichen und gedämpft.

**Vorschau in der Widget-Auswahl:** Beide Widgets zeigen dort sich selbst
mit einem Beispieltag (vier Quests, eine erledigt), nicht das App-Symbol.
Ab Android 15 erzeugt die App die Vorschau aus dem echten Widget-Code
(`WidgetPreviews.kt`, `providePreview`) und übergibt sie einmal je
installierter Version beim Start (`WidgetPlugin.load`). Android lässt nur
wenige Übergaben pro Stunde zu; eine abgelehnte versucht es beim nächsten
Start wieder. Davor, und auf Android 12 bis 14, zeigt die Auswahl die festen
Layouts `res/layout/widget_*_preview.xml` mit demselben Tag. Das
Durchstreichen der erledigten Zeile steckt dort im `<strike>` der Textressource;
`getString` im Widget-Code wirft es weg, dort streicht Glance selbst. Unter
Android 12 bleibt es beim App-Symbol.

Texte: „Heute“, „In der App anmelden“, „Öffne die App einmal, dann steht dein
Tag hier.“, „Für heute ist nichts geplant.“, „Neue Quest“ (Widget und
Shortcut heißen gleich). Benachrichtigung: „Laufende Stoppuhr“ (Kanal),
„Pausiert · 06:55“, „Pausieren“, „Fortsetzen“, „Stoppuhr“ (Sperrbildschirm).

## Code

- Android: `frontend/android/app/src/main/java/local/habittracker/app/widgets/`
  - `WidgetCopy` (Kopie lesen und schreiben), `TickQueue` (Zustand eines
    Hakens, reine Funktionen), `WidgetState` (Konto, Kopie, Schlange),
    `WidgetView` (was die Widgets zeigen), `StopwatchNotice` (was die
    Benachrichtigung zeigt, wann der Worker nachfragt), alle mit JVM-Tests
    (`TickQueueTest`, `WidgetStateTest`, `StopwatchNoticeTest`).
  - `WidgetStore` (SharedPreferences), `WidgetApi` (HTTP), `WidgetSync`
    (Tipps, Neuzeichnen, `QueueWorker`), `Widgets.kt` (Glance-Oberflächen,
    Receiver, `WidgetOpen`), `StopwatchNotifier` (Benachrichtigung, Kanal,
    `StopwatchActionReceiver`), `WidgetPlugin` (`Widgets`: `configure`,
    `update`, Ereignis `open`), `WidgetPreviews` (Beispieltag der Vorschau,
    Übergabe ab Android 15).
  - `ReminderSync` fragt bei jedem Durchgang `WidgetSync.refreshStopwatch`.
  - `res/xml/shortcuts.xml`, `res/xml/widget_*.xml`,
    `res/layout/widget_*_preview.xml`, `res/drawable/widget_*`,
    `res/drawable/notification_*`, `res/values*/widget_colors.xml`.
- Web: `frontend/src/native/widget-plugin.ts`,
  `frontend/src/utils/widget-copy.ts`,
  `frontend/src/composables/native-widgets.ts` (in `App.vue`, folgt der
  angemeldeten Person), `TodayView.vue` (`?neu=quest`).

## Grenzen

- Die App lädt die Seite vom Server. Die Kopie kommt erst, wenn die neue
  Web-App dort läuft (oder die WLAN-Dev-APK auf den Dev-Server zeigt).
- Was am PC geändert wird, während die App zu ist, weckt das Handy über
  FCM (`phone-wake.md`): Widget und Stoppuhr-Benachrichtigung frischen sich
  nach wenigen Sekunden auf. Das Widget ordnet dabei neue Zeilen nur ans
  Ende der offenen, die genaue Reihenfolge stellt die App beim nächsten
  Öffnen her. Ohne Firebase-Einrichtung erfährt es die
  Stoppuhr-Benachrichtigung erst beim nächsten Durchgang der Erinnerungen
  (bis zu 15 Minuten, länger, wenn das Handy schläft), das Widget erst beim
  nächsten Öffnen der App. So lange kann eine am PC beendete Stoppuhr noch
  stehen; ein Tipp darauf wird abgelehnt und räumt sie weg.
- Ab Android 14 lässt sich auch eine laufende Benachrichtigung wegwischen
  (außer auf dem Sperrbildschirm). Sie kommt mit der nächsten Änderung der
  Kopie wieder.
- Ohne Benachrichtigungs-Erlaubnis gibt es keine Stoppuhr außerhalb der App.
- Ein Haken im Widget zählt sofort, Fragen der App (Kampagne mit offenen
  Quests, Undo-Toast) gibt es dort nicht.

## Offen

Annahmen, leicht zu ändern:

- **Schrift:** Glance kennt nur Systemschriften, die Widgets sprechen in der
  Systemschrift (fett und mittel) statt in Nunito. Nunito ginge nur über eigene
  XML-Layouts mit einer TTF in `res/font`.
- **Hell/Dunkel** folgt dem Gerät, nicht der Wahl in den Einstellungen der App.
- **Liegengebliebenes** steht nicht im Widget (außer mit laufender Stoppuhr).
- **Alter der Kopie:** ab 30 Minuten sichtbar.
- **Wieder öffnen:** ein zweiter Tipp auf einen erledigten Eintrag öffnet ihn
  wieder, wie der Ring in der App.
- **Kampagne mit offenen Quests:** Das Widget erledigt nur die Quest selbst und
  fragt nicht nach den offenen darunter.
- **Tipp im Widget, später anders in der App:** Wird ein offline gesetzter
  Haken erst gesendet, nachdem man denselben Eintrag in der App geändert hat,
  gewinnt der Haken aus dem Widget. Mit Netz sendet der Worker sofort, das
  Fenster ist klein.
- **Tastatur:** Ob Android beim Öffnen über „Neue Quest“ die Tastatur
  von selbst zeigt, hängt an der WebView; der Cursor steht im Feld.
- **Stoppuhr antippen** (nicht den Knopf) öffnet den Fokus-Modus.
- **Abhaken mit pausierter Stoppuhr:** Abhaken (im Widget wie in der App,
  derselbe `PATCH /todos/:id`) stoppt die Stoppuhr. Was sie pausiert zeigte,
  ist geloggt, mit einer Ausnahme nach Absicht des Servers
  (docs/timers-and-completion.md): ein letzter Block unter 60 Sekunden, der
  nie fortgesetzt wurde, gilt als Fehltipp und bekommt keinen Eintrag.

## Tests

- Android JVM: `TickQueueTest` (wartet, gesendet, abgelehnt, ohne Antwort,
  doppelt, ersetzt, anderes Konto, abgemeldet leert alles, Speichern),
  `WidgetStateTest` (Kopie lesen, Kontowechsel, Anzeige, Stoppuhr, Stand),
  `StopwatchNoticeTest` (läuft, pausiert steht still, keine Stoppuhr,
  abgemeldet, Tipp sofort sichtbar, abgelehnt fällt auf den Server zurück,
  wann nachgefragt wird, Format der Zeit).
- Frontend unit: `widget-copy.spec.ts`, `native-widgets.spec.ts`,
  `TodayView.spec.ts` (`?neu=quest`).
- Am Gerät: docs/android-test.md › Widgets am Handy prüfen.
