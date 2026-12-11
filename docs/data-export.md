# Datenexport und Import

Einstellungen › **Meine Daten** (`#/einstellungen?abschnitt=meine-daten`) gibt die eigenen Daten als Datei heraus und nimmt eine eigene Sicherung wieder an.

- **Alles exportieren (JSON):** das ganze Konto in einer Datei, die sich wieder importieren lässt.
- **Tabellen exportieren (CSV):** drei Tabellen für Excel, je ein Button und eine Datei (Logbuch, Erledigte Quests, Daily-Läufe). Eine ZIP-Datei gibt es nicht, weil weder Backend noch Frontend eine ZIP-Bibliothek haben.
- **Importieren:** nur eine Datei aus „Alles exportieren (JSON)“. Nach der Wahl der Datei zeigt ein Dialog die Wahl „Ergänzen“ oder „Alles ersetzen“ und eine Vorschau; erst sein letzter Button ändert etwas.

Code: `backend/src/data-export/`, Frontend `components/DataExportSettings.vue`, `components/ImportDialog.vue`, `composables/useDataImport.ts`.

## Dateiformat

```json
{
  "format": "habit-tracker-export",
  "formatVersion": 3,
  "exportedAt": "2026-12-04T09:30:00.000Z",
  "data": { "categories": [...], "todos": [...], ..., "settings": { ... } }
}
```

Die Felder jeder Liste stehen an einer Stelle: `TABLES` und `SETTINGS` in `export-format.ts`. Dieselbe Beschreibung liest der Export aus der Datenbank und prüft der Import, also können beide nicht auseinanderlaufen.

- Zeitpunkte sind ISO-Texte mit Zone (`2026-12-04T09:30:00.000Z`), Tage `JJJJ-MM-TT`, Uhrzeiten `HH:MM`.
- `id`s verbinden nur die Zeilen derselben Datei (etwa `todos[].parentId`, `habitOccurrences[].scheduleVersionId`). Beim Import bekommt jede neue Zeile eine neue id aus der Datenbank.
- Kein Feld nennt eine Person: `userId` steht nicht in der Datei, und ein `userId` in einer fremden oder bearbeiteten Datei wird nicht gelesen.
- Gelöschte Quests und Dailies (`deletedAt`) gehören dazu, weil Logbuch, Läufe und Challenges auf sie verweisen. Gelöschte Kategorien nicht: Beim Löschen verliert alles seinen Verweis auf sie.
- Die Prüfung verlangt jedes Feld und jede Liste. Ein neues Feld oder eine neue Liste braucht deshalb eine neue Formatversion (`EXPORT_FORMAT_VERSION`), ebenso eine geänderte Bedeutung. Ältere Versionen bleiben importierbar: `export-upgrade.ts` bringt sie vor der Prüfung in die Form der aktuellen, mit dem, was die App ohne den Wert tut. Neuere Versionen weist die App ab („diese App liest die Versionen 1 bis 3“).

### Versionen

| Version | Seit | Neu gegenüber der vorigen |
|---|---|---|
| 1 | Dezember 2026 | |
| 2 | Dezember 2026 | `todos[].targetDate` und `targetKind` (Zieldatum einer Kampagne), `workGoals`, `celebratedDays`, `celebratedCampaigns`, `hintAcknowledgements`, `settings.celebration`, `settings.hint`, `settings.nudge.workStartReminder` |
| 3 | Dezember 2026 | `todos[].timeboxed` (in den Tageskalender gezogen), `todos[].siblingPosition` (Reihenfolge der Unter-Quests einer Quest), `settings.calendar.syncDraggedQuests` (`docs/timebox.md`); später ohne neue Version dazugekommen: `settings.nudge.nudgeHours` (fehlt er, gilt `null`, also wie die Arbeitszeit) und `workGoals[].goals[].custom` (optional, fehlt = wie bisher) |

