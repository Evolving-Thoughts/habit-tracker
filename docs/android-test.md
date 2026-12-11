# Test-APK fürs Handy

Die APK ist ein Fenster auf einen Server: Sie lädt die Web-App von dort, und die Sitzung gilt wie im Browser. Es gibt zwei Varianten:

- **Live** (Standard): öffnet `https://plan.evolving-thoughts.com`, nur über HTTPS, ohne Klartext-Verkehr. Funktioniert überall mit Internet, auch die Benachrichtigungen.
- **WLAN-Dev**: öffnet den Dev-Server auf dem PC über `http://…` (`CAP_SERVER_URL`). Nur dann ist Klartext erlaubt. Änderungen am Frontend sind ohne neue APK sofort sichtbar.

`capacitor.config.ts` nimmt `CAP_SERVER_URL`, sonst die Live-Adresse; `cleartext` gilt nur für eine `http://`-Adresse.

Die Fokus-Sperre (siehe `focus-block.md`), die Benachrichtigungen (siehe `native-notifications.md`) und die Wiedergabe der Fokus-Klänge gehören zur APK selbst: Nach Änderungen am Android-Code (`frontend/android`) braucht es eine neue APK, in beiden Varianten.

## Voraussetzungen

- Handy mit Android 8.0 oder neuer (`minSdk` 26). Gebaut wird gegen Android 17 (`compileSdk` und `targetSdk` 37).
- Capacitor 9: Gradle 9.8.2 (lädt der Wrapper selbst), Android Gradle Plugin 9.4.1, Kotlin kommt mit dem Plugin. Im SDK-Manager muss die Plattform 37 installiert sein.
- JDK 21. Am einfachsten das mitgelieferte JBR von Android Studio ab 2026.1.4 (`JAVA_HOME` wie unten); CI nimmt Temurin 21.
- Node 24 oder neuer für die Capacitor-CLI (das Projekt nutzt 26, siehe `.node-version`).

Ein Hauptversionssprung von Capacitor ändert auch das Android-Projekt (Gradle, SDK-Stände). Dependabot bringt die `@capacitor/*`-Pakete deshalb in einem gemeinsamen PR; danach `npx cap migrate` laufen lassen und die Anleitung unter capacitorjs.com/docs/updating durchgehen.

Abstand zu Systemleisten und Tastatur hält die App selbst (`KeyboardInsets.java`): ab Android 15 endet die WebView über der Tastatur bzw. der Navigationsleiste. Capacitors eigene Behandlung (`SystemBars.insetsHandling`) ist in `capacitor.config.ts` aus, weil sie das Fenster für die Tastatur ein zweites Mal verkleinern würde.

## Live-APK bauen

```bash
JAVA_HOME="C:/Program Files/Android/Android Studio/jbr" CAP_SERVER_URL=https://plan.evolving-thoughts.com npx cap sync android
```

```bash
cd android && JAVA_HOME="C:/Program Files/Android/Android Studio/jbr" ./gradlew.bat assembleDebug
```

Liegt `android/app/google-services.json` (Firebase, nie in git) vor, weckt der Server das Handy bei Änderungen anderswo sofort (`phone-wake.md`); ohne die Datei baut die APK genauso, nur ohne Weckruf.

`CAP_SERVER_URL` darf hier auch fehlen; die Live-Adresse ist der Standard. Fehlt `android/local.properties`, braucht Gradle den Ort des Android-SDK, meist `sdk.dir=C\:\\Users\\<Name>\\AppData\\Local\\Android\\Sdk`.

## WLAN-Dev-APK

Handy und PC müssen im selben WLAN sein, und Backend und `dev:lan` müssen laufen.

Server starten:

```bash
npm run dev:lan
```

Windows fragt beim ersten Start nach der Firewall. „Private Netzwerke“ erlauben; ist das WLAN als öffentlich eingestuft, kommt das Handy nicht durch.

Das Backend nimmt schreibende Anfragen (auch den Login) nur an, wenn der `Origin` genau `FRONTEND_URL` entspricht. Über `dev:lan` lautet der Origin `http://<PC-Adresse>:5174`, also in `backend/.env` `FRONTEND_URL` auf genau diese Adresse setzen (ohne `/` am Ende) und das Backend neu starten. Sonst schlägt die Anmeldung mit „Ungültiger Request-Ursprung“ fehl. Für die normale Entwicklung danach wieder `http://localhost:5173` eintragen.

