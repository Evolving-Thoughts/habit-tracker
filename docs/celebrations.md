# Feiern und Arbeitsziel pro Tag

Gefeiert wird ein Abschluss, nie eine einzelne Quest (DESIGN.md › The
Earned-Moment Rule): ein Tag, an dem alles erledigt ist, ein erreichtes
Arbeitsziel und eine abgeschlossene Kampagne. Dann darf es laut sein: ein
Moment über den ganzen Bildschirm. Jeder Anlass kommt höchstens einmal, ist
ehrlich gezählt und in den Einstellungen abschaltbar. Keine Punkte, nichts
zum Sammeln.

Code: `backend/src/celebrations/` (Regeln ohne Datenbank in
`celebration-rules.ts`), im Frontend `composables/celebrations.ts` (wann ein
Moment kommt), `CelebrationProvider.vue`, `CelebrationMoment.vue`,
`CampaignReviewCard.vue`, `CelebrationSettings.vue`, `utils/celebrations.ts`
und `utils/review-image.ts`.

## Anlässe

- **Tag geschafft:** Alles, was für heute geplant ist, ist erledigt (Quests
  mit heutigem Datum und fällige Läufe der Dailies, nach der Zählregel des
  Tages). Ein übersprungener Eintrag verhindert den Moment, denn
  Überspringen ist eine Entscheidung, kein Abschluss. Was von früheren Tagen
  wartet (Nachholen), zählt nicht, ebenso eine Quest ohne Tag, die heute
  erledigt wird. Ein Tag, für den nichts geplant war, hat
  keinen Moment.
- **Arbeitsziel erreicht:** Die gemessene Zeit des Tages (alle Abschnitte im
  Logbuch, auch ohne Kampagne, dazu die laufende Strecke der Stoppuhr) hat
  das Ziel des Wochentags erreicht. Das Ziel ist minutengenau; gerundet
  wird wie in der Anzeige auf die Minute: eine halbe Minute vor dem Ziel
  zählt schon.
- **Beides zugleich** ist ein Moment („Tag geschafft“ / „Alles erledigt und
  4 Std. gearbeitet, wie vorgenommen.“), damit nicht zwei hintereinander
  kommen.
- **Kampagne abgeschlossen:** eine Kampagne (oberste Ebene) wird auf diesem
  Gerät erledigt. Der Moment zeigt die Rückblick-Karte: Titel, Warum,
  gemessene Zeit aller Quests darunter, Zeitraum (vom Anlegen oder der
  ersten Messung bis heute) und erledigte Quests. „Als Bild speichern“
  zeichnet die Karte als PNG (1080 × 1350) und gibt sie ans Teilen-Blatt oder
  lädt sie herunter. Später öffnet „Rückblick“ auf der Detailkarte einer
  abgeschlossenen Kampagne dieselbe Karte wieder (`GET
  /celebrations/campaigns/:id/review`); das zählt nicht als Feier und
  ändert die Marke nicht.

## Wie ein Moment aussieht

„Tag geschafft“ und „Arbeitsziel erreicht“ sind laut (DESIGN.md › Moment):
Die Fläche blüht in Salbei bzw. Nachtblau auf, beides zugleich in
Nachtblau mit Salbei-Haken und zwei Ringen um die Figur; Funken fliegen von der Figur nach außen und
bleiben als Strahlenkranz liegen; der Haken zeichnet sich als Strich. Beim
Arbeitsziel ist die Zeit („4 Std. 30 Min.“) das größte Element. Zu Beginn
brummt das Handy kurz, wo es das kann (`navigator.vibrate`, wie an anderen
Stellen der App; Capacitor Haptics ist nicht eingebunden). Bei reduzierter
Bewegung bleiben Farbe und Einblenden, Funken gibt es keine. „Kampagne
abgeschlossen“ bleibt ruhig, mit der Rückblick-Karte.

## Zustand

