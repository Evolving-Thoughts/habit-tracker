# Planen per Ziehen

Am Desktop (und auf dem quer gehaltenen Handy) steht neben der Liste von Heute der Tageskalender. Eine Zeile oder die Fokuskarte lässt sich in ihn ziehen: Die Quest bekommt den gezeigten Tag und die Viertelstunde unter dem Zeiger, ihre geplante Dauer (Soll) bleibt ihre Länge. Damit wird sie ein Termin und steht in der Liste nach ihrer Uhrzeit zwischen den anderen Terminen.

## Ablauf

- **Ziehen** (`useSortable` mit zwei Ablagezielen: `useDayDrop` für „Auf morgen“, `useTimeboxDrop` für die Bahn des Kalenders `[data-timebox-lane]`). Über der Bahn zeigt der Kalender eine gestrichelte Vorschau mit der Spanne (Start auf 15 Minuten gerastet, Länge = Soll, ohne Soll 30 Minuten, nie über Mitternacht; `utils/timebox.ts`) und darüber die Zeile „Loslassen legt „Bugfixen“ auf 10:30. Escape bricht ab.“ Liegt die Zeit heute schon hinter jetzt, steht dort „…, schon vorbei.“; ablegen geht trotzdem. Escape oder Loslassen außerhalb ändern nichts. Nur offene Quests landen dort; ein Daily-Lauf sagt, dass seine Uhrzeit im Zeitplan steht, ein Google-Termin, dass er bleibt, wo er ist.
- **Zustand** (`Timebox` in `useTimeboxDrop.ts`): `idle` → `dragging` (über dem Kalender mit Start, außerhalb `at: null`) → `saving` (die Vorschau bleibt stehen, bis der Tag neu gelesen ist) → `idle`. Während `saving` nimmt die Bahn keine zweite Quest an.
- **Speichern**: `PATCH /todos/:id` mit `scheduledDate`, `timeOfDay` und `timeboxed: true`. Der Server setzt `dayPosition` wie bei jeder neuen Uhrzeit zurück, also steht der Termin direkt nach dem vorigen Termin auf der Uhr (`day-order.ts`; Beispiel: Zahnarzt 14:00 oben, „Putzen“ auf 13:00 → Putzen steht über dem Zahnarzt).
- **Rückgängig**: Der Toast „„Bugfixen“ um 10:30 eingeplant“ nimmt genau diesen Schritt zurück: Tag und Uhrzeit wie vorher, dazu der alte Platz in der Reihenfolge (`restoreDayPlaces`). Ohne Uhrzeit verliert die Quest auch ihr Merkmal.
- **Im Kalender verschieben** (`DayCalendar.vue`): Der Block eines eigenen offenen Termins zieht sich (Maus nach wenigen Pixeln, Finger nach kurzem Halten, damit Wischen weiter scrollt), seine untere Kante ändert das Soll; 15-Minuten-Raster, die Zeiten stehen live im Block, Escape bricht ab, danach sagt eine Statuszeile das Ergebnis. Das schickt nur `timeOfDay` oder `plannedDurationMinutes`, kein Merkmal. Google-Termine bleiben fest; der Editor der Quest ist der Weg per Tastatur.

## Datenmodell

| Feld | Bedeutung |
|---|---|
| `todos.timeboxed` (boolean, Standard `false`) | Die Quest bekam ihre Uhrzeit durch Ziehen in den Tageskalender. Gesetzt nur, wenn sie vorher keine Uhrzeit hatte (ein vorhandener Termin, der so verschoben wird, bleibt ein gewöhnlicher Termin); gelöscht, sobald sie ihre Uhrzeit oder ihren Tag verliert (`saveQuest` in `quest-commands.ts`). |
| `calendar_settings.syncDraggedQuests` (boolean, Standard `true`, eine Zeile je Person, `userId` als Schlüssel) | Einstellungen › Kalender und Daten › „Ins Logbuch gezogene Quests“, Schalter „Auch im Google Kalender“. Fehlt die Zeile, gilt an. |

Die Einstellung lesen und schreiben `GET`/`PUT /calendar/settings` (`CalendarSettingsController`); nach dem Speichern läuft der Abgleich der Person sofort. `todoPushes` in `calendar-sync-rules.ts` spiegelt eine Quest mit `timeboxed` nur, wenn die Einstellung an ist; ist sie aus, löscht der nächste Abgleich die schon gespiegelten Termine aus Google, und wieder an legt sie neu an. Andere Termine spiegelt die App unabhängig davon. Die Einstellung gilt nur für die eigene Person; der Abgleich liest sie je Person.

Die Komponente für die Einstellungen ist `CalendarDragSyncSetting.vue`; wo sie in den Einstellungen steht, entscheidet die Einstellungsansicht.

Beides gehört zum Export (Formatversion 3, `docs/data-export.md`).