Neue APK bauen, nötig bei geänderter PC-Adresse (`ipconfig`):

```bash
CAP_SERVER_URL=http://192.168.178.22:5174 JAVA_HOME="C:/Program Files/Android/Android Studio/jbr" npx cap sync android
```

```bash
cd android && CAP_SERVER_URL=http://192.168.178.22:5174 JAVA_HOME="C:/Program Files/Android/Android Studio/jbr" ./gradlew.bat assembleDebug
```

Ab Android 17 fragt die WLAN-Dev-APK beim ersten Start nach „Geräte in der Nähe“ (Zugriff aufs lokale Netzwerk, `ACCESS_LOCAL_NETWORK`); ohne diese Erlaubnis erreicht sie den PC nicht. Nach dem Erlauben lädt sie die Seite neu. Die Live-APK fragt nie; die Fokus-Sperre braucht sie laut Android-Dokumentation auch nicht, weil DNS (Port 53) zum Server des Netzwerks davon ausgenommen ist.

Grenzen: Unterwegs ohne dieses WLAN lädt die App nicht, und die Benachrichtigungen erreichen den Server nur im WLAN (ohne Antwort zeigt das Handy aus dem zuletzt geholten Plan).

## Ergebnis

Die APK liegt danach unter `frontend/android/app/build/outputs/apk/debug/app-debug.apk`. Die JVM-Tests des Android-Codes (Fokus-Sperre, Cache der Fokus-Klänge, Zurück-Taste, Benachrichtigungen) laufen mit `cd android && ./gradlew.bat test`.

Bricht Gradle unter Windows mit „Unable to establish loopback connection“ ab (Javas Unix-Sockets im Temp-Ordner), hilft ein kurzer eigener Ordner dafür:

```bash
JAVA_TOOL_OPTIONS='-Djdk.net.unixdomain.tmpdir=C:\Users\<Name>\gt' ./gradlew.bat test assembleDebug
```

## Zurück

Capacitor hat ohne das npm-Plugin `@capacitor/app` keine eigene Zurück-Taste, jede Zurück-Geste schloss die App. Das eigene Plugin `BackButton` (`frontend/android/.../back/BackButtonPlugin.java`, `frontend/src/native/back-button-plugin.ts`) nimmt jede Zurück-Taste und Zurück-Geste (auch die vorausschauende ab Android 13) und gibt sie an die Seite. Die Seite (`composables/useBackButton.ts`) macht genau einen Schritt, in dieser Reihenfolge:

1. Ist etwas offen (ein Dialog oder Editor, das Befehlsmenü, ein „…“-Menü, das Blatt „Mehr“), schließt das oberste, genauso wie sein ✕ oder Escape. Ein Dialog, der gerade speichert, bleibt offen. Alles, was sich öffnet, steht dafür in `composables/useOverlayStack.ts`; `ModalDialog`, `ActionMenu` und `AppNavigation` melden sich dort an.
2. Sonst, wenn man in der App von einer Ansicht hierher kam: einen Schritt zurück (`router.back()`). Was nur die Adresse ersetzt (`?tag=`, `?ab=`), ist kein eigener Schritt.
3. Sonst, außerhalb von Heute: nach Heute (ersetzt die Adresse).
4. Sonst (Heute, nichts offen): Android macht sein eigenes Zurück, die App geht in den Hintergrund.

Das Plugin liest die `id` der Antwort mit `optLong`, nicht mit Capacitors `getLong`: Eine kleine Zahl kommt als Integer an, `getLong` gäbe dafür seinen Standardwert zurück, die Antwort ginge verloren und die App schlösse nach 0,8 s trotzdem.

Antwortet die Seite nicht binnen 0,8 s (hängt oder lädt neu), macht Android sein eigenes Zurück; die Logik dafür (`BackPress`) hat JVM-Tests. Eine offene Tastatur schließt Android selbst mit dem ersten Zurück. Als installierte Web-App schließt die Zurück-Geste Dialoge von selbst (`<dialog>`) und Menüs und „Mehr“ über `CloseWatcher`, wo der Browser es kann (Chrome); Ansichten gehen dort über die Browser-Historie zurück.

