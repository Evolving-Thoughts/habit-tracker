---
name: verify
description: Eine Änderung am Habit-Tracker so prüfen, wie ein Nutzer sie erlebt - App mit echter Datenbank starten, mit Testkonto im Browser durchklicken (Desktop, Handybreite, hell und dunkel, WebKit wie auf dem iPhone), Daten unabhängig nachprüfen und mit Nachweisen berichten. Verwende diesen Skill einmal am Ende einer Änderung an Verhalten oder Oberfläche, bevor ein PR aufgeht (bei Umbauten in mehreren Schritten nicht nach jedem Zwischen-Commit), wenn jemand "prüf das", "geht das wirklich?", "teste den Ablauf", "klick das mal durch" sagt, nach einer Fehlerbehebung und bevor du eine Änderung an Verhalten oder Oberfläche als fertig meldest, auch wenn niemand ausdrücklich nach einer Prüfung fragt. Nicht für Doku, Kommentare oder reine Umbenennungen ohne Verhaltensänderung.
---

# Verify: Habit-Tracker wie ein Nutzer prüfen

Unit-Tests zeigen, dass eine Funktion rechnet; sie zeigen nicht, dass ein Mensch die Quest anlegen, abhaken und morgen wiederfinden kann. Diese Prüfung trifft die Änderung dort, wo der Nutzer sie trifft: in der laufenden App mit echtem Backend und echter Datenbank. Erst ihr Ergebnis mit Nachweisen erlaubt „fertig“.

Die Prüfung hat drei Schritte. Halte sie auseinander, damit das Nachprüfen nicht vom Bedienen geschönt wird.

1. **Vorbereiten**: App starten, Konto und Ausgangsdaten herstellen.
2. **Bedienen**: die betroffenen Abläufe wie ein Mensch durchklicken.
3. **Nachprüfen**: unabhängig kontrollieren, ob das Ergebnis stimmt und wo es hakt.

Rezepte für Mailpit, Datenbank, zweites Konto und Neuladen stehen in `references/rezepte.md`. Lies dort nach, sobald du eines davon brauchst.

## 0. Was wird geprüft?

Schreib vor dem Start in zwei, drei Zeilen auf:

- welche Abläufe die Änderung berührt (aus dem Diff und der Aufgabe; Spezifikationen in `docs/<thema>.md`; die Ansicht „Todo-Dump“ älterer Doku heißt in der App „Questlog“),
- woran jeder als bestanden erkennbar ist,
- welche Oberflächen nötig sind:

| Änderung betrifft | Oberflächen |
|---|---|
| Logik oder API ohne sichtbare Folge | Backend-Tests plus ein Durchlauf im Browser auf Desktop |
| Sichtbare Oberfläche | Desktop und 375 px, je hell und dunkel, jeder betroffene Zustand (leer, lädt, Fehler, viel Inhalt) |
| Gesten, Fokus und Tastatur, Safe Area, Scrollen, Audio, Video, Service Worker, Datum und Zeit | zusätzlich WebKit (Abschnitt unten), weil das iPhone WebKit nutzt und sich dort anders verhält |
| Android-Code in `frontend/android` (Zurück-Taste, Benachrichtigungen, Fokus-Sperre, Klänge) | JVM-Tests (Abschnitt Android) und Hinweis, dass ein Gerätetest aussteht |

## 1. Vorbereiten

Voraussetzungen: Docker Desktop läuft, `.env` in der Wurzel und `backend/.env` existieren (sonst aus den `.env.example` kopieren; die Dateien selbst nicht lesen, sie sind per Deny-Regel gesperrt), `npm ci` in `backend` und `frontend` ist gelaufen.

```powershell
docker compose up -d --wait            # Postgres und Mailpit der Entwicklung, aus der Wurzel
```

Server starten:

- **Session im Repo gestartet**: `preview_start` mit `backend` und `frontend` aus `.claude/launch.json`; am Ende `preview_stop`.
- **Sonst** (das Pane sucht `launch.json` nur im Startordner der Session): `npm run start:dev` in `backend` und `npm run dev` in `frontend` als Hintergrund-Befehle, dann das Pane mit `preview_start` und `url: "http://localhost:5173"` öffnen. Am Ende die Hintergrund-Befehle selbst stoppen.

Das Backend braucht etwa 20 Sekunden; bereit ist es, wenn sein Log `Nest application successfully started` zeigt (es gibt keinen Health-Endpunkt; auf „error“ zu warten trifft fälschlich „Found 0 errors“). Öffnest du die Seite früher, zeigt sie „Keine Verbindung zum Server“ und hinterlässt eine 502 in der Konsole.

Die App unter `http://localhost:5173` öffnen, nicht `127.0.0.1`: Das Backend nimmt schreibende Anfragen und den Login nur an, wenn der Origin genau `FRONTEND_URL` (`http://localhost:5173`) ist. Vite lauscht auf 127.0.0.1; löst ein Rechner `localhost` nur nach `::1` auf und die Seite lädt nicht, in `backend/.env` vorübergehend `FRONTEND_URL=http://127.0.0.1:5173` setzen lassen (die Datei nicht selbst bearbeiten, Jonas fragen).

