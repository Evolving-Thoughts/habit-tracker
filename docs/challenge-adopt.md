# Monats-Challenge: start, one card, and "in den Alltag übernehmen"

Spec for four changes to the Monats-Challenge (docs/challenges.md is the
rule as built; fold this in there once built and delete this file).

> **Sections 1–4: Backend gebaut, siehe challenges.md** (A new Daily for
> the challenge, One card per challenge, In den Alltag übernehmen). The
> frontend part of 1–4 and section 5 are still open.

## 1. Start of a challenge for a future month

*Backend gebaut, siehe challenges.md.*

A challenge prepared for next month already counts from that month's first
(`startDate`). A **new Daily created for it** must start then too: its
schedule's start date defaults to the first of the challenge's month when
that lies in the future, not today. The Neues-Daily form opened from "Challenge
für Dezember festlegen" shows that date prefilled ("Ab 1. Dezember"); an
explicitly chosen date still wins. A Daily created for the running month
starts today as before.

## 2. One card per challenge in the Dailies

*Backend gebaut, siehe challenges.md.*

- The challenge card at the top of the Dailies opens the Daily's editor on
  a tap anywhere outside its own controls (the Whole-Card Rule), the same
  editor as the row would.
- While a challenge runs (and for a prepared next-month challenge, from its
  creation), its Daily is **not listed again** in the category groups below.
  It appears once: in the card. Heute, Plan, Kalender and the Fokus-Modus
  show its runs as before.

## 3. At the end: the question

*Backend gebaut, siehe challenges.md.*

When a challenge's month is over (or it was ended early), Heute shows a calm
question card on the first opening after the end, like the held-series
question (DESIGN.md › Gehaltene Serie), until it is answered. The Dailies
show the same question on the ended challenge's card.

- Title: "„Sport“ in den Alltag übernehmen?" Body: the honest result
  ("Dezember: 90 % geschafft (27 von 30)" or "Dezember geschafft: alle 31")
  and one line "Dann bleibt es ein Daily mit seiner Serie und seinem
  Verlauf."
- Primary "Als Daily behalten": the Daily stays as it is (same habit row:
  its runs, series, level and history carry over unchanged) and is listed
  with the other Dailies from now on.
- Secondary "Nicht übernehmen": the Daily is retired: paused and hidden
  from the Dailies, Heute and every other list; it lives on only as the past
  challenge. Its runs and the challenge result stay.
- **Only for a Daily created for the challenge.** A challenge on a Daily that
  existed before asks nothing: after the month the Daily simply shows up in
  its group again.
- Answering is reversible from the past challenge's row in the Dailies
  ("Doch als Daily behalten").

Data: `month_challenges.createdHabit` (boolean, default false: true when
the Daily was created from the challenge dialog) and `adoption` (`null` not
asked/answered yet, `'kept'`, `'retired'`). A retired Daily keeps its row
(`isActive` false) and carries a flag the lists use to hide it
(`habits.retiredAt` or equivalent).

## 4. Past challenges

*Backend gebaut, siehe challenges.md (`past` carries `createdHabit`,
`adoption`, `needsAnswer`).*

At the bottom of the Dailies a collapsed section "Vergangene Challenges"
(count in the header) lists every closed challenge, newest first: month,
title, result ("90 % geschafft (27 von 30)"), and for retired ones the
action "Doch als Daily behalten". The Wochenrückblick keeps showing the
challenge of its week as today.

## 5. Date and time fields in the app's language

The browser's own `<input type="date">` and `<input type="time">` follow the
device/browser language, so an English device shows AM/PM and month first.
Replace them app-wide with two shared components:

- **Uhrzeit** (`TimeField`): 24-hour, typed as "13:30" (also "1330", "9" →
  09:00, "9.30"), with a small list of times in 15-minute steps to pick
  from; value `HH:MM` or empty.
- **Datum** (`DateField`): typed as "TT.MM.JJJJ" (also "1.12.", "1.12.26",
  "heute", "morgen"), with a small month calendar (Monday first, German
  weekday and month names) to pick from; value `YYYY-MM-DD` or empty.
- Both take the format from one locale setting (`de-DE` now), so an English
  interface later gets English formats without new components.
- Same look as every field (DESIGN.md › Inputs / Fields), tap height,
  keyboard: arrow keys move in the calendar and list, Escape closes, Enter
  picks. On phones the picker is a popover under the field, inside the
  sheet.