Eine Datei der Version 1 liest die App so: kein Zieldatum, kein Arbeitsziel, noch kein Moment gefeiert und kein Hinweis verstanden, Feiern und Hinweise mit den Voreinstellungen (alles an), „Arbeitsbeginn ohne Stoppuhr“ an. Eine Datei der Version 1 oder 2 liest sie ohne gezogene Quests, mit der Voreinstellung für den Google-Spiegel (an) und noch ohne Reihenfolge der Unter-Quests: Sie stehen nach ihrem Anlegen, wie damals.

## Tabellen

Alle Tabellen mit Daten einer Person (`userId`, direkt oder über ihre Dailies):

| Tabelle | In der Datei | |
|---|---|---|
| `categories` | `categories` | ohne gelöschte |
| `todos` | `todos` | Quests und Kampagnen mit Hierarchie, Notizen, Ziel-, Kampagnen- (auch Zieldatum) und Board-Feldern |
| `goal_snapshots` | `goalSnapshots` | Verlauf der Burnup-Diagramme, lässt sich nicht nachrechnen |
| `habits` | `habits` | mit Pause, Auslöser (`cueHabitId`, `cueText`), Kampagne |
| `habit_schedule_versions` | `habitScheduleVersions` | |
| `habit_progress_changes` | `habitProgressChanges` | |
| `habit_forecast_places` | `habitForecastPlaces` | |
| `habit_occurrences` | `habitOccurrences` | Läufe mit Notizen |
| `work_logs` | `workLogs` | das Logbuch |
| `reflections` | `reflections` | |
| `day_bests` | `dayBests` | |
| `week_reviews` | `weekReviews` | |
| `month_challenges` | `monthChallenges` | |
| `absences`, `absence_habits` | `absences` (mit `habitIds`) | |
| `weekly_quest_targets` | `weeklyQuestTargets` | |
| `focus_block_entries` | `focusBlockEntries` | Sperrliste und Erlaubt-Liste |
| `work_goals` | `workGoals` | Arbeitsziel je Wochentag, jede Fassung ab ihrem `validFrom` (docs/celebrations.md) |
| `celebrated_days` | `celebratedDays` | welche Momente eines Tages schon kamen („Tag geschafft“, „Arbeitsziel erreicht“) |
| `celebrated_campaigns` | `celebratedCampaigns` | welche abgeschlossene Kampagne schon gefeiert wurde |
| `hint_acknowledgements` | `hintAcknowledgements` | „Verstanden“ je Hinweis (docs/hints.md) |
| `nudge_settings` | `settings.nudge` | mit „Arbeitsbeginn ohne Stoppuhr“ |
| `postpone_settings` | `settings.postpone` | |
| `focus_block_settings` | `settings.focusBlock` | ohne `updatedAt`, das der Import neu setzt |
| `day_best_settings` | `settings.dayBest` | |
| `celebration_settings` | `settings.celebration` | Schalter für Feiern und die Meldung zum Arbeitsziel |
| `hint_settings` | `settings.hint` | Hinweise an oder aus |
| `calendar_settings` | `settings.calendar` | ob ins Logbuch gezogene Quests im Google Kalender stehen |

Die gefeierten Momente gehören dazu, damit nach einem Umzug ein Moment, der schon kam, nicht ein zweites Mal kommt (The Earned-Moment Rule).

Bewusst nicht in der Datei:

| Tabelle | Warum |
|---|---|
| `users`, `auth_sessions`, `auth_tokens`, `auth_rate_limits` | Anmeldedaten (Passwort-Hash, Sitzungen, Tokens) gehören nie in eine Datei |
| `push_subscriptions`, `push_deliveries` | Schlüssel eines Geräts und Zustellstand; ein anderes Gerät braucht eigene |
| `wake_tokens` | Weckruf ans Handy, an ein Gerät und seine Sitzung gebunden; das Gerät meldet sich nach der Anmeldung neu an |
| `idempotency_keys` | Schlüssel gegen doppelte Änderungen, nach einem Tag ohne Wert (`docs/idempotency.md`) |
| `calendar_connections`, `calendar_oauth_states` | Google-Tokens |
| `external_calendars`, `external_events` | Kopie aus Google, die der Abgleich neu liest |
| `calendar_links` | Verknüpfungen mit Ereignissen in Google; nach einem Import müsste der Kalender neu verbunden werden |
| `timers` | Stoppuhr: nur, was gerade läuft; Gemessenes steht im Logbuch |
| `focus_blocks` | laufende und vergangene Sperren, wie die Stoppuhr flüchtig |
| `nudge_days_off` | „Heute frei“ gilt nur für den einen Tag |

`backend/src/data-export/export-coverage.spec.ts` hält beide Listen ehrlich: Jede Tabelle aus einer Entity-Datei steht entweder in der Datei oder in der Liste oben, und jede Spalte einer mitgenommenen Tabelle ist ein Feld der Datei oder ausdrücklich ausgenommen (Besitzer `userId`, Datenbank-ids, vom Import gesetzte Zeitstempel). Bringt eine Funktion eine neue Tabelle oder Spalte mit, schlägt der Test fehl, bis sie hier eingeordnet ist.

Einstellungen, die nur im Browser liegen (Darstellung, Töne, Fokus-Klänge, Spracheingabe, Tastenkürzel), sind je Gerät und nicht auf dem Server; sie bleiben außen vor.

## Import

`POST /import/preview?mode=merge|replace` und `POST /import?mode=…&token=…`, der Body ist jeweils die Datei selbst.

1. **Prüfen, bevor etwas die Datenbank berührt** (`export-validation.ts`): `format` und `formatVersion`, jedes Feld jeder Zeile, eindeutige ids, jeder Verweis auf eine Zeile derselben Datei, keine Kreise in der Quest-Hierarchie. Die Meldung nennt die ersten fünf Fehler auf Deutsch („„todos“, Eintrag 4, Feld „title“: …“) und zählt den Rest.
2. **Vorschau:** zählt je Art, was dazukommt, was schon da ist und was die Datenbank jetzt hält. Der Planer (`import-plan.ts`, `planImport`) ist rein; der Import schreibt genau, was er geplant hat. Die Vorschau gibt ein `token` zurück (SHA-256 aus Wahl und Datei). Der Import läuft nur mit dem Token seiner Vorschau, sonst 409 „Wähl die Datei noch einmal aus“.
3. **Import:** eine Transaktion unter der Sperre der Person (`UserUnitOfWork.run`). Alles oder nichts: Verletzt eine Zeile eine Regel der Datenbank (etwa `CHK_todos_completed`), wird alles zurückgerollt und die Meldung nennt die Regel.

Danach melden die Live-Updates allen offenen Apps der Person die Änderung (docs/live-sync.md); die App selbst ruft `notifyDataChanged()` und liest die Einstellungen auf der Seite neu.

### Ergänzen

Übernimmt nur, was noch nicht da ist; nichts wird geändert oder gelöscht. Ein Eintrag gilt als **schon vorhanden**, wenn das Konto einen Eintrag derselben Art mit demselben natürlichen Schlüssel hat:

| Art | Schlüssel |
|---|---|
| Quests und Kampagnen | Titel und `createdAt` (auch gelöschte) |
| Dailies | Titel und `createdAt` (auch gelöschte) |
| Kategorien | Name, ohne Groß- und Kleinschreibung (nur nicht gelöschte) |
| Logbuch | `startedAt` und `endedAt` |
| Reflexion, Das Beste | Tag |
| Wochenrückblick | Woche (Montag) |
| Monats-Challenge | Monat: höchstens eine je Monat, auch bei anderem Titel |
| Läufe | Daily und `scheduledDate` |
| Auszeit | erster und letzter Tag |
| Wochenziel | `validFrom` |
| Fokus-Sperre | Liste, Art und Wert |
| Arbeitsziel | `validFrom` |
| Gefeierter Tag | Tag und Anlass |
| Gefeierte Kampagne | die Kampagne (neu, oder ihr vorhandenes Gegenstück, wenn es noch keine Feier hat) |
| Verstandener Hinweis | Hinweis-id |

