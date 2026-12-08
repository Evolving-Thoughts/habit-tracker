# Das Handy wecken, wenn sich anderswo etwas ändert

Live-Sync (`live-sync.md`) bringt jede Änderung sofort in jede **offene** App
derselben Person. Ist die Android-App zu oder im Hintergrund, kappt Android
diese Verbindung. Was das Handy außerhalb der App zeigt, wäre dann bis zum
nächsten Durchgang der Erinnerungen (bis zu 15 Minuten) alt: die
Stoppuhr-Benachrichtigung, das Heute-Widget, die Erinnerungen. Eine am PC
beendete Stoppuhr stünde noch in der Leiste.

Deshalb weckt der Server die Handys der Person nach jeder Änderung über
Firebase Cloud Messaging (FCM). Der Weckruf trägt nichts als „changed“; das
Handy fragt danach mit seiner eigenen Sitzung, wie bei jedem Durchgang.

## Entscheidung

**Kontext.** In `native-notifications.md` stand FCM als nächster Schritt,
falls die Lücke im Alltag spürbar wird. Sie wurde spürbar: Änderungen sollen
in beide Richtungen sofort zu sehen sein, auch auf dem Handy außerhalb der
App.

**Entscheidung.**

1. FCM nur als Weckruf, nicht als zweiter Transport für Meldungen. Die
   Regeln der Erinnerungen bleiben auf dem Server, das Planen bleibt beim
   Handy. Ein Weckruf löst genau den Durchgang aus, den sonst der
   15-Minuten-Alarm auslöst, plus das Auffrischen der Widgets.
2. Ohne Firebase-SDK auf dem Server: Die HTTP-v1-API mit einem Dienstkonto
   (`backend/src/wake/fcm.transport.ts`), ein signiertes JWT für eine Stunde
   Zugang, je Weckruf ein POST.
3. Ohne Capacitor-Plugin auf dem Handy: ein eigener
   `FirebaseMessagingService` (`frontend/android/.../wake`), weil ein
   Datenweckruf bei geschlossener App die Seite nie erreicht.
4. Beides ist abschaltbar: Ohne `FCM_SERVICE_ACCOUNT_FILE` sendet der
   Server nichts, ohne `google-services.json` hat die APK keinen Token.
   Dann gilt der 15-Minuten-Durchgang wie bisher.

**Folgen.** Ein Firebase-Projekt und ein Dienstkonto-Schlüssel auf dem
Server (nie in git). Die App hängt für das sofortige Auffrischen an
Google-Diensten; ohne sie läuft alles wie vorher, nur langsamer.

## Weg

1. **Token.** Nach dem Anmelden fragt die Seite das Plugin `Wake` nach dem
   FCM-Token des Handys (`composables/native-wake.ts`) und gibt ihn mit
   `PUT /api/wake/token` an den Server, zusammen mit ihrer `X-Client-Id`.
   Das geschieht bei jedem Start der App und wenn Firebase den Token
   erneuert.
2. **Speichern.** `wake_tokens` hält den Token, seinen Hash (eindeutig), die
   Person, die Sitzung und die Client-Id. Der Token selbst wird nie
   mitgelesen (`select: false`). Abmelden oder eine abgelaufene Sitzung
   beenden ihn (Fremdschlüssel mit `ON DELETE CASCADE`), deshalb gibt es
   keine Route zum Vergessen.
3. **Auslösen.** `LiveService.notify` meldet jede Änderung auch an
   `WakeService.changed`: jeden erfolgreichen Schreibzugriff (über
   `LiveInterceptor`) und jeden Kalender-Abgleich.
4. **Bündeln.** Mehrere Änderungen innerhalb von 2 Sekunden
   (`WAKE_DEBOUNCE_MS`) ergeben einen Weckruf je Handy. Ein Handy, das alle
   diese Änderungen selbst gemacht hat (seine Client-Id ist der einzige
   Ursprung), wird nicht geweckt. Ausnahme: Starten, Pausieren, Fortsetzen
   und Stoppen der Stoppuhr (`@WakesNow()` an den Routen in
   `TimersController`) wecken sofort, weil das Handy die Stoppuhr gleich in
   der Benachrichtigung zeigt; was schon wartete, geht mit. Live gemessen
   kamen Start und Stopp mit Wartezeit nach etwa 3 Sekunden an, die
   Zustellung über FCM selbst braucht etwa eine.
5. **Senden.** Je Handy ein Datenweckruf `{type: "changed"}` mit hoher
   Priorität, `collapse_key` `changed` und 15 Minuten Lebensdauer. Ein
   älterer Weckruf lohnt nicht mehr, dann hat der eigene Durchgang des
   Handys schon nachgefragt.