Der Server entscheidet für jeden Anlass von heute, wo er steht, als ein Typ
(`MomentState`, gleich in `celebration-rules.ts` und `types/celebrations.ts`):

```ts
type MomentState =
  | { kind: 'off'; reason: 'switched-off' | 'nothing-planned' | 'day-off' }
  | { kind: 'open' }   // noch nicht erreicht
  | { kind: 'due' }    // erreicht, Moment noch nicht gezeigt
  | { kind: 'shown' }; // heute schon gezeigt, auf irgendeinem Gerät
```

`shown` gewinnt vor allem anderen: Ein zurückgenommener Haken öffnet den Tag
wieder (die Zählung sagt es), aber der Moment kommt an diesem Tag nicht noch
einmal. Abgeschaltet heißt `off`, nicht `open`; „Heute frei“ oder eine
Auszeit machen das Arbeitsziel zu `off: day-off`.

Ein Gerät zeigt einen Moment erst, wenn sein Anspruch (`POST
/celebrations/claim`) ihn zurückgibt. Der Server trägt dafür eine Zeile
`(userId, date, occasion)` ein (`INSERT … ON CONFLICT DO NOTHING RETURNING`
unter der Sperre des Nutzers); nur wer sie eingetragen hat, zeigt den
Moment. So kommt er auch mit Handy und PC zugleich genau einmal. Kampagnen
haben dasselbe je Kampagne (`celebrated_campaigns`).

Im Frontend ist, was auf dem Schirm steht, `MomentView = { moment, next[] } |
null`: ein Moment zur Zeit, weitere warten dahinter. Gesucht wird beim Start,
nach jeder Änderung (auch über Live-Sync, 600 ms gebündelt), wenn die App
wieder vorn ist und, solange eine Stoppuhr läuft, genau dann, wenn sie das
Ziel erreicht (`remainingMilliseconds`, plus 1,5 s Puffer). Solange die App
verborgen ist, beansprucht sie nichts: Ein Moment, den niemand sah, wäre
verbraucht.

## Arbeitsziel

- Ein Wert je Wochentag in ganzen Minuten (1–1440); ein Wochentag
  ohne Wert ist frei. Gespeichert als Verlauf (`work_goals`, Schlüssel
  `userId, validFrom`, `goals` als JSON): Eine Änderung gilt ab heute, frühere
  Tage behalten ihr Ziel, damit der Wochenrückblick ehrlich zählt.
- Eingestellt wird es zusammen mit der Arbeitszeit (Einstellungen › Planen
  und Ziele, DESIGN.md › Arbeitsziel-Einstellung): Das Ziel folgt der
  Spanne des Tages, bis man es eintippt. Ein getipptes Ziel trägt
  `custom: true` und bleibt, wenn sich die Zeit verschiebt; ein geleertes
  folgt wieder. Ältere Ziele ohne die Angabe gelten als getippt, wenn sie
  von der Spanne abweichen. Hat jemand nie Ziele angelegt (`workGoals`
  `null`), zeigen die Zeilen die folgenden Ziele, gespeichert werden sie
  aber erst mit der ersten Änderung.
- `suggestedWorkGoals` (aus der Arbeitszeit, minutengenau) bleibt in der API
  für ältere Apps; die Einstellungen brauchen ihn nicht mehr.
- „Heute frei“ und Auszeiten sind freie Tage: kein Ziel, kein Moment, keine
  Benachrichtigung, und im Wochenrückblick zählen sie nicht mit.
- Heute nennt das Ziel in der Zeile unter dem Datum: „2 Std. 10 Min. von
  4 Std. heute, davon 1 Std. 20 Min. auf Kampagnen · Woche …“; noch nichts
  gemessen: „4 Std. vorgenommen“. Das Wochenziel der Kampagnen bleibt.