Vorhandenes wird übersprungen, nicht aktualisiert. Neue Einträge bekommen neue ids; jeder Verweis (`parentId`, `categoryId`, `goalHabitId`, `habits.campaignId`, `cueHabitId`, `occurrence.habitId`, Ziele im Logbuch, Dailies einer Auszeit oder Challenge) läuft über eine Zuordnung von Datei-id zu Datenbank-id. Ein Verweis auf einen übersprungenen Eintrag zeigt auf dessen vorhandenes Gegenstück; eine neue Unter-Quest einer vorhandenen Kampagne landet also unter dieser.

Ein **vorhandenes Daily behält seinen Plan**: Zeitpläne, Fortschrittswechsel und vorgemerkte Plätze aus der Datei kommen nur mit einem neuen Daily. Seine Läufe werden nur zugeordnet (Daily und Tag), damit Logbuch-Einträge darauf zeigen können; ein Lauf ohne Gegenstück bleibt weg, weil er sonst zwei Zeitpläne mischen würde. Ebenso bleibt ein Logbuch-Eintrag weg, dessen Lauf wegbleibt oder dessen Ziel schon in der exportierten Datei fehlte. Die Vorschau zählt solche Zeilen als „ohne Bezug, bleiben weg“.

Einstellungen (Erinnerungen bei Ablenkung, Verschieben, Fokus-Sperre, Das Beste, Feiern, Hinweise) bleiben beim Ergänzen, wie sie sind.

Die Vorschau zählt die Arbeitsziele mit („Arbeitsziele“). Gefeierte Momente und verstandene Hinweise zählt sie nicht: Sie sind Buchführung wie die Einstellungen und kommen mit.

### Alles ersetzen

Der letzte, rote Schritt hinter der Vorschau („Ja, alles ersetzen“, The Last-Step-Red Rule). Die Vorschau stellt je Art gegenüber, was jetzt im Konto ist und was danach drin ist. In derselben Transaktion löscht der Import alle oben als „in der Datei“ genannten Tabellen der Person, dazu ihre Stoppuhren, Sperren und Kalender-Verknüpfungen, und schreibt dann die Datei in das leere Konto (derselbe Planer mit leerem Bestand) samt ihren Einstellungen. Eine Einstellung, die in der Datei `null` ist, fällt auf die Voreinstellung zurück.

Abgelehnt (409, und schon in der Vorschau genannt) wird es,

- solange eine Stoppuhr läuft oder pausiert: Ersetzen würde sie mitlöschen;
- solange Google Kalender verbunden ist: Ohne die Verknüpfungen kämen die Termine aus dem Kalender beim nächsten Abgleich als neue Quests zurück. Nach dem Trennen (das die Verknüpfungen ohnehin löscht) geht es.

## CSV

`GET /export/csv?table=logbook|quests|runs`. UTF-8 mit BOM, Semikolon, CRLF, damit deutsches Excel sie per Doppelklick richtig öffnet. Tage ISO (`JJJJ-MM-TT`), Uhrzeiten `HH:MM` in Berliner Zeit wie in der App. Ein Text, der mit `=`, `+`, `-`, `@` beginnt, bekommt ein `'` davor, damit Excel ihn nicht als Formel ausführt.

