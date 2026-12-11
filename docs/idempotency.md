# Keine doppelten Änderungen nach einem Verbindungsabbruch

Eine Änderung, die die App ein zweites Mal sendet, wirkt nur einmal. Der Anlass: Im Zug eine Quest im Schnell-Anlegen erstellt, die Verbindung riss kurz ab, und die Quest stand danach zweimal auf dem Tag.

## Wie das Doppelte entstand

1. `POST /todos` erreichte den Server, die Quest wurde gespeichert, aber die Antwort kam nicht mehr an.
2. `fetch` scheiterte mit einem `TypeError`, `api/http.ts` meldete „Keine Verbindung“. Schnell-Anlegen setzte den Text zurück ins Feld (so verliert niemand, was er getippt hat).
3. Nach dem Wiederverbinden drückte die Person Enter, und der Server legte eine zweite, gleiche Quest an.

`useQuestFromText` merkte sich zwar, welche neue Kategorie oder Kampagne ein Versuch schon angelegt hatte, aber nur, wenn deren Antwort ankam. Eine verlorene Antwort konnte die App nicht von „nicht angekommen“ unterscheiden. Das gilt für jede Änderung, nicht nur für Quests: eine Stoppuhr, ein Daily, ein Import. Die App kennt keine eigene Warteschlange und der Service Worker (`public/sw.js`) wiederholt nichts. Doppeltes entsteht also nur, wenn die Person erneut auslöst.

## Weg: ein Schlüssel pro Handlung

Jede Änderung (alles außer GET/HEAD) sendet `Idempotency-Key: <UUID>`. Der Server führt eine Änderung mit demselben Schlüssel derselben Person nur einmal aus und gibt bei jeder Wiederholung die erste Antwort zurück.

Warum ein Schlüssel und keine Ids, die die App selbst vergibt: Die Tabellen zählen ihre Ids in der Datenbank hoch, und viele Änderungen legen gar keine Zeile an (Stoppuhr starten, verschieben, Import). Ein Schlüssel im Kopf der Anfrage deckt alle Routen an einer Stelle ab, ohne Schema oder DTOs der einzelnen Funktionen zu ändern.

### Frontend (`api/idempotency.ts`, `api/http.ts`)

- Jede Änderung bekommt einen neuen Schlüssel.
- Scheitert sie (keine Antwort, Serverfehler, Ablehnung), merkt sich die App den Schlüssel für genau diese Änderung: Methode, Pfad und Body. Den Body behält sie nur als Prüfsumme.
- Wird dieselbe Änderung erneut gesendet, etwa der zurückgesetzte Text mit Enter, geht sie mit demselben Schlüssel hinaus. Kam der erste Versuch an, antwortet der Server mit der schon angelegten Quest. Kam er nicht an, legt er sie jetzt an.
- Nach einer Antwort ist die Handlung abgeschlossen: Dieselbe Quest noch einmal anzulegen ist eine neue Handlung mit neuem Schlüssel.
- Gemerkte Schlüssel verfallen eine Stunde nach dem ersten Versuch (höchstens 100). Sie liegen nur im Speicher der geöffneten App.
- So gilt das ohne Zutun jeder Aufrufer, auch für die neue Kategorie und Kampagne, die `useQuestFromText` vor der Quest anlegt.

Grenze: Eine Änderung, die bei jedem Versuch einen anderen Body hat (zum Beispiel einen Zeitstempel des Geräts), bekommt jedes Mal einen neuen Schlüssel. Eine absichtlich gleiche Änderung direkt nach einem Fehlschlag gilt als Wiederholung.

### Backend (`src/idempotency/`)

`IdempotencyInterceptor` (global) greift bei angemeldeten Änderungen mit dem Kopf. Ohne den Kopf (ältere App-Versionen) und auf öffentlichen Routen (Anmeldung) läuft alles wie bisher.

1. **Reservieren**: `INSERT … ON CONFLICT DO NOTHING` in `idempotency_keys` mit Schlüssel `(userId, key)`, Prüfsumme von Methode, Pfad und Body sowie leerer Antwort. Eine Zeile, die älter als ein Tag ist, darf dabei überschrieben werden.
2. **Ausführen**: Nur die Anfrage, die reserviert hat, läuft durch den Controller.
3. **Erfolg**: Die Antwort wird gespeichert (`answer = {"body": …}`). Klappt das Speichern nicht, bekommt die Person trotzdem ihre Antwort. Eine Wiederholung erhält dann 409 statt einer zweiten Ausführung.
4. **Fehler**: Die Reservierung wird gelöscht. Weil Änderungen in einer Transaktion laufen, die zurückgerollt wird, darf der nächste Versuch mit demselben Schlüssel neu laufen.
5. **Wiederholung**: Findet sie eine fertige Antwort, gibt sie diese mit demselben Status zurück. Läuft der erste Versuch noch (gleichzeitige Doppelte), wartet sie bis zu 5 s darauf und antwortet dann wie er. Verschwindet die Reservierung, weil der erste scheiterte, läuft sie selbst. Danach gibt es 409 `IDEMPOTENCY_IN_PROGRESS`.
6. **Gleicher Schlüssel, andere Änderung**: 422 `IDEMPOTENCY_KEY_REUSED`. Die App vergisst den Schlüssel dann.

Ungültige Schlüssel (nicht 8 bis 100 Zeichen aus `A–Z a–z 0–9 _ -`) lehnt der Server mit 400 ab.

### Getrennte Personen

Jede Abfrage nennt `userId`. Der Primärschlüssel ist `(userId, key)`. Derselbe Schlüssel bei einer anderen Person ist ein anderer Eintrag, der weder deren Antwort zurückgibt noch ihre Änderung blockiert. Beim Löschen eines Kontos verschwinden die Einträge mit (`ON DELETE CASCADE`).

### Aufräumen

`IdempotencyWorker` löscht stündlich Einträge, die älter als ein Tag sind, Person für Person. Scheitert das Löschen für eine Person, laufen die anderen weiter. In Tests (`NODE_ENV=test`) ist er aus.

## Migration

`1798800000000-IdempotencyKeys` legt nur die neue Tabelle `idempotency_keys` mit Index auf `createdAt` an. Sie ändert keine bestehenden Daten. Die Tabelle ist nicht im Datenexport (`data-export.md`).

## Tests

- Backend-Unit: `src/idempotency/*.spec.ts`
- Backend-E2E (Supertest): `test/idempotency.e2e-spec.ts`. Geprüft werden zweimal gesendet, gleichzeitig gesendet, zwei Personen mit demselben Schlüssel, ein neuer Versuch nach einem Fehler, ein anderer Body mit demselben Schlüssel, Ablauf nach einem Tag und eine wiederholte Stoppuhr.
- Frontend: `src/api/idempotency.spec.ts`, darunter der Zug-Fall über `useQuestFromText` mit verlorener Antwort.