- Wochenrückblick, Tagesschnitt: „Arbeitsziel an 4 von 5 Tagen“. Gezählt
  werden Tage mit Ziel bis gestern, heute nur, wenn es schon erreicht ist.
  Gemessen wird nur das Logbuch, eine laufende Stoppuhr zählt dort nicht.

## Benachrichtigung

Native Erinnerung der Art `work-goal` (docs/native-notifications.md):
„Arbeitsziel erreicht“ / „4 Std. geschafft, wie vorgenommen.“, fällig zur
Minute, in der die laufende Stoppuhr das Ziel erreicht, Fenster 1 Stunde,
höchstens einmal am Tag (`work-goal:<Tag>`). Gewollt, solange der Schalter
„Benachrichtigen, wenn das Arbeitsziel erreicht ist“ an ist, der Tag ein Ziel
hat und der Moment noch nicht gezeigt wurde. Ist die App gerade vorn, zeigt
Android sie nicht (`ReminderPlugin.inForeground`), denn dann kommt der Moment
in der App.

## API

Alles gilt nur für die angemeldete Person.

- `GET /celebrations/settings` → `{ dayDone, workGoalReached, campaignDone,
  workGoalNotification, workGoals: { weekday, minutes }[] | null,
  suggestedWorkGoals }`; ohne Zeile gilt alles an.
- `GET /work-plan` → `{ workHours, workGoals: { weekday, minutes, custom? }[]
  | null }`; `PUT /work-plan` mit beidem speichert Arbeitszeit
  (`nudge_settings.workHours`) und Ziele ab heute in einer Transaktion; 400
  bei ungültigen Zeiten oder Zielen, dann ist nichts gespeichert. Die
  eigenen Zeiten der Erinnerungen (`nudgeHours`) bleiben unberührt.
- `PUT /celebrations/settings` mit einem Teil davon; `workGoals` ersetzt die
  Woche ab heute. 400 bei einem Wochentag doppelt oder einem Wert außerhalb
  aus ganzen Minuten von 1 bis 1440.
- `GET /celebrations/today` → `{ date, day: MomentState, workGoal:
  MomentState, goal: { minutes, workedMinutes, remainingMilliseconds } |
  null, openToday }`.
- `POST /celebrations/claim` mit `{ occasions: ('day' | 'work-goal')[] }` →
  `{ claimed, today }` (200). Beansprucht wird nur, was gerade `due` ist.
- `GET /celebrations/campaigns/:id/review` → die Rückblick-Karte. 404 für
  eine fremde, gelöschte oder unbekannte Kampagne, 409, wenn es keine
  Kampagne der obersten Ebene oder sie nicht erledigt ist.
- `POST /celebrations/campaigns/:id` → `{ claimed, review }` (200);
  `claimed` einmal je Kampagne und nur, solange der Schalter an ist.
- `GET /day-planner/today` trägt zusätzlich `workGoal: { minutes,
  workedMinutes, remainingMilliseconds } | null`, `GET /week-review`
  `workGoal: { reached, days } | null`, `GET /reminders/schedule` die Art
  `work-goal`.

## Daten

Migration `1798500000000-Celebrations`, alle Tabellen mit `ON DELETE
CASCADE` auf `users`:

- `celebration_settings (userId PK, dayDone, workGoalReached, campaignDone,
  workGoalNotification)`, alle voreingestellt an.
- `work_goals (userId, validFrom, goals jsonb)`.
- `celebrated_days (userId, date, occasion, shownAt)`, Schlüssel über die
  ersten drei, `occasion` per CHECK `day` oder `work-goal`.
- `celebrated_campaigns (userId, campaignId, shownAt)`, `campaignId` mit
  `ON DELETE CASCADE` auf `todos`.

## Der Drache

Der Kreis in der Mitte des Moments (`data-figure-slot`) ist der Platz der
Figur aus Roadmap 1. Bis sie kommt, steht dort ein Kreis in Tinte mit
gezeichnetem Haken, dem Stoppuhr-Symbol oder dem Symbol der Kampagne. Der
Drache ersetzt nur diesen Kreis; Fläche, Titel, Sätze und Buttons bleiben.