Am Handy prüfen:

1. App frisch starten (aus den letzten Apps wischen), Heute: Zurück → App geht in den Hintergrund.
2. Heute › Kalender › Questlog, dann Zurück, Zurück: Questlog → Kalender → Heute; noch einmal Zurück → App geht.
3. „Mehr“ öffnen: Zurück schließt nur das Blatt. „Mehr“ › Einstellungen, Zurück → zurück, wo man war.
4. In Heute „…“ an einer Quest: Zurück schließt nur das Menü. „…“ › Bearbeiten (Editor offen): Zurück schließt den Editor, die Ansicht bleibt.
5. Im Editor ein Feld antippen (Tastatur offen): erstes Zurück schließt die Tastatur, zweites den Editor.
6. „Mehr“ › Suchen (Befehlsmenü): Zurück schließt es. Ein Dialog über einem Dialog (z. B. Löschen-Rückfrage aus dem Editor): Zurück schließt nur den oberen.
7. Fokus-Modus aus Heute öffnen, Zurück → Heute.
8. Schritt 3 ist am Handy selten zu sehen (die App startet auf Heute); er greift, wenn die Seite auf einer anderen Ansicht neu lädt, und ist mit Unit-Tests abgedeckt.
9. Mit der Wisch-Geste vom Rand dasselbe wie mit der Taste.

## Fokus-Sperre am Handy einrichten

1. APK installieren, anmelden.
2. Einstellungen › Fokus-Sperre: „Beim Fokus sperren“ einschalten, Soll-Schwelle wählen, Sperrliste füllen („App hinzufügen“ zeigt die installierten Apps; Websites tippen, etwa `youtube.com`).
3. Unter „Auf diesem Gerät“: „Bedienungshilfen öffnen“ → dort „Fokus-Sperre“ einschalten (Android warnt allgemein vor Bedienungshilfen; diese liest nur den Paketnamen der App vorne). Ist der Schalter ausgegraut („Eingeschränkte Einstellung“, ab Android 13 bei nicht aus dem Play Store installierten Apps): Einstellungen › Apps › Habit Tracker › Menü ⋮ › „Eingeschränkte Einstellungen zulassen“, dann noch einmal. Dann „VPN erlauben“ und im Dialog von Android zustimmen.
4. Eine Quest mit Soll ab der Schwelle (oder „Fokus-Sperre: Immer“) im Fokus-Modus starten, eine gesperrte App öffnen: Der Sperrbildschirm erscheint. Eine gesperrte Website im Browser lädt nicht.
5. Prüfen: Soft endet mit der Stoppuhr; Hardcore zeigt die Restzeit und lässt sich nicht aufheben; „Zurück zur Quest“ öffnet den Fokus-Modus.

Steht „Privates DNS“ in den Android-Einstellungen auf einem festen Anbieter, umgeht der Browser den Website-Filter; für den Test auf „Automatisch“ oder „Aus“ stellen.

## Benachrichtigungen am Handy prüfen

Regeln und Aufbau: `native-notifications.md`. Für den Arbeitsbeginn in Einstellungen › Planen und Ziele eine Arbeitszeit für heute eintragen, die in ein paar Minuten beginnt.

