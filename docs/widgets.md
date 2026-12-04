# Widgets und Shortcuts in der Android-App

Roadmap-Punkt 6. Die Android-App bekommt Wege auf den Startbildschirm, damit
man für einen Haken oder eine neue Quest die App nicht erst öffnen muss.

## Was es gibt

1. **Shortcuts am App-Symbol** (langes Drücken): „Neue Quest“, „Heute“ und
   „Fokus“ (Fokus-Modus mit der Stoppuhr groß).
2. **Widget „Heute“**: der Tag zum Abhaken, auch ohne Netz.
3. **Widget „Neue Quest“** (Schnell hinzufügen): ein Tipp öffnet Heute mit dem Cursor im
   Feld „Quest hinzufügen“.
4. **Widget „Stoppuhr“**: die laufende oder pausierte Stoppuhr mit Titel und
   Zeit, zum Pausieren und Fortsetzen.

Kein Widget fragt den Server selbst nach Daten. Gesendet wird nur, was man
im Widget antippt.

## Entscheidungen

**Kotlin und Jetpack Glance.** Glance baut die RemoteViews aus Compose-artigem
Code; Kotlin ist in AGP 9 eingebaut, dazu kommt nur das Compose-Compiler-Plugin.
Abhängigkeiten: `glance-appwidget` und `work-runtime` (Glance braucht
WorkManager ohnehin), für die JVM-Tests `org.json`. Die Zeit der Stoppuhr
ist ein Android-`Chronometer` (über `AndroidRemoteViews`), den der Launcher
selbst weiterzählt: keine Updates im Sekundentakt.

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

Eine pausierte oder fortgesetzte Stoppuhr zeigt das Widget ab dem Tipp:
pausiert steht die Zeit beim Tipp, fortgesetzt zählt sie von dort weiter.

## Nutzer getrennt

- Kopie und Schlange gehören einem Konto. Abmelden (`configure(null)`), ein
  anderes Konto oder eine abgelaufene Sitzung (401 beim Senden) löschen beide
  und brechen die Arbeit `widget-queue` ab.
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
Plus, Pause/Weiter, „Neue Quest“). Der Haken ist der Ring von Heute;
erledigt füllt er sich, der Titel wird durchgestrichen und gedämpft.

Texte: „Heute“, „In der App anmelden“, „Öffne die App einmal, dann steht dein
Tag hier.“, „Für heute ist nichts geplant.“, „Keine Stoppuhr“, „Pausiert ·
<Titel>“, „Neue Quest“ (Widget und Shortcut heißen gleich).

## Code

- Android: `frontend/android/app/src/main/java/local/habittracker/app/widgets/`
  - `WidgetCopy` (Kopie lesen und schreiben), `TickQueue` (Zustand eines
    Hakens, reine Funktionen), `WidgetState` (Konto, Kopie, Schlange),
    `WidgetView` (was die Widgets zeigen), alle mit JVM-Tests
    (`TickQueueTest`, `WidgetStateTest`).
  - `WidgetStore` (SharedPreferences), `WidgetApi` (HTTP), `WidgetSync`
    (Tipps, Neuzeichnen, `QueueWorker`), `Widgets.kt` (Glance-Oberflächen,
    Receiver, `WidgetOpen`), `WidgetPlugin` (`Widgets`: `configure`,
    `update`, Ereignis `open`).
  - `res/xml/shortcuts.xml`, `res/xml/widget_*.xml`, `res/drawable/widget_*`,
    `res/values*/widget_colors.xml`.
- Web: `frontend/src/native/widget-plugin.ts`,
  `frontend/src/utils/widget-copy.ts`,
  `frontend/src/composables/native-widgets.ts` (in `App.vue`, folgt der
  angemeldeten Person), `TodayView.vue` (`?neu=quest`).

## Grenzen

- Die App lädt die Seite vom Server. Die Kopie kommt erst, wenn die neue
  Web-App dort läuft (oder die WLAN-Dev-APK auf den Dev-Server zeigt).
- Was am PC geändert wird, während die App zu ist, sieht das Widget erst nach
  dem nächsten Öffnen der App.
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

## Tests

- Android JVM: `TickQueueTest` (wartet, gesendet, abgelehnt, ohne Antwort,
  doppelt, ersetzt, anderes Konto, abgemeldet leert alles, Speichern),
  `WidgetStateTest` (Kopie lesen, Kontowechsel, Anzeige, Stoppuhr, Stand).
- Frontend unit: `widget-copy.spec.ts`, `native-widgets.spec.ts`,
  `TodayView.spec.ts` (`?neu=quest`).
- Am Gerät: docs/android-test.md › Widgets am Handy prüfen.
