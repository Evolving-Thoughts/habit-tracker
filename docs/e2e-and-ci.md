# Browser-E2E und CI

**Authentifizierung:** Die Browser-Tests erstellen und verifizieren nun Testnutzer über eine separate Mailpit-Mailbox. Details und Einrichtung: [Anmeldung und Nutzertrennung](auth-and-ownership.md).

Die ursprüngliche Testgrundlage änderte keine Produkt-API. Der anschließende Auth-Block ergänzt nun Anmeldung und Besitzer-Fremdschlüssel; siehe die verlinkte Anleitung. Stoppuhr, Push und PWA sind inzwischen ebenfalls enthalten und haben eigene Browser-Specs (`timers`, `push`, `pwa` in `frontend/e2e/`).

## Testebenen

- Backend-Jest-Tests: isolierte Regeln, Services und Controller.
- Backend-Supertest-E2E: Nest mit echtem PostgreSQL (`habit_tracker_test`).
  Nest 12 und web-push 4 sind reine ES-Module. Die Jest-Skripte starten Node
  deshalb mit `--experimental-vm-modules`; damit lädt Jest sie per `require(esm)`
  (ab Node 24.9). Direkt aufgerufenes `npx jest` scheitert daran.
- Frontend-Vitest: Komponenten und Zustandsübergänge.
- Playwright: echte Vue-Oberfläche → echtes Nest-Backend → echtes PostgreSQL,
  ohne API-Mocks. API-Aufrufe werden nur zum Anlegen großer Listen und zur
  unabhängigen Prüfung der gespeicherten Ergebnisse verwendet.

Die Feier-Momente (docs/celebrations.md) decken den ganzen Bildschirm ab. Die
Fixture schaltet sie für den Testnutzer deshalb ab; eine Spec, die sie prüft,
schaltet sie mit `test.use({ celebrations: true })` wieder an.

Playwright führt die Abläufe in Desktop-Chromium und mobilem Chromium (Pixel-7-
Emulation) aus. Das ersetzt keinen Test auf einem echten Android-Gerät.

## Lokal starten (PowerShell, ab Repository-Wurzel)

Voraussetzungen: Node **26.13.1** (siehe `.node-version`), npm und Docker Compose.
Die Node-Version erfüllt auch die Anforderungen der vorhandenen Frontend-Abhängigkeiten.

```powershell
# Abhängigkeiten aus den Lockfiles installieren und Backend bauen.
cd backend
npm ci
npm run build
cd ../frontend
npm ci
npx playwright install chromium
cd ..

# Eigene Wegwerf-Datenbank. NICHT mit compose.yaml kombinieren.
docker compose -f compose.e2e.yaml -p habit-tracker-e2e up -d --wait

cd frontend
npm run typecheck:e2e
npm run test:e2e
# Optional: interaktive Ausführung oder letzten Bericht ansehen.
npm run test:e2e:ui
npm run test:e2e:report
cd ..

# Ausschließlich den Test-Container beenden.
docker compose -f compose.e2e.yaml -p habit-tracker-e2e down
```

Playwright startet und beendet Backend und den Gateway der gebauten PWA selbst.
Das Frontend wird automatisch mit `/api` gebaut; die Browser-Tests laufen somit
über denselben Proxy und Service Worker wie beim HTTPS-Tunnel, nicht über Vite/HMR. Normale Entwicklungsserver
auf 3000/5173 können parallel laufen. Die Testports **4310/4173 müssen frei sein**:
vorhandene Server werden absichtlich nicht wiederverwendet. Nach Backend-Änderungen
vor dem nächsten Browser-Test erneut `npm run build` im Backend ausführen.

Unter Linux benötigt der Playwright-Browser außerdem Systembibliotheken;
`npx playwright install --with-deps chromium` installiert sie (wie in CI).

## Datenisolation und Schutz

- Browser-DB: ausschließlich **habit_tracker_browser_e2e**, standardmäßig auf
  `127.0.0.1:55432`; nicht die Entwicklungs-DB und nicht die Backend-E2E-DB.
- Das separate Compose-Projekt nutzt einen eigenen Container mit flüchtigem
  Datenverzeichnis. Seine Beispiel-Zugangsdaten sind ausschließlich lokale Testwerte.
- Der Server-Launcher prüft Testmodus, Kennzeichnung, DB-Namen, Loopback-Host und
  Testports, **bevor** Nest eine Verbindung öffnet oder seine Migrationen ausführt.
- Das Reset-Skript prüft dieselben Werte und zusätzlich `current_database()`.
  Es liest die Tabellen aus der Datenbank (alle des Schemas `public` außer der
  Migrationstabelle) und leert sie in einem einzigen `TRUNCATE`, ohne `CASCADE` und ohne
  einen HTTP-Reset-Endpunkt in der Anwendung; eine neue Tabelle braucht dort keinen Eintrag.
- Jede Testausführung einschließlich Retry beginnt/endet mit sauberen Daten.
  Ein Worker verarbeitet Tests und beide Projekte nacheinander. Kein paralleler
  zweiter Playwright-Lauf gegen dieselbe DB; die belegten Serverports verhindern
  normalerweise schon dessen Start.
- Keine echte DB absichtlich in `habit_tracker_browser_e2e` umbenennen. Auch ein
  Namensschutz ersetzt nicht die eigene Wegwerf-Instanz und lokale Testzugänge.

Falls du eine **andere lokale Testinstanz** verwendest, werden nur diese expliziten
Verbindungswerte übernommen; die Ziel-DB und App-URLs bleiben fest:

```powershell
$env:E2E_DB_PORT = "55433"
$env:E2E_DB_USER = "mein_testuser"
$env:E2E_DB_PASSWORD = "mein_testpasswort"
```

Die Schutzprüfungen laufen auch unabhängig von PostgreSQL:

```powershell
node --test backend/test/browser-e2e/environment.test.cjs
```

## Abgedeckte Browserabläufe

- Todo-Dump: Erstellen, nach Reload lesen, Titel bearbeiten, erledigen/wieder
  öffnen, Löschbestätigung abbrechen und anschließend löschen.
- Heute: geplantes Todo erstellen, Dauer ändern, erledigen/wieder öffnen, löschen.
- Ein Todo aus dem Dump für heute planen und in Heute wiederfinden.
- Ungültige Todo-Erstellung: Formular bleibt offen, keine Daten werden geschrieben;
  Escape stellt den Fokus auf `+` zurück.
- Habit in Heute erstellen, erledigen/wieder öffnen und überspringen/wieder öffnen;
  Status unabhängig über die echte Historien-API prüfen.
- Feste Wochentage und Wochenziel über Formulare anlegen und nach Reload prüfen.
- Einen zukünftigen Typwechsel planen, aktuelle Regel unverändert lassen,
  pausieren/reaktivieren und löschen.
- Zukünftiges Habit vor seinem Start bearbeiten, ohne es in Heute anzuzeigen.
- Lange Listen in allen drei Ansichten: fester zentrierter SVG-Plus-Button, sofort sichtbarer nativer Dialog,
  Titelfokus, Tastaturnavigation ohne Fokus auf Hintergrund-Steuerelemente,
  Escape sowie Scroll-/Fokus-Rückkehr. Browser-Chrome kann im nativen Tab-Zyklus
  kurzzeitig Fokus erhalten; das ist kein Fokus auf die inerte Hintergrundseite.

Kalenderdaten für die Tests kommen aus der laufenden API; zukünftige Termine
werden relativ dazu berechnet. Die Tests frieren nicht nur die Browseruhr ein,
was sie von der Backenduhr entkoppeln würde. Tageswechsel-/DST-Geschäftsregeln
bleiben zusätzlich durch die bestehenden Backend-Tests abgedeckt.

## GitHub Actions

`.github/workflows/ci.yml` läuft bei Pull Requests und Pushes auf `main`:

1. **Backend tests and build**: `npm ci`, `npm run lint`, `npm run check:contract`,
   `npm run check:tests` (Typen der Tests, die Jest nicht prüft),
   Schutzprüfungen, Jest, Build, Supertest mit eigener PostgreSQL-Serviceinstanz.
2. **Frontend tests and build**: `npm ci`, Vitest, Gateway-Tests (`npm run test:tunnel`),
   Push-Worker-Tests (`npm run test:push-worker`), E2E-Typecheck, vue-tsc/Vite.
3. **Browser E2E (desktop and mobile Chromium)**: eigene PostgreSQL-Serviceinstanz
   und Mailpit-Service (SMTP `11025`, Weboberfläche `18025`), Backend-Build,
   Playwright-Chromium installieren und beide Browserprojekte ausführen.

Die Jobs teilen keine Datenbank, und `ci.yml` braucht keine Repository-Secrets.
Secrets nutzt nur der separate Workflow `.github/workflows/deploy.yml`
(`DEPLOY_SSH_KEY`, `DEPLOY_KNOWN_HOSTS`, `DEPLOY_HOST`); siehe [Deploy](deploy.md).
Es wird `pull_request`, nicht `pull_request_target`, verwendet; Berechtigung ist
nur `contents: read`. Neuere Läufe desselben PRs ersetzen ältere.

Der HTML-Bericht wird als `playwright-results` sieben Tage gespeichert. Bei
fehlgeschlagenen Tests enthält das Artefakt außerdem Screenshots, Video und Trace.
CI erlaubt einen Retry; ein Retry beginnt erneut mit leerer DB. Ein Test, der erst beim Retry besteht, bleibt durch `failOnFlakyTests` in CI rot;
den Trace prüfen, statt instabile Tests als erfolgreich zu akzeptieren.

GitHub kann den ersten Lauf abhängig von den Actions-/Organisationsrichtlinien
zur Freigabe anhalten. Branch-Protection wird nicht automatisch verändert:
Nach einem grünen Lauf kannst du die drei Jobnamen exakt wie in `ci.yml`
(`Backend tests and build`, `Frontend tests and build`,
`Browser E2E (desktop and mobile Chromium)`) als erforderliche Checks für `main`
konfigurieren.

## Grenzen dieses Blocks

Anmeldung, Nutzertrennung, Stoppuhr, PWA und Push sind inzwischen integriert.
Firefox/WebKit und echte Mobilgeräte sind nicht Teil dieses Sicherheitsnetzes in CI.
Lokal laufen die Specs mit `E2E_WEBKIT=1` zusätzlich in den Projekten `webkit`
(Desktop Safari) und `mobile-webkit` (iPhone 15); vorher einmal
`npx playwright install webkit`. Der Skill `verify` sagt, wann das nötig ist;
das Deployment läuft getrennt über `deploy.yml` ([Deploy](deploy.md)). Die vorhandene pg/TypeORM-Deprecation-Warnung kann in den
Backend-E2E-Tests weiterhin auftreten; sie wird hier nicht unterdrückt.
