# Play Store und App Store

Stand 12.12.2026, Roadmap-Punkt 9. Eine Einschätzung, noch keine Spec. Was hier über Store-Regeln steht, ist der Stand, den wir kennen. Vor dem Bau jeden Punkt gegen die aktuellen Richtlinien von Google und Apple prüfen (`/research`), denn die ändern sich oft.

## Bleibt es bei Capacitor?

**Ja.** Getrennte native Apps (Kotlin/Compose und Swift/SwiftUI) brächten vor allem doppelte Arbeit: Die ganze Oberfläche, ihre Logik und ihre Tests gäbe es dann dreimal (Web, Android, iOS). Der Gewinn wäre klein, denn was die WebView nicht kann, ist schon heute nativ:

| Plugin (`frontend/src/native/`) | Android heute | iOS-Gegenstück |
|---|---|---|
| `reminder-plugin` | lokale Benachrichtigungen, genaue Alarme | `UNUserNotificationCenter` |
| `wake-plugin` (Weckruf) | FCM | APNs (FCM kann auch iOS bedienen) |
| `widget-plugin` | Jetpack Glance, Stoppuhr als laufende Benachrichtigung | WidgetKit, Stoppuhr als Live Activity |
| `speech-plugin` | Erkennung auf dem Gerät | `SFSpeechRecognizer` mit `requiresOnDeviceRecognition` |
| `focus-sound-plugin` | Vordergrund-Dienst für Medien | Audio-Session im Hintergrund |
| `back-button-plugin` | Zurück-Taste | entfällt (Wischgeste) |
| `focus-block-plugin` (Fokus-Sperre) | Bedienungshilfe + lokales VPN | Screen Time API, siehe unten |
| `nudge-plugin` (Anstupser) | Bedienungshilfe erkennt ablenkende Apps | kaum möglich, siehe unten |

Das sind rund 6 000 Zeilen nativer Android-Code, die Oberfläche bleibt eine. Neu bewerten, wenn eines davon eintritt:

- Die Oberfläche fühlt sich in der WebView am iPhone träge an (Ziehen, Scrollen, Tastatur) und lässt sich nicht beheben. Vorher messen, nicht vermuten.
- Die iOS-Teile wachsen so, dass sie eigene native Bildschirme brauchen. Auch dann bleiben es einzelne Bildschirme in der Capacitor-App, kein Neubau.

## Muss vor dem ersten Upload feststehen

- **App-ID.** Heute `local.habittracker.app` (`capacitor.config.ts`, `android/app/build.gradle`). Sie lässt sich nach dem ersten Upload nie mehr ändern. Eine eigene Domain umgekehrt, etwa `de.<domain>.<app>`, und dazu der endgültige Name; „Habit Tracker“ ist im Store nicht unterscheidbar.
- **Signierschlüssel.** Play App Signing einrichten und den Upload-Schlüssel sicher aufbewahren, außerhalb des Repos.

## Pflicht in beiden Stores

- **Konto löschen in der App**, samt aller Daten, dazu für Google eine Webseite dafür. Im Backend habe ich keinen solchen Weg gefunden; das ist eine Löschung, also Test und Jonas' Blick (CLAUDE.md › Unumkehrbar).
- **Datenschutzerklärung und Impressum**, als Seite erreichbar und in der App verlinkt; Datensicherheit bei Google und Datenschutz-Angaben bei Apple ausfüllen (Mikrofon, Kalender, Nutzung anderer Apps).
- **DSGVO:** Vertrag zur Auftragsverarbeitung mit Hoster und Mailversand; welche Daten wohin gehen (Google Kalender, FCM).
- **Store-Eintrag:** Icon, Screenshots, Texte; braucht Logo und Figur (Roadmap 1) und mit dem Englischen (Roadmap 7) einen zweiten Eintrag.
- **Bezahlen:** Kommt je ein Abo, muss es in den Apps über die Käufe der Stores laufen.

## Was schwer wird

### Fokus-Sperre und Anstupser bei Google

Beide nutzen die Bedienungshilfe-Schnittstelle, die Sperre dazu `VpnService`. Google prüft beides eigens: Die Bedienungshilfe braucht eine Erklärung im Play-Konsolenformular und einen deutlichen Hinweis in der App, bevor man sie einschaltet; für Apps, die keine Hilfe für Menschen mit Behinderung sind, ist die Freigabe nicht sicher. Für das VPN gilt eine Liste erlaubter Zwecke. Folgen:

- Früh einen Testlauf in der Play-Konsole (interner Test) mit genau diesen Berechtigungen, bevor viel anderes daran hängt.
- Plan B bereithalten: die Usage-Stats-Berechtigung statt der Bedienungshilfe zum Erkennen der Vordergrund-App, eine Sperre nur über das Overlay, oder eine Store-Fassung ohne harte Sperre.
- **Websites ohne VPN** (Überlegung vom 12.12.2026): Die Bedienungshilfe, die Apps schon sperrt, liest die Adressleiste bekannter Browser und legt den Sperrbildschirm darüber. Das spart die VPN-Erlaubnis und Googles VPN-Prüfung, und Privates DNS oder DNS über HTTPS umgehen die Sperre nicht mehr (`focus-block.md` › Limits). Dafür wirkt es nur in Browsern, deren Adressleiste die App kennt (Chrome, Firefox, Samsung Internet, Edge, Brave …), und ein Browser-Update kann das Auslesen brechen. Mit nativen Apps statt Capacitor hätte das nichts zu tun: Die Plugins sind schon nativer Code und können dieselben Schnittstellen nutzen.

### Fokus-Sperre auf dem iPhone

iOS erlaubt das nur über die Screen Time API (`FamilyControls`, `ManagedSettings`, `DeviceActivity`). Dafür braucht es eine eigene Berechtigung von Apple, die man beantragt. Die Sperrliste wählt man dort in Apples eigenem Auswahldialog, die App sieht keine Namen von Apps; Websites lassen sich über dieselbe API sperren. „Locked“ und „Soft“ lassen sich so nachbauen, die Anstupser (lange in ablenkenden Apps) nur grob über Nutzungsschwellen von `DeviceActivity`.

### Google Kalender

Die Scopes in `backend/src/calendar/google-calendar.client.ts` gelten als sensibel. Ohne Prüfung der App durch Google (Datenschutzseite, Video vom Ablauf, verifizierte Domain) sehen Nutzer einen Warnbildschirm und es gibt eine Obergrenze an Testnutzern.

### Alte App-Versionen gegen ein Backend, das sofort live geht

Heute geht jeder Merge auf `main` sofort live (`deploy.md`), und die Android-App trägt die Web-Oberfläche in sich. Aus dem Store installierte Apps werden nicht alle sofort aktualisiert, also müssen ältere App-Versionen mit dem neuen Backend weiter funktionieren:

- Die API nur abwärtskompatibel ändern (Felder hinzufügen, nicht umbenennen oder entfernen); `npm run check:contract` darauf ausrichten.
- Eine Mindestversion, ab der die App „Bitte aktualisieren“ zeigt.
- Wahlweise Live-Updates der Web-Oberfläche ohne Store (Capacitor Live Updates); die Stores erlauben das, solange sich der Zweck der App nicht ändert.

### Mehr als ein paar Nutzer

Ein Server, eine Datenbank, nächtliche Sicherung (`betrieb.md`, `backup.md`). Für die Stores: Monitoring und Fehlerberichte aus den Apps, Grenzen für Anfragen und Anmeldungen, Mails mit sauberem Absender (SPF, DKIM), damit Bestätigungsmails ankommen.

## Konten und Kosten

- **Google Play:** einmalig 25 US-Dollar. Neue private Entwicklerkonten müssen vor der ersten Veröffentlichung einen geschlossenen Test mit mindestens zwölf Testern über 14 Tage laufen lassen; ein Organisationskonto (braucht eine D-U-N-S-Nummer) ist davon frei.
- **Apple:** 99 US-Dollar im Jahr, ein Mac mit Xcode für Bau und Upload (oder ein Cloud-Dienst für den Bau), ein iPhone zum Testen.

## Reihenfolge

1. Logo und Figur (Roadmap 1), App-ID und Name.
2. Konto löschen, Datenschutzerklärung, Impressum.
3. Interner Test in der Play-Konsole mit Fokus-Sperre und Anstupsern, um die Freigabe früh zu klären.
4. API-Versionierung und Mindestversion, bevor die erste Store-Fassung draußen ist.
5. Englisch (Roadmap 7), dann geschlossener Test und Veröffentlichung im Play Store.
6. iOS: `npx cap add ios`, die Plugins in Swift, Screen-Time-Berechtigung beantragen, TestFlight.