6. **Aufwachen.** `WakeMessagingService` startet den Durchgang der
   Erinnerungen (`ReminderSync`, frischt auch die Stoppuhr-Benachrichtigung
   auf) und `WidgetSync.refreshFromServer`. Firebase lässt dafür etwa 20
   Sekunden.

## Das Widget ohne die Seite

Nur die Seite kennt die genaue Reihenfolge von Heute (Fokus, Termine,
Auslöser). Das Handy frischt die Kopie deshalb nur auf
(`TodayPatch.kt`, `patchedWith`):

- Eine Zeile behält ihren Platz und übernimmt Titel, Uhrzeit und Haken vom
  Server.
- Was anderswo erledigt wurde, rutscht zu den erledigten Zeilen.
- Was gelöscht oder übersprungen wurde, verschwindet.
- Eine Quest oder ein Lauf, die heute neu dazukamen, stehen am Ende der
  offenen Zeilen.
- An einem neuen Tag gilt die Reihenfolge des Servers, bis die App wieder
  aufgeht.

Hat die Seite inzwischen selbst eine Kopie übergeben, gewinnt sie. Beim
nächsten Öffnen stellt die Seite alles an den genauen Platz.

## Grenzen der Personen

- Ein Token gehört dem Konto, das ihn zuletzt mit einer lebenden Sitzung
  angemeldet hat. Hält ihn noch ein anderes Konto mit lebender Sitzung,
  lehnt der Server mit 409 ab. Ist dessen Sitzung abgelaufen, wechselt der
  Token (ein Handy, das das Konto gewechselt hat).
- Ein Weckruf geht nur an Tokens der Person mit lebender Sitzung. Er trägt
  keine Daten, das Handy liest mit seinem eigenen Cookie.
- Jede Person und jedes Handy wird für sich geweckt. Ein toter Token
  (FCM 404 oder `UNREGISTERED`) wird gelöscht, ein anderer Fehler wird
  verworfen. Beides hält niemand anderen auf.

## Einrichten

Einmal je Firebase-Projekt, nur von dir zu erledigen (Konto bei Google):

1. In der [Firebase-Konsole](https://console.firebase.google.com/) ein
   Projekt anlegen, Google Analytics braucht es nicht.
2. Eine Android-App hinzufügen, Paketname `local.habittracker.app`.
   `google-services.json` herunterladen und nach
   `frontend/android/app/google-services.json` legen. Die Datei steht in
   `.gitignore`.
3. Projekteinstellungen → Dienstkonten → „Neuen privaten Schlüssel
   generieren“. Lokal in `backend/.env` `FCM_SERVICE_ACCOUNT_FILE` auf die
   Datei zeigen lassen, außerhalb des Repos.
4. Auf dem Server, in dieser Reihenfolge: Steht `FCM_SERVICE_ACCOUNT_FILE`
   in `.env.production` und die Datei ist nicht lesbar, startet das Backend
   nicht.
   1. Den Schlüssel als `~/habit-firebase/service-account.json` ablegen
      (Ordner `chmod 700`, Datei `chmod 600`). `compose.prod.yaml` hängt
      den Ordner nur lesend als `/app/firebase` ein, ein anderer Ort geht
      über `FIREBASE_HOST_DIR`. Fehlt der Ordner, legt Docker ihn leer an.
   2. Nach einem Deploy mit diesem Mount prüfen, ob der Container ihn lesen
      kann: `docker compose -f compose.prod.yaml --env-file .env.production
      exec backend node -e "JSON.parse(require('fs').readFileSync('/app/firebase/service-account.json','utf8')).client_email && console.log('ok')"`.
   3. Erst dann `FCM_SERVICE_ACCOUNT_FILE=/app/firebase/service-account.json`
      in `.env.production` eintragen und das Backend neu erstellen
      (`… up -d --force-recreate backend`).
5. Die APK neu bauen (`android-test.md`). Ohne `google-services.json`
   wendet Gradle das Google-Services-Plugin nicht an, und die App bleibt
   beim 15-Minuten-Durchgang.

## Dateien

- Backend: `src/wake/` (`wake.service.ts`, `fcm.transport.ts`,
  `wake.controller.ts`, `wake.entity.ts`), Migration
  `1798700000000-WakeTokens`, `src/live/live.service.ts`.
- Android: `wake/WakeMessagingService.kt`, `wake/WakePlugin.kt`,
  `widgets/TodayPatch.kt`, `WidgetSync.refreshFromServer`,
  `WidgetApi.today`.
- Frontend: `native/wake-plugin.ts`, `api/wake.api.ts`,
  `composables/native-wake.ts` (in `App.vue`).
- Tests: `backend/test/wake.e2e-spec.ts`,
  `backend/src/wake/fcm.transport.spec.ts`, `TodayPatchTest.kt`,
  `native-wake.spec.ts`.
