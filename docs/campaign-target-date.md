# Kampagnen mit Zieldatum

Eine Kampagne kann ein Datum haben, auf das sie hinläuft. Die App zeigt, wie viel Zeit bleibt und welches Tempo dafür reicht, ohne zu mahnen. Entscheidungen aus `ideen-roadmap.md` › 3.

## Modell

Zwei Spalten auf `todos`, nur für eine Kampagne (Todo ohne `parentId`):

- `targetDate` (date, null): das Datum.
- `targetKind` (varchar, null): `event` (Ereignis: "Triathlon am 3. Juli", man arbeitet auf den Tag hin) oder `deadline` (Frist: "Bericht bis 15. März", bis dahin soll es erledigt sein).

Beide sind zusammen gesetzt oder zusammen leer (Check `CHK_todos_target_date`; `CHK_todos_target_kind` lässt nur `event` und `deadline` zu). Sie gehören zu den Kampagnen-Feldern (`CHK_todos_campaign_fields`, `campaign-style.ts`): Ein Todo mit Eltern hat keines, und ein Zieldatum allein macht ein Todo zur Kampagne, wie Farbe oder Wochenziel. Wird eine Kampagne unter ein anderes Todo verschoben, fallen beide weg.

Für den Anteil der vergangenen Zeit braucht es einen Anfang: `createdOn`, der Tag, an dem die Kampagne angelegt wurde (Europe/Berlin), steht dafür in der Antwort jedes Todos.

Es gibt keinen gespeicherten Zustand für die Frage nach dem Datum (unten): Sie verschwindet, sobald das Datum verschoben oder die Kampagne abgeschlossen ist.

## Was die App zeigt

Reine Funktion `campaignTargetFacts` (`frontend/src/utils/campaign-target.ts`), mit Tests:

| Lage | Zeile |
|---|---|
| mehr als ein Tag | "Noch 212 Tage bis 3. Juli" |
| morgen | "Morgen ist es so weit" (Ereignis) / "Frist morgen" |
| heute | "Heute ist der Tag" / "Frist heute" |
| vorbei | "Zieldatum war am 3. Juli" |

Darunter, solange das Datum nicht vorbei ist:

- **Stand:** "38 % erledigt, 30 % der Zeit vorbei". Erledigt ist `progress.percentage`; die Zeit läuft von `createdOn` bis `targetDate`.
- **Tempo:** Mit Wochenziel: "Bis zum Ziel etwa 90 Std. bei 3 Std. pro Woche" (Wochen bis zum Datum × Wochenziel; ab einer Stunde auf ganze Stunden gerundet, darunter auf 5 Minuten). Sonst mit offenen Quests: "Noch 14 Quests, etwa eine pro Woche" bzw. "etwa 3 pro Woche" oder "etwa eine alle 2 Wochen"; mehr als eine am Tag heißt "etwa 3 pro Tag", eine einzige offene Quest nur "Noch eine Quest". Ohne offene Quests entfällt die Zeile.
- Der Stand braucht Quests unter der Kampagne, das Tempo mindestens einen Tag bis zum Datum (am Tag selbst entfällt es). Eine abgeschlossene Kampagne nennt nur noch die Datumszeile.

**Keine Warnfarbe**, auch kurz vor dem Datum nicht, und kein tickender Zähler: eine Zahl der Tage, wie die Calm-Challenge Rule es für Challenges festlegt.

Wo:

- **Kachel** in Kampagnen: Datumszeile und Stand unter dem Fortschritt.
- **Kampagne** (Detail): im Abschnitt "Fortschritt", mit Tempo.
- **Kalender:** Der Monat markiert den Tag (kleine Raute in Tinte, Legende "Zieldatum") und nennt im Tagesbereich "Ereignis: Triathlon" bzw. "Frist: Bericht"; die Woche nennt es im Kopf der Spalte, der Tag unter seiner Zählung. Abgeschlossene Kampagnen stehen auch dort: Der Kalender ist auch Verlauf. Quelle: `days[].campaignDates` in `GET /history`.
- **Heute:** am Tag selbst eine ruhige Zeile über der Liste ("Heute: Triathlon" bzw. "Frist heute: Bericht"), auch für eine schon abgeschlossene Kampagne. Quelle: `campaignDates` in `GET /day-planner/today`.
- **Editor:** In den Kampagnen-Feldern (Bearbeiten und Neue Kampagne) das optionale Feld "Zieldatum"; erst mit einem Datum erscheint die Wahl "Ereignis" · "Frist" (anfangs Ereignis). Ein geleertes Feld löscht beide.
- **Ziel mit Daily:** Wählt man in einer Kampagne mit Zieldatum ein Daily und ist das Ende des Zeitraums leer, schlägt das Feld das Zieldatum vor.

## Datum vorbei

Ist das Datum vorbei und die Kampagne nicht abgeschlossen, fragt Heute ruhig, wie bei der Monats-Challenge (`campaignQuestion` in `GET /day-planner/today`, die älteste solche Kampagne):

> „Triathlon“ hatte den 3. Juli als Zieldatum. Wie geht es weiter?
> [Zieldatum verschieben] [So abschließen]

- **Zieldatum verschieben** öffnet an Ort und Stelle ein Datumsfeld (frühestens morgen) mit "Speichern".
- **So abschließen** schließt die Kampagne ab wie "Abschließen" in Kampagnen (`completed: true`, offene Quests bleiben offen). Die Frage hat schon gefragt: Es folgt kein zweiter Dialog wegen offener Quests und kein Rückgängig-Toast, die Statuszeile sagt "„Triathlon“ ist abgeschlossen.".
- Die Karte hat einen ausdrücklichen Zustand (`CampaignDateState` in `useCampaignDateAnswer.ts`: fragen, Datum wählen, speichern, fehlgeschlagen, beantwortet). Ein Fehler bleibt unter den Knöpfen bzw. dem Datumsfeld stehen, das Datum bleibt erhalten; während des Speicherns und nach der Antwort sind die Knöpfe gesperrt, bis das Neuladen die Karte entfernt.

## API

- `POST /todos`, `PATCH /todos/:id`: `targetDate` (YYYY-MM-DD oder null) und `targetKind` (`event` | `deadline` oder null). Nur eines gesetzt → 400. Für ein Todo mit Eltern → 400 wie bei den anderen Kampagnen-Feldern.
- Antwort jedes Todos: `targetDate`, `targetKind`, `createdOn`.
- `GET /history`: `days[].campaignDates: { id, title, kind }[]`.
- `GET /day-planner/today`: `campaignDates` (heute) und `campaignQuestion: { id, title, targetDate } | null`.

Alle Abfragen filtern nach `userId`; Tests sichern ab, dass fremde Kampagnen weder im Kalender noch in Heute erscheinen.