## Tests

- `celebration-rules.spec.ts`: Tag mit übersprungenem Eintrag, nichts geplant,
  Zustand (`shown` gewinnt, abgeschaltet), Ziel je Wochentag und Verlauf,
  freier Tag, Zeitpunkt mit laufender Stoppuhr, Vorschlag aus Arbeitszeiten.
- `reminder-rules.spec.ts`: `workGoalPlan`.
- `test/celebrations.e2e-spec.ts`: Einstellungen und Vorschlag, Ablehnungen,
  Tag einmal (auch nach Zurücknehmen), zwei gleichzeitige Ansprüche ergeben
  einen, Arbeitsziel und freier Tag, beides zugleich, abgeschaltet, Nutzer
  getrennt, Kampagne einmal mit Rückblick, fremde Kampagne 404, Erinnerung
  mit laufender Stoppuhr, Zählung im Wochenrückblick.
- Frontend: `composables/celebrations.spec.ts` (welcher Moment, nichts im
  Hintergrund, Ziel per Zeitgeber, Kampagne einmal),
  `utils/celebrations.spec.ts` (Texte, Zahl, Stunden und Minuten),
  `CelebrationMoment.spec.ts` (Zahl, Funken, Ringe bei beidem, Kampagne
  ruhig), `CelebrationSettings.spec.ts` (minutengenau speichern, falsches
  Feld, Vorschlag), `CampaignsView.spec.ts` (Rückblick wieder öffnen),
  `workLine` mit Ziel, Playwright `e2e/celebrations.spec.ts` (Tag geschafft
  einmal, Rückblick wieder öffnen ohne die Marke zu verbrauchen).

## Offen

Annahmen, die beim Bau getroffen wurden und noch eine Entscheidung brauchen:

- Wer die Benachrichtigung sieht und die App erst später öffnet, bekommt
  dort trotzdem den Moment (die Benachrichtigung markiert ihn nicht als
  gezeigt).
- Eine Kampagne feiert einmal, auch wenn sie wieder geöffnet und erneut
  abgeschlossen wird. Ihr Moment kommt nur auf dem Gerät, auf dem sie
  erledigt wurde, nicht über Live-Sync auf anderen.
- Der Anspruch prüft „fällig“ vor der Sperre, nicht unter ihr. Wer genau in
  diesem Augenblick auf einem anderen Gerät einen Haken zurücknimmt, kann
  einen Moment bekommen, der gerade nicht mehr fällig ist. Doppelt kommt er
  nie.
- „Als Bild speichern“ nutzt in der Android-App das Teilen-Blatt des
  WebView; ob jedes Android dort Dateien teilt, ist auf echten Geräten nicht
  geprüft. Ohne Teilen fällt es auf einen Download zurück, den der WebView
  womöglich ignoriert.
- Die Zeile in Heute behält „, davon …“ statt des „·“ aus der Roadmap, damit
  sie zur bestehenden Zeile passt.
- „Heute frei“ zählt wie eine Auszeit als freier Tag.
- Die Zählung im Wochenrückblick nimmt nur das Logbuch; eine laufende
  Stoppuhr heute zählt erst, wenn sie gestoppt ist.
- Ein Tag, für den nichts geplant war, feiert nicht, auch wenn das
  Arbeitsziel erreicht ist (das hat dann seinen eigenen Moment).
- Die Farben der Momente sind die Marken Salbei und Nachtblau. Eine
  Kampagne in einer dieser Farben feiert ihren Tag also in „ihrer“ Farbe;
  dafür gibt es keine eigene Momentfarbe neben den Marken.
- Vibration über `navigator.vibrate`, wie schon beim Plus-Button; Capacitor
  Haptics ist nicht eingebunden. Ob der Android-WebView dafür die
  Berechtigung hat, ist auf einem Gerät nicht geprüft.
