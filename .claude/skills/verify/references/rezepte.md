# Rezepte für die Prüfung

## Mailpit: Bestätigungslink holen

Mailpit der Entwicklung: Weboberfläche http://localhost:8025, API auf `http://127.0.0.1:8025`.

1. `GET /api/v1/messages` liefert die neuesten Nachrichten mit `ID`, `To` und `Subject`.
2. `GET /api/v1/message/<ID>` liefert die Nachricht; der Link steht im Feld `Text` und endet auf `#verify=<token>`.
3. Den Link im Pane mit `navigate` öffnen. Danach ist das E-Mail-Feld der Anmeldung leer; die Adresse erneut eintippen.

## Echt neu laden

`navigate` auf dieselbe URL und F5 laden die Seite im Pane oft nicht neu. Vor dem Neuladen eine Markierung setzen und den Zeitpunkt merken (nur lesen und markieren, nichts an der App ändern):

```js
window.__verifyMarker = 1; performance.timeOrigin
```

Dann auf eine andere URL navigieren, z. B. `http://localhost:5173/?reload=2#/questlog` (die Zahl jedes Mal ändern). Neu geladen ist die Seite, wenn danach `window.__verifyMarker` `undefined` ist und `performance.timeOrigin` größer.

## API lesen

Im Browser-Kontext der angemeldeten Seite (Cookie gilt), nur lesend:

```js
await fetch("/api/todos").then((r) => r.json())
```

Die Routen stehen in den Controllern unter `backend/src/**/*.controller.ts`.

## Datenbank

In Bash (in PowerShell zerlegt das Quoting Befehle wie `\dt`), aus der Wurzel:

```bash
docker compose exec -T postgres sh -c 'psql -U "$POSTGRES_USER" -d "$POSTGRES_DB" -c "\dt"'
docker compose exec -T postgres sh -c 'psql -U "$POSTGRES_USER" -d "$POSTGRES_DB" -c "SELECT id, title, \"userId\" FROM todos ORDER BY id DESC LIMIT 5"'
```

Spalten sind camelCase und brauchen Anführungszeichen (`"userId"`, nicht `user_id`). Nur lesen; die Entwicklungsdatenbank nicht von Hand ändern.

## Zweites Konto

Für die Nutzertrennung am einfachsten in einem zweiten Pane-Tab (`tabs_create`) registrieren und bestätigen wie beim ersten Konto. Per curl geht es auch, dann mit beiden Headern, sonst antwortet das Backend 403 „Ungültiger Request-Ursprung oder Content-Type.“, was wie eine Besitzerprüfung aussieht, aber keine ist:

```bash
-H "Origin: http://localhost:5173" -H "Content-Type: application/json"
```

Zu prüfen: Das zweite Konto bekommt bei Listen `[]`, bei fremden IDs 404 (gleiche Antwort wie für nicht vorhandene IDs), und die Datenbank des ersten bleibt unverändert. Löschen verlangt zusätzlich einen `confirmationToken`.