Konto, je nach Ablauf:

- **Mit Verlauf** (Wochenansicht, Streaks, Kampagnen, Rückblick): `npm run seed:demo` in `backend` legt ein Demo-Konto mit drei Wochen Nutzung an; Zugang im Kopf von `backend/scripts/seed-demo.ts`. Ein vorhandenes Demo-Konto wird dabei ersetzt.
- **Frisch** (Anmeldung, erster Start, leere Zustände): im Browser registrieren mit `verify-<Datum-Uhrzeit>@example.test` und einem für diesen Lauf erzeugten Passwort. Es ist ein Wegwerfkonto in der Entwicklungsdatenbank: nirgends speichern, nicht in den Bericht. Den Bestätigungslink holt das Mailpit-Rezept.

Datenstand für einen bestimmten Ablauf lieber über die echte API herstellen (wie `seed-demo.ts`) als von Hand zu klicken; das Klicken gehört in Schritt 2.

## 2. Bedienen

Im Browser-Pane die Abläufe so ausführen, wie ein Mensch es täte: klicken, tippen, Tastatur, Zurück. Ziele mit `read_page` und `find` suchen, mit `computer` klicken und tippen.

Nicht abkürzen: kein `javascript_tool`, um Buttons auszulösen, Werte zu setzen oder Dialoge zu schließen, und keine API-Aufrufe anstelle der Oberfläche. Eine Abkürzung beweist nur, dass der Code hinter dem Button läuft, nicht dass man ihn findet und bedienen kann. Lesen mit `javascript_tool` ist erlaubt (Zustand ansehen, Neuladen nachweisen, API abfragen).

- **Desktop**: `resize_window` mit `width: 1440, height: 900`. Das Pane setzt die Größe am Ende eines Zuges zurück; nach einer Pause neu setzen.
- **Handybreite**: `resize_window` mit `preset: "mobile"` (375 × 812), danach neu laden.
- **Hell und dunkel**: `colorScheme: "light"` bzw. `"dark"` immer ausdrücklich setzen. Ohne Angabe folgt das Pane dem Thema der Claude-App, das kann schon dunkel sein.
- **Neuladen**: Ein `navigate` auf dieselbe URL oder F5 lädt die Seite oft nicht wirklich neu, dann würde „nach Reload noch da“ fälschlich bestehen. Das Rezept „Echt neu laden“ nutzen und den Neustart nachweisen.
- **Screenshots** von jedem geprüften Zustand. Sie sind der Nachweis im Bericht.

Was dir unterwegs komisch vorkommt, auch außerhalb des eigentlichen Ablaufs, notierst du: ein Abbrechen, das den Dialog nicht leert, ein springender Fokus, ein Button ohne zugänglichen Namen, ein Text, der überläuft.

### WebKit (Safari, iPhone)

Das Browser-Pane ist Chromium. Für WebKit läuft die Playwright-Suite mit den Projekten `webkit` und `mobile-webkit`, die nur mit `E2E_WEBKIT=1` aktiv sind (CI bleibt bei Chromium). Die Suite startet das gebaute Backend selbst.

```powershell
cd backend; npm run build; cd ..       # nach jeder Backend-Änderung
cd frontend
npx playwright install webkit          # einmal pro Rechner
docker compose -f ../compose.e2e.yaml -p habit-tracker-e2e up -d --wait   # läuft er schon, ist das in Ordnung
$env:E2E_WEBKIT = "1"; npx playwright test --project=webkit --project=mobile-webkit e2e/<betroffen>.spec.ts
Remove-Item Env:E2E_WEBKIT             # sonst läuft auch der nächste normale Lauf in WebKit
docker compose -f ../compose.e2e.yaml -p habit-tracker-e2e down
```

WebKit ist langsam (eine Spec mit sechs Tests dauert etwa drei Minuten für beide Projekte); nur die betroffenen Specs laufen lassen. Gibt es für den Ablauf noch keine Spec, schreib sie zuerst (Abschnitt „Festhalten“).

Bekannte Abweichungen in WebKit, damit du sie nicht für neue Funde hältst:

- Tests mit `context.route` auf Anfragen, die der Service Worker stellt, sind in WebKit mit `test.skip` und Grund markiert: Playwright fängt solche Anfragen nur in Chromium ab. Bisher `todos.spec.ts` „switching back to Questlog …“. Vermutlich gilt dasselbe für `history.spec.ts` „Calendar: error retry …“ (noch nicht in WebKit gelaufen); hängt ein Test in WebKit bis zum Timeout an einem `route`, ist es meist dieser Fall.
- Safari fokussiert Buttons beim Klick nicht. Damit Dialoge den Fokus trotzdem an den Auslöser zurückgeben, merkt sich `utils/pressed-control.ts` den zuletzt gedrückten Button; Fokus-Tests nach Escape bestehen deshalb auch in WebKit.
- WebKit scrollt zu einem Feld, das kurz vor dem Schließen eines Dialogs den Fokus bekam, noch etwa 50 ms nach dem Zurücksetzen der Seite. `ModalDialog` nimmt deshalb den Fokus aus dem Dialog, bevor er schließt. Ein Wackeln, das nur ab und zu auftritt, misst man am besten mit `--repeat-each=20`. Protokollierungen, die das Layout lesen (`getBoundingClientRect`, `scrollHeight`), können so einen Fehler verdecken.