- **Logbuch:** Datum; Start; Ende; Minuten; Art (Quest/Daily); Titel; Kampagne. Die Kampagne folgt derselben Regel wie die Kampagnen-Stunden (`TodoAncestry`).
- **Erledigte Quests:** Titel; Kampagne; Erledigt am; Erledigt um; Geplante Minuten; Geloggte Minuten (Summe des Logbuchs dieser Quest). Ohne gelöschte Quests.
- **Daily-Läufe:** Daily; Datum (Tag des Laufs); Status; Geloggte Minuten. Status ist „erledigt“, „übersprungen“ (von Hand), „verpasst“ (Fenster abgelaufen) oder „pausiert“ (lief während einer Pause ab). Offene und abgesagte Läufe fehlen.

## API

| Route | |
|---|---|
| `GET /export` | JSON mit `Content-Disposition: attachment; filename="habit-tracker-JJJJ-MM-TT.json"` |
| `GET /export/csv?table=…` | `text/csv`, Dateiname `logbuch-…`, `erledigte-quests-…`, `daily-laeufe-…` |
| `POST /import/preview?mode=…` | `{ mode, token, exportedAt, kinds: [{ kind, incoming, added, present, left, current }], refusal }` |
| `POST /import?mode=…&token=…` | `{ mode, kinds }` |

Schreibende Routen gehen durch dieselbe Prüfung wie alle (exakter `Origin`, `Content-Type: application/json`, Sitzung). Die Importrouten nehmen bis 20 MB: `configure-app.ts` liest ihren Body vor Nests eigenem Parser mit diesem Limit, aber nur für einen POST vom eigenen `Origin`; alles andere fällt auf die üblichen 100 kB. Zu groß gibt 413, kein JSON 400, jeweils mit deutscher Meldung. nginx (`frontend/nginx.conf`) erlaubt für `/api/import` 21 MB statt der voreingestellten 1 MB. Steht davor ein weiterer Proxy mit eigenem Limit, muss er dasselbe erlauben.

## Nutzertrennung

- Der Export liest jede Zeile über `userId` der angemeldeten Person, Läufe, Zeitpläne und Fortschritt über ihre eigenen Dailies, in einem Lese-Snapshot (`UserUnitOfWork.read`).
- Der Import schreibt nur mit `userId` der angemeldeten Person; ids und Personen aus der Datei erreichen die Datenbank nie. Jeder Verweis zeigt entweder auf eine Zeile, die derselbe Import angelegt hat, oder auf ein Gegenstück im eigenen Konto.
- „Alles ersetzen“ löscht nur über `"userId" = $1` oder die eigenen Dailies; eine Zeile einer anderen Person kann nicht darunterfallen.
- `backend/test/data-export.e2e-spec.ts` prüft mit zwei Konten: Der Export von A enthält nichts von B, „Alles ersetzen“ durch A lässt B unverändert, „Ergänzen“ ordnet Verweise richtig zu, eine Runde aus Export und „Alles ersetzen“ in ein frisches Konto ergibt dieselben Daten (auch Zieldatum, Arbeitsziele, Feiern und Hinweise), eine Datei der Version 1 lässt sich noch importieren, und fremde, neuere, kaputte oder zu große Dateien ändern nichts.

## Oberfläche

Der Ablauf ist ein einziger Zustand (`ImportState` in `useDataImport.ts`): `idle` → `reading` → `invalid` oder `previewing` → `preview` → `importing` → `done`, bei einem Fehler `failed`. Jeder Schritt hält Datei, Wahl und Vorschau, sodass ein Fehler sichtbar bleibt und „Ergänzen“ oder „Ja, alles ersetzen“ gleich noch einmal geht. Ein Wechsel der Wahl lädt die Vorschau neu; nur die neueste kommt an. Die App prüft Größe, JSON, Format und Formatversion (`READABLE_FORMAT_VERSIONS` in `types/data-export.ts`, per `npm run check:contract` an die Liste des Backends gebunden) schon vor dem Hochladen, der Server prüft alles noch einmal.

Downloads holt die App per `fetch` als Datei (`requestFile` in `api/http.ts`), damit eine Ablehnung als Satz unter den Buttons steht statt als Fehlerseite. In der Android-Hülle ist das Speichern so noch nicht geprüft.
