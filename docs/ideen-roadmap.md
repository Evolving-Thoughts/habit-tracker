# Ideen-Roadmap (Stand 12.12.2026)

Gesammelte Ideen, abgeglichen mit PRODUCT.md und DESIGN.md, mit den Entscheidungen vom 03.12.2026. Jedes größere Thema geht vor dem Bau durch `/prototype` (Varianten als Artifact) und eine Spec.

**Neu am 12.12.2026:** Die App soll später in den Play Store und den App Store, für alle, nicht mehr nur privat und für Bekannte. Was das für Architektur und Reihenfolge heißt, steht in Abschnitt 9 und in [store-release.md](store-release.md).

## Stand und Reihenfolge

| # | Thema | Stand |
|---|---|---|
| – | Native Benachrichtigungen (Android) mit Erlaubnis beim ersten Start, Erinnerung zum Arbeitsbeginn | gebaut (PR #103) |
| – | Stoppuhr: Leiste nur bei laufender Stoppuhr, Wechsel aus der Pause ohne Rückfrage | gebaut |
| – | Handy-Leiste: Heute · Fokus · Kalender · Questlog · Mehr (Kampagnen im Mehr) | gebaut |
| – | Dranbleiben: Schwierigkeit und Level je Daily, Auszeit, verschobene Quests, Anstupser (`dranbleiben.md`) | gebaut |
| – | Kampagnen-Board, Planen per Ziehen in Plan und Tageskalender, Questlog nach Kampagne gruppiert | gebaut (bis PR #129) |
| 1 | Logo und Maskottchen | offen; der Feier-Moment hält ihr schon einen Platz frei (`celebrations.md`), App-Icon und Favicon sind noch die alten. Für die Stores Pflicht (Icon, Grafiken) |
| 2 | Feiern und Arbeitszeit-Ziel pro Tag | gebaut (`celebrations.md`), noch ohne die Figur aus 1 |
| 3 | Kampagnen mit Zieldatum | gebaut (`campaign-target-date.md`) |
| 4 | Datenexport und Import | gebaut (`data-export.md`) |
| 5 | Hinweise nach Forschungsstand | gebaut (`hints.md`, Katalog in `research/hinweise.md`) |
| 6 | Widgets (Android) | gebaut (`widgets.md`); die Stoppuhr als Benachrichtigung statt als eigenes Widget |
| 7 | Texte überarbeiten und Englisch | offen; mit den Stores wichtiger, weil 1–6 ihre Texte jetzt haben, kann es beginnen |
| 8 | Freunde, geteilte Challenges, geteiltes Bestes | später |
| 9 | Play Store und App Store | neu, Ziel; Voraussetzungen in Abschnitt 9 |

Vorschlag für die Reihenfolge ab hier: 1 (Icon und Figur braucht jeder Store-Eintrag), die Pflichtpunkte aus 9 für den Play Store, 7, dann iOS.

---

## Erledigt oder in Arbeit

### Native Benachrichtigungen (PR #103, gebaut)
Web Push geht in der APK nicht (die WebView hat kein `PushManager`). Entschieden: Die APK benachrichtigt nativ und fragt beim ersten Start einmal nach der Erlaubnis. Gebaut als lokale Benachrichtigungen für Soll erreicht, Das Beste des Tages, Monats-Challenge und neu: **Arbeitsbeginn ohne Stoppuhr** (15 Minuten nach Beginn der Arbeitszeit aus den Erinnerungen bei Ablenkung, wenn noch nichts gemessen wurde, höchstens einmal am Tag). Am Handy noch zu prüfen.

### Stoppuhr
- Die Leiste steht nur auf allen Ansichten, solange die Stoppuhr läuft. Pausiert wartet sie an ihrer Quest (getöntes ▶, "Fortsetzen") und im Fokus-Modus.
- Aus der Pause startet eine andere Quest ohne Rückfrage; nur eine laufende Stoppuhr fragt noch.
- Zeit geht nicht verloren, auch über Tage: Eine Quest zählt beim nächsten Start ab ihrer geloggten Zeit weiter. Ein Daily-Lauf gehört zu seinem Tag und beginnt an einem neuen Tag bei null.
- Ein Tipp auf die Leiste öffnet den Fokus-Modus (gab es schon, am Handy und am Desktop).

### Handy-Leiste
Heute · Fokus · Kalender · Questlog · Mehr. Kampagnen stehen im Mehr nach Plan.

---

## 1. Logo und Maskottchen

**Neu entschieden (12.12.2026):** Das Maskottchen wird ein **Drache**, vermutlich nicht im einfachen Tintenstil. (Bis dahin galt: eine Strichfigur in warmer Tinte testen.)

**Namen der App (Merkliste, 12.12.2026):** Todaily (today + daily, darin auch Todai), Todai (liest sich wie today, japanisch 灯台 Leuchtturm), Questline. Verfügbarkeit in den Stores, als Domain und Marke noch nicht geprüft.

- Genre: Gewohnheiten gehören zu **Character**: eine Figur, die auf dich reagiert und eine Aufgabe hat. Ihre Aufgabe hier: Abschlüsse feiern (Abschnitt 2). Sonst bleibt die App ruhig ("Der warme Küchentisch").
- Das jetzige Favicon (blaues Häkchen, `#2457c5`) passt nicht zur Palette und wird ersetzt.
- Logo und Figur zusammen entwerfen: Das Logo kann die vereinfachte Figur sein oder ein eigenes Zeichen aus derselben Linie.
- Vorgehen: `/prototype` mit 4–6 Varianten der Figur (still und in einer Feier-Bewegung) und 3–4 Logo-Varianten als Artifact zum gesammelten Kommentieren. Danach Figur festlegen, App-Icon, Favicon und Splash daraus.
- Die Figur bekommt Zustände, die Abschnitt 2 braucht: ruhig, Tag geschafft, 🔥 Arbeitsziel, Kampagne abgeschlossen.

## 2. Feiern und Arbeitszeit-Ziel pro Tag

**Entschieden:** Die Momente dürfen kräftig sein, auch über den ganzen Bildschirm. Gefeiert wird ein Abschluss, nie eine einzelne Quest.

DESIGN.md ändert sich dafür: Die Regel "Don't Konfetti oder Spielelemente als Bestätigung zeigen" gilt weiter für einzelne Quests (dort bleibt es beim gefüllten Ring und dem Toast mit Rückgängig) und bekommt eine Ausnahme für die drei Anlässe unten. Neu als Named Rule:

> **The Earned-Moment Rule.** Gefeiert wird ein Abschluss: ein Tag, ein Arbeitsziel, eine Kampagne. Dann darf es laut sein. Jeder Anlass höchstens einmal, ehrlich gezählt, in den Einstellungen abschaltbar. Keine Punkte, nichts zum Sammeln.

| Anlass | Wann | Moment |
|---|---|---|
| **Tag geschafft** | Alles, was für heute geplant war, ist **erledigt**. Übersprungenes verhindert die Feier; Liegengebliebenes von früher zählt nicht mit | Vollbild-Moment mit der Figur, ein Satz, der den Tag abschließt |
| **Arbeitsziel erreicht 🔥** | Die gemessene Zeit des Tages erreicht das Tagesziel, egal wie viel erledigt ist | Vollbild-Moment mit 🔥: "4 Std. geschafft, wie vorgenommen." Mit offenen Quests dazu: "Der Rest war wohl zu viel für einen Tag." |
| **Kampagne abgeschlossen** | "Abschließen" einer Kampagne | Größter Moment: Rückblick-Karte mit Gesamtstunden, Zeitraum, erledigten Quests und dem Warum, als Bild speicherbar. **Signature-Moment** |

Kommen Tag und Arbeitsziel zusammen, gibt es einen Moment mit beidem.

### Arbeitszeit-Ziel pro Tag
- **Entschieden:** Es zählt alle gemessene Zeit (jede Stoppuhr, auch ohne Kampagne, auch Dailies).
- **Entschieden:** ein eigener Wert je Wochentag (z. B. Mo–Fr 4 Std., Sa 1 Std., So frei), beim ersten Einrichten vorgeschlagen aus den Arbeitszeiten der Erinnerungen bei Ablenkung (`docs/nudges.md`).
- Die Zeile "Zeit in Heute" nennt das Tagesziel: "2 Std. 10 Min. von 4 Std. heute · davon …". Das Wochenziel der Kampagnen-Stunden bleibt daneben bestehen.
- Der Wochenrückblick nennt es als Zahl: "Arbeitsziel an 4 von 5 Tagen".
- An einem freien Tag (Auszeit) gibt es kein Ziel.

### Umsetzung
- Ein Baustein "Moment", den die Figur aus Abschnitt 1 bespielt.
- Bei reduzierter Bewegung: Einblenden statt Bewegung, die Figur steht still im Feier-Zustand.
- Dass ein Moment gezeigt wurde, merkt sich der Server je Tag und Anlass, damit er auf dem zweiten Gerät nicht noch einmal kommt.
- Vorher den Zustand als Typ festlegen (Skill `implicit-state-machines`): offen, erreicht, gezeigt; und was Rückgängig tut (ein zurückgenommener Haken macht "Tag geschafft" wieder offen, der Moment kommt aber nicht zweimal am Tag).
- **Entschieden:** Ist das Arbeitsziel erreicht, kommt auch eine Benachrichtigung (nativ wie in PR #103), damit man es bei geschlossener App erfährt, etwa während die Stoppuhr im Hintergrund läuft. Höchstens einmal am Tag; ist die App offen, zeigt sie stattdessen den Moment. In den Einstellungen abschaltbar.

## 3. Kampagnen mit Zieldatum

**Entschieden:** Tage und Tempo als Zahl, keine Warnfarbe, auch kurz vor dem Datum nicht.

- Neues optionales Feld **Zieldatum** im Kampagnen-Editor. Ein Feld, zwei Arten in den Worten: **Ereignis** ("Triathlon am 3. Juli", am Tag selbst steht es in Heute) und **Frist** ("Bericht bis 15. März").
- Kachel und Kampagne: "Noch 212 Tage · 38 % erledigt, 30 % der Zeit vorbei", darunter das Tempo: "Noch 14 Quests, etwa eine alle zwei Wochen". Mit Wochenziel: "Bis zum Ziel etwa 90 Std. bei 3 Std. pro Woche".
- Das Datum steht im Kalender (Monat und Woche).
- Verlinkte Daily-Ziele ("20 Läufe bis …") bekommen das Zieldatum als Vorschlag für ihren Zeitraum.
- Ist das Datum vorbei und nicht alles erledigt: eine ruhige Frage wie bei der Monats-Challenge: "Zieldatum verschieben" oder "Kampagne so abschließen".
- Die Calm-Challenge Rule ("kein Countdown") gilt sinngemäß: eine Zahl der Tage, kein tickender Zähler.

## 4. Datenexport und Import

**Entschieden:** Export als JSON und CSV, dazu Import des eigenen JSON.

- Einstellungen › "Meine Daten": "Alles exportieren (JSON)" und "Tabellen exportieren (CSV)".
- JSON vollständig: Quests und Kampagnen, Dailies und Läufe, Notizen, Logbuch, Reflexionen, Das Beste, Wochenrückblicke, Challenges, Kategorien, Einstellungen. Mit Formatversion.
- CSV: Logbuch (gemessene Abschnitte), erledigte Quests, Daily-Läufe.
- Import: nur eigene Exporte (Formatversion prüfen). **Entschieden:** Man wählt beim Import "Ergänzen" oder "Alles ersetzen". Vor dem Ausführen zeigt eine Vorschau, was hinzukommt bzw. ersetzt wird; "Alles ersetzen" ist der letzte, rote Schritt (Last-Step-Red Rule). Für die Spec zu klären: woran "Ergänzen" doppelte Einträge erkennt (z. B. an IDs aus dem Export) und was mit Verknüpfungen geschieht (Daily ↔ Kampagne, Quest ↔ verlinktes Daily).
- Nutzertrennung: Export und Import berühren nur das eigene Konto, im Test absichern.

## 5. Hinweise nach Forschungsstand

**Entschieden:** im Moment selbst. Ein Satz genau dort, wo man entscheidet, "Warum?" zum Aufklappen mit zwei, drei Sätzen und der Quelle. Weggetippt ("Verstanden") kommt er nie wieder; alle Hinweise später unter Einstellungen nachlesbar und abschaltbar. Höchstens einer je Bildschirm.

Kandidaten (Quellen in einer Recherche mit `/research` prüfen, daraus ein Katalog von 8–12 Hinweisen):

| Wo | Hinweis | Grundlage |
|---|---|---|
| Daily-Editor, Feld "Wann?" | Gewohnheiten halten besser, wenn sie an etwas hängen, das du schon jeden Tag tust | Implementation Intentions (Gollwitzer), Habit Stacking |
| Neues Daily | Klein anfangen: lieber 2 Minuten täglich als 30 selten | Tiny Habits (Fogg), Lally et al. 2010 |
| Serie gerissen | Ein verpasster Tag schadet der Gewohnheit kaum, wichtig ist der nächste | Lally et al. 2010 |
| Tag mit viel geplant | Wir unterschätzen fast immer, wie lange Dinge dauern | Planning Fallacy |
| Arbeitsziel einrichten | Ein Ziel für den Einsatz statt fürs Ergebnis hält zufriedener | Input- vs. Output-Ziele |
| Kampagne anlegen | Ein aufgeschriebenes Warum hilft dranzubleiben | Selbstbestimmungstheorie |
| Monats-Challenge | Gewohnheiten brauchen im Schnitt etwa zwei Monate, nicht 21 Tage | Lally et al. 2010 |

## 6. Widgets (Android)

**Entschieden:** alle vier, in dieser Reihenfolge nach Aufwand:

1. **Kurzbefehle am Icon** (lange drücken): Neue Quest, Fokus, Heute.
2. **Heute zum Abhaken:** die nächsten Einträge des Tages mit Haken.
3. **Schnell anlegen:** neue Quest, auch per Sprache (die Spracheingabe gibt es schon).
4. **Stoppuhr:** laufende Zeit, pausieren, fortsetzen.

- Nativer Code (Kotlin, Jetpack Glance) neben der Capacitor-Hülle.
- Vorher klären: Abhaken ohne Netz (Zustand als Typ: offen, wird gesendet, fehlgeschlagen), wie das Widget nach Live-Sync wieder stimmt, und wie es sich anmeldet.

## 7. Texte überarbeiten und Englisch

**Entschieden:** Englisch kommt gleich mit. PRODUCT.md ändert dafür "Oberfläche immer Deutsch" in: Deutsch und Englisch, wählbar.

1. Alle Texte in einen Katalog ziehen (`vue-i18n`, eine Datei je Sprache), auch die des Backends (Benachrichtigungen, E-Mails).
2. Eine kurze Stimme-Anleitung schreiben (Du, ruhig, ohne Vorwurf, Rollenspiel-Worte wie im Glossar) und die deutschen Texte im Katalog am Stück überarbeiten.
3. Glossar auf Englisch festlegen (Quest, Daily, Campaign, Questlog …) und übersetzen.
4. Datum, Uhrzeit, Wochenbeginn und Zahlen nach Sprache: Die eigenen Felder ("TT.MM.JJJJ", 24 Std.) brauchen ein englisches Gegenstück.
5. Sprachwahl in den Einstellungen, voreingestellt nach Gerät.
- Zuletzt, damit die neuen Texte aus 1–6 gleich mit überarbeitet werden. Der Katalog kann früher entstehen, wenn neue Funktionen ihn schon nutzen sollen.

## 8. Später: gemeinsam statt allein

- Accountability-Partner: eine Person sieht ausgewählte Dailies oder eine Challenge mit.
- Geteilte Challenge: zwei oder mehr halten dasselbe Daily einen Monat und sehen den Stand der anderen.
- Geteiltes Bestes des Tages: zwei Personen sehen gegenseitig ihre Zeile.
- Grenze: Heute ist alles "nur für sich", und nichts, was eine Person tut, darf die App für andere ändern. Teilen heißt: ausdrücklich je Eintrag, jederzeit zurücknehmbar, nur lesen. Braucht ein eigenes Freigabe-Modell und eine eigene Spec.
- Jetzt nur darauf achten, dass neue Datenmodelle (Zieldatum, Momente) das später nicht verbauen.

## 9. Play Store und App Store

**Entschieden (12.12.2026):** Die App soll in beide Stores, für alle. PRODUCT.md nennt das als Ziel.

**Einschätzung zur Architektur:** Capacitor reicht; ein Umbau auf getrennte native Apps lohnt sich nicht. Alles, was die Web-App nicht kann (Erinnerungen, Fokus-Sperre, Anstupser, Widgets, Sprache, Klänge, Weckruf), steckt schon heute in nativen Plugins neben der Hülle, und das bleibt der Weg, auch für iOS. Neu gebaut werden müssten sonst die ganze Oberfläche und ihre Tests, zweimal.

Was sich trotzdem ändern muss, und was davon schwer ist, steht in [store-release.md](store-release.md): endgültige App-ID, Konto löschen in der App, Datenschutz, die Store-Regeln für Bedienungshilfe und VPN der Fokus-Sperre, Googles Prüfung für den Kalender-Zugriff, alte App-Versionen gegen ein Backend, das bei jedem Merge live geht, und für iOS je Plugin ein Gegenstück in Swift.
