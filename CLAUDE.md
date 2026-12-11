# Habit-Tracker: Hinweise für Claude

## Befehle

Aus der Wurzel des Repos, Node nach `.node-version`. Backend (NestJS, `backend/`) und Frontend (Vue/Vite/Capacitor, `frontend/`) haben je eigene `package.json`, es gibt keine in der Wurzel.

| Zweck | Befehl |
|---|---|
| Installieren | `npm ci` in `backend` und in `frontend`, dazu `npx playwright install chromium webkit` in `frontend` |
| Datenbank und Mailpit für die Entwicklung | `docker compose up -d --wait` (Werte aus `.env`, Mails unter http://127.0.0.1:8025) |
| Starten | `npm run start:dev` in `backend` (Port 3000), `npm run dev` in `frontend` (Port 5173) |
| Demo-Konto mit drei Wochen Verlauf | `npm run seed:demo` in `backend`; Zugang steht oben im Skript `backend/scripts/seed-demo.ts` |
| Gezielt prüfen, nach jedem Zwischenschritt | Backend: `npm test -- <Pfad oder Muster>`, `npx tsc --noEmit -p tsconfig.json`, `npm run check:tests`. Frontend: `npm test -- <Datei>`, `npx vue-tsc -b`, für E2E-Dateien `npm run typecheck:e2e`. Android: `./gradlew.bat test --tests '<Klasse>'` |
| Backend prüfen (voll, einmal am Ende) | `npm run lint` (korrigiert mit `--fix` gleich mit), `npm run check:contract`, `npm run check:tests` (Typen der Tests), `npm test`, `npm run build` in `backend` |
| Backend-E2E (Supertest, eigene DB `habit_tracker_test`) | `npm run test:e2e` in `backend` |
| Frontend prüfen (voll, einmal am Ende) | `npm test`, `npm run test:tunnel`, `npm run test:push-worker`, `npm run typecheck:e2e`, `npm run build` in `frontend` |
| Browser-E2E | `docker compose -f compose.e2e.yaml -p habit-tracker-e2e up -d --wait`, Backend bauen, dann `npm run test:e2e` in `frontend`; danach `docker compose -f compose.e2e.yaml -p habit-tracker-e2e down` |
| Gezielt testen (nach Zwischenschritten) | `npx vitest related <geänderte Dateien> --run` in `frontend`; `npm test -- <Name>` und `npm run test:e2e -- <Name>` in `backend` (z. B. `celebrations`); `npm run test:e2e -- e2e/<datei>.spec.ts` in `frontend` |
| Ladezeit messen | Chrome DevTools MCP (global eingerichtet): gegen `npm run build` + `npx vite preview` in `frontend` messen, nicht gegen den Dev-Server, dessen Ladezeit nichts über die echte App sagt |
| Android | siehe `docs/android-test.md`; `./gradlew.bat test assembleDebug` in `frontend/android` |

Nie `npx jest` direkt aufrufen, immer über die npm-Skripte (ES-Module brauchen `--experimental-vm-modules`). Mehr zu den Testebenen: `docs/e2e-and-ci.md`.

Bei Arbeit in mehreren Schritten oder Teilaufgaben (auch für Subagents) läuft nach jedem Schritt nur „Gezielt prüfen“ für die geänderten Dateien. Volle Suiten, Build, Backend- und Browser-E2E laufen einmal am Ende auf dem Branch, der alles zusammenführt. Ein Auftrag an einen Subagent nennt das ausdrücklich; parallele Subagents starten keine Docker-Suiten, weil sie sich die Container teilen.

Prüfen wie ein Nutzer: Skill `verify` (`.claude/skills/verify`). Ein Stop-Hook (`.claude/hooks/stop-checks.mjs`) prüft die Typen der Dateien, die die Session geändert hat, bevor eine Antwort fertig ist; was beim Start schon uncommittet war, zählt nicht.

## Unumkehrbar

Änderungen hieran bekommen einen Test und Jonas' Blick, bevor sie auf `main` landen:

- **Merge auf `main` geht sofort live**: Ist CI grün, deployt `deploy.yml` auf den Server (`docs/deploy.md`).
- **Migrationen** laufen beim Start des Backends von selbst (`migrationsRun: true`), also mit dem Deploy auch auf den echten Daten.
- **Mails** (Anmeldung, Verifizierung, Sicherheitslinks über nodemailer) und **Push-Nachrichten** (web-push, Erinnerungen, Weckruf ans Handy).
- **Daten ersetzen oder löschen**: Import mit „Alles ersetzen“ (`docs/data-export.md`), Löschen von Quests, Kampagnen und Verlauf.

## Änderungen an der Oberfläche

Gilt für neue Bildschirme und jede sichtbare Änderung, nicht für reine Logik, Tests oder Tippfehler.

Arbeite mit dem Skill `impeccable` (`.claude/skills/impeccable`); PRODUCT.md und DESIGN.md gehen jedem eigenen Geschmack vor. DESIGN.md ist sehr lang: Lies den Überblick, die benannten Regeln und die Abschnitte der Komponenten, die der Bildschirm nutzt. Vor einer Änderung an der Oberfläche `reference/craft-floor.md` des Skills lesen.

Bei einem neuen Bildschirm oder Ablauf zuerst mit `shape` klären, welche Entscheidung die Person trifft, welche Zustände es gibt (erster Start, leer, lädt, Fehler, sehr viel Inhalt) und was die eine Hauptaktion ist; erst dann Code, sonst beantwortet der Code die falsche Frage. Vorhandene Komponenten und Tokens aus DESIGN.md und `frontend/src/style.css` nehmen; eine neue Komponente nur, wenn keine passt, und dann in DESIGN.md nachtragen.

Fertig ist es, wenn der Skill `verify` jeden betroffenen Zustand bei 375 px und Desktop-Breite, hell und dunkel, mit Screenshots belegt (was ein Blick zeigt, gesammelt beheben und dann noch einmal hinsehen) und `critique` und `audit` auf dem geänderten Bildschirm gelaufen sind. Was davon offen bleibt, nennst du im Abschluss.