1. **Erster Start:** App-Daten löschen (Einstellungen › Apps › Habit Tracker › Speicher › Daten löschen) oder die APK neu installieren, anmelden. Heute zeigt oben „Darf die App dich erinnern?“. „Erlauben“ → Android fragt (ab Android 13). Zulassen: Die Karte ist weg und kommt nach einem Neustart der App nicht wieder.
2. **Nein respektieren:** Daten noch einmal löschen, „Nicht jetzt“: keine Android-Abfrage, die Karte kommt nicht wieder. Einstellungen › Benachrichtigungen zeigt „Erlauben“. Lehnt man dort zweimal ab, steht „Blockiert“ mit dem Weg über die App-Info; „Android-Einstellungen öffnen“ führt zu den Benachrichtigungen der App. Dort erlauben und zurück: „Erlaubt“.
3. **Wecker und Erinnerungen:** Steht unter „Erlaubt“ der Hinweis, „Wecker und Erinnerungen erlauben“ antippen und zulassen; zurück in der App ist der Hinweis weg.
4. **Soll:** Eine Quest mit 1 Minute Soll starten, Handy sperren. Nach einer Minute: „Soll erreicht: <Titel>“, auf dem Sperrbildschirm nur „Soll erreicht“. Antippen öffnet den Fokus-Modus. Wiederholen und vor Ablauf pausieren: keine Meldung.
5. **Anderes Gerät:** Am PC eine Stoppuhr mit 3 Minuten Soll starten, am Handy die App kurz öffnen und wieder schließen, Handy sperren: Die Meldung kommt zum Soll. Noch einmal, aber die Stoppuhr vor dem Soll am PC stoppen: Am Handy kommt nichts.
6. **Arbeitsbeginn:** Ohne laufende Stoppuhr 15 Minuten nach Beginn der Arbeitszeit warten: „Schon dran und nur die Stoppuhr vergessen?“ mit der Fokus-Quest darunter. Antippen öffnet den Fokus-Modus. Sie kommt nur einmal am Tag. Mit laufender Stoppuhr, nach „Heute frei“, in einer Auszeit oder mit dem Schalter in Einstellungen › Benachrichtigungen aus: keine Meldung.
7. **Das Beste und Challenge:** Die Kartenzeit des Besten auf in ein paar Minuten minus eine Stunde setzen (Einstellungen › Das Beste) bzw. die Erinnerungszeit der Challenge auf in ein paar Minuten (Dailies): Die Meldung kommt zur Zeit. Antippen beim Besten öffnet Das Beste mit dem Feld für heute, der Cursor steht darin; bei der Challenge Heute. Wird die Zeile vorher am PC geschrieben oder der Lauf abgehakt, kommt nichts.
8. **Bitte nicht stören:** Den Modus einschalten (ohne Ausnahme für die App), dann ein Soll von 1 Minute starten und das Handy sperren: kein Ton, keine Vibration, kein Aufleuchten. Nach dem Ausschalten des Modus liegt „Soll erreicht“ in der Leiste. Gegenprobe: die App in Android als Ausnahme von „Bitte nicht stören“ eintragen, wiederholen: Die Meldung kommt mit Ton.
9. **Abmelden:** Einstellungen › Konto › Abmelden: keine Meldungen mehr, auch keine schon geplanten.
10. **Neustart:** Ein Soll oder den Arbeitsbeginn planen, Handy neu starten, ohne die App zu öffnen: Die Meldung kommt trotzdem.

## Widgets am Handy prüfen

Regeln und Aufbau: `widgets.md`. Die Kopie kommt von der Seite: Die Web-App mit den Widgets muss auf dem Server laufen, den die APK lädt (oder die WLAN-Dev-APK nehmen).