Neue Abweichungen hier eintragen: Grenze des Werkzeugs mit `test.skip` und Grund, echte App-Unterschiede als offenen Punkt.

Ein grüner WebKit-Lauf ersetzt keinen Blick auf ein echtes iPhone; sag im Bericht, dass dieser fehlt, wenn die Änderung Gesten, Tastatur oder Safe Area betrifft.

### Android

Die APK lädt die Web-App vom Server; was im Browser bei 375 px geht, geht dort meist auch. Nur der native Teil in `frontend/android` braucht eigene Prüfung:

```powershell
cd frontend/android; ./gradlew.bat test
```

Bricht Gradle mit „Unable to establish loopback connection“ ab, im Terminal-Panel statt in der Sandbox ausführen (Details in `docs/android-test.md`). Ein Emulator ist nicht eingerichtet; nach Änderungen am nativen Code im Bericht sagen, dass ein Test auf dem Handy aussteht, und welche Schritte Jonas dort machen soll.

## 3. Nachprüfen

Prüfe das Ergebnis auf einem anderen Weg als dem, auf dem du es erzeugt hast:

- **Nach echtem Neuladen** ist der Zustand noch da (gespeichert, nicht nur im Speicher der Seite).
- **Über die API oder die Datenbank** stimmt, was gespeichert ist (Rezepte „API lesen“ und „Datenbank“).
- **Konsole und Netzwerk**: `read_console_messages` mit `onlyErrors`, `read_network_requests` mit `urlPattern: "/api/"` direkt nach jedem Schritt; der Puffer hält nur 500 Einträge und füllt sich mit Vite-Modulen. Erwartet und kein Fund: eine 502, wenn die Seite vor dem Backend lud, und 401 vor dem Login. Alte Meldungen früherer Seitenaufrufe bleiben im Puffer stehen.
- **Nutzertrennung**, wenn die Änderung Daten berührt: ein zweites Konto sieht und ändert nichts vom ersten (Rezept „Zweites Konto“).
- **Ehrlichkeit**: Ist jeder Schritt wirklich über die Oberfläche gelaufen? Wenn nicht, gilt der Ablauf als nicht geprüft.

## Wenn etwas scheitert

Fehler beheben und dieselbe Prüfung erneut laufen lassen. Nach drei Runden ohne Erfolg aufhören und Jonas holen: Was wurde versucht, was ist der Stand, was ist die Vermutung. Weiterzuprobieren kostet dann meist mehr, als es bringt, und deutet auf einen falschen Ansatz.

Hakt die Prüfung selbst (Start dauert ewig, ein Schritt hier stimmt nicht mehr, ein Port ist belegt), diesen Skill verbessern, statt drumherum zu arbeiten. Er ist das Werkzeug für jede künftige Prüfung.

## Festhalten

Ein Ablauf, der einmal von Hand geprüft ist, wird ein Playwright-Test in `frontend/e2e/`, damit er nicht beim nächsten Umbau still kaputtgeht. Vorhandene Specs und `e2e/fixtures.ts` zeigen das Muster: frische Datenbank pro Test, angemeldeter Testnutzer, Prüfen über die echte API. Wackelige Tests nicht mit Wiederholungen oder Wartezeiten grün machen, sondern die Ursache finden.

## Bericht

Schließe mit diesem Bericht ab, auch wenn alles bestanden hat:

```markdown
## Geprüft
| Ablauf | Oberfläche | Ergebnis | Nachweis |
|---|---|---|---|
| Quest anlegen und abhaken | Desktop hell, 375 px dunkel | bestanden | Screenshots; nach echtem Neuladen noch da; API zeigt `completed: true` |

## Befehle
`npm test` in backend: 412 bestanden. `E2E_WEBKIT=1 npx playwright test --project=webkit --project=mobile-webkit e2e/todos.spec.ts`: 10 bestanden, 2 übersprungen (bekannt, siehe WebKit-Abweichungen).

## Auffällig
- Abbrechen im Dialog „Neue Quest“ leert den Titel nicht.

## Nicht geprüft
- Echtes iPhone und Android-Gerät (Gesten betroffen).
```

Schreib nichts als bestanden, was du nicht mit einem Nachweis in dieser Tabelle belegen kannst. „Nicht geprüft“ ist ein ehrliches Ergebnis; ein unbelegtes „geht“ ist keins.

## Aufräumen

Server stoppen (`preview_stop` oder die Hintergrund-Befehle), Fenstergröße mit `preset: "desktop"` zurücksetzen, den E2E-Compose herunterfahren. Der Compose der Entwicklung darf laufen bleiben; sag im Bericht, dass er läuft. Testkonten in der Entwicklungsdatenbank stören nicht, nenne sie im Bericht.