1. **Shortcuts:** Das App-Symbol lange drücken: „Neue Quest“, „Heute“, „Fokus“. „Neue Quest“ öffnet Heute mit dem Cursor in „Quest hinzufügen“, „Fokus“ den Fokus-Modus. Auch bei geschlossener App und abgemeldet (dann nach dem Anmelden).
2. **Widgets anlegen:** Startbildschirm lange drücken › Widgets › Habit Tracker: „Heute“ und „Neue Quest“ ablegen. Abgemeldet zeigt „Heute“ nur „In der App anmelden“; ein Tipp öffnet die App. (Ein früher abgelegtes Widget „Stoppuhr“ gibt es nicht mehr; der Launcher nimmt es weg oder zeigt es leer, dann entfernen.)
3. **Kopie:** Anmelden, App in den Hintergrund: „Heute“ zeigt den Tag in der Reihenfolge der App, Termine mit Uhrzeit, Erledigtes durchgestrichen unten. Eine Quest in der App abhaken oder am PC ändern (App offen): das Widget folgt nach etwa einer Sekunde.
4. **Abhaken mit Netz:** Im Widget einen Ring antippen: sofort gefüllt; in der App (neu öffnen) ist die Quest erledigt. Ein Daily-Lauf genauso. Noch einmal antippen öffnet sie wieder.
5. **Abhaken ohne Netz:** Flugmodus an, zwei Einträge abhaken: gefüllt. Einen davon gleich wieder antippen: offen, er wird nie gesendet. Flugmodus aus: Der andere ist nach kurzer Zeit auch in der App erledigt, nur einmal (Tageszählung prüfen).
6. **Still zurück:** Flugmodus an, eine Quest im Widget abhaken, am PC dieselbe Quest löschen, Flugmodus aus: Der Haken verschwindet ohne Meldung, sobald die App die neue Kopie abgibt.
7. **Stand:** Die App eine halbe Stunde nicht öffnen: unter „Heute“ steht leise „Stand <Uhrzeit>“.
8. **Stoppuhr-Benachrichtigung** (braucht die Benachrichtigungs-Erlaubnis aus Heute oder Einstellungen › Benachrichtigungen):
   1. In der App eine Stoppuhr starten: Eine leise Benachrichtigung mit Titel und laufender Zeit erscheint, die sich nicht wegwischen lässt (ab Android 14 nur auf dem Sperrbildschirm nicht). Ab Android 16 zeigt die Statusleiste einen Chip mit der Zeit.
   2. „Pausieren“ in der Benachrichtigung: Die Zeit steht sofort, als Text „Pausiert · mm:ss“; nach dem Öffnen der App ist sie dort pausiert, mit derselben Zeit. „Fortsetzen“ genauso, auch im Flugmodus (wird später gesendet).
   3. In der App pausieren: Die Benachrichtigung zeigt genau die Zeit der App und bleibt stehen, auch nach Minuten.
   4. In der App beenden oder die Quest abhaken: Die Benachrichtigung verschwindet.
   5. Am PC beenden, App zu, in der Benachrichtigung „Fortsetzen“: Der Server lehnt ab, die Benachrichtigung verschwindet.
   6. Ein Tipp auf die Benachrichtigung öffnet den Fokus-Modus. Auf dem Sperrbildschirm steht nur „Stoppuhr“, nicht der Titel.
   7. Mit Fokus-Klang: Daneben steht die Medien-Benachrichtigung „Fokus-Klang“, die nur den Klang zeigt.
9. **Neue Quest:** Ein Tipp auf das Widget öffnet Heute mit dem Cursor im Feld.
10. **Hell und dunkel:** Das Gerät auf Dunkel stellen: Die Widgets wechseln mit, Orange bleibt nur auf Ring und Plus.
11. **Abmelden und Kontowechsel:** In der App abmelden: Die Widgets zeigen „In der App anmelden“, die Stoppuhr-Benachrichtigung verschwindet. Mit einem anderen Konto anmelden: Nichts vom ersten Konto ist zu sehen.

## Fokus-Klänge am Handy testen

Die App lädt jeden Klang einmal vom Server in ihren Cache und spielt ihn in einem Mediendienst, also auch bei ausgeschaltetem Bildschirm. Eine neue Version des Klangs lädt sie neu.

1. Neue APK installieren, anmelden, eine Quest im Fokus-Modus öffnen und dort einen Klang wählen.
2. Stoppuhr starten: Der Klang läuft in Schleife, und es erscheint eine Medien-Benachrichtigung „Fokus-Klang“ mit dem Titel des Klangs.
3. Bildschirm ausschalten und eine Minute warten: Der Klang läuft weiter, ohne Lücke an der Schleifenstelle.
4. In der Benachrichtigung (oder in den Mediensteuerungen der Schnelleinstellungen) auf Pause tippen: Der Klang endet, die Benachrichtigung verschwindet, und der Klang-Knopf in der App zeigt „aus“.
5. Klang wieder einschalten, dann die Stoppuhr in der App pausieren: Der Klang endet.
6. Mit Kopfhörern starten und sie abziehen (oder Bluetooth trennen): Der Klang pausiert, statt aus dem Lautsprecher weiterzuspielen; der Knopf zeigt „aus“.
7. Die Lautstärke in der App ändern: Der Klang wird sofort leiser oder lauter.
8. Den Ton am Ende eines Solls abwarten: Er spielt einmal, der Klang läuft daneben weiter.
9. Die App aus den letzten Apps wischen: Der Klang endet mit ihr.
10. App wieder öffnen und in Heute eine Quest abhaken: Der „Erledigt“-Ton spielt. Unter Einstellungen › Feiern und Töne › Töne den Schalter ausschalten und ein Daily abhaken: kein Ton.

Ab Android 13 dürfen Medien-Benachrichtigungen auch ohne die Erlaubnis für Benachrichtigungen erscheinen; die Wiedergabe hängt nicht davon ab.
