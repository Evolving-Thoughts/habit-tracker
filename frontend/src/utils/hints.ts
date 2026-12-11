import type { HintId } from "../types/hints";
import type { HabitResponse } from "../types/habit";
import type { Timer } from "../types/timer";
import type { DayEntry } from "./day-entry";
import { addDays } from "./date";

/**
 * Hints from research (docs/hints.md): the texts of the checked catalog
 * (docs/research/hinweise.md, word for word), where each one stands, which
 * one wins on a screen, and the rules that make one apply.
 */

export type HintSource = { label: string; url: string };

export type Hint = {
  id: HintId;
  /** The one sentence at the decision. */
  text: string;
  /** "Warum?": two or three sentences, without the sources. */
  why: string;
  sources: HintSource[];
  /** Where it stands, for Einstellungen; null while the app has no such place. */
  place: string | null;
};

const doi = (path: string) => `https://doi.org/${path}`;
const LALLY: HintSource = {
  label: "Lally u. a., 2010",
  url: doi("10.1002/ejsp.674"),
};

export const HINTS: Record<HintId, Hint> = {
  "cue-anchor": {
    id: "cue-anchor",
    text: "Häng die Gewohnheit an etwas, das du sowieso jeden Tag tust, etwa „nach dem Zähneputzen“.",
    why: "Ein fester Auslöser nimmt dir die Entscheidung ab, wann du anfängst. Pläne der Form „Wenn X, dann mache ich Y“ helfen in vielen Versuchen deutlich dabei, ein Vorhaben auch umzusetzen. Wer Zahnseide direkt nach dem Zähneputzen nutzte, machte es schneller automatisch.",
    sources: [
      {
        label: "Gollwitzer & Sheeran, 2006",
        url: doi("10.1016/S0065-2601(06)38002-1"),
      },
      {
        label: "Judah u. a., 2013",
        url: doi("10.1111/j.2044-8287.2012.02086.x"),
      },
    ],
    place: "Daily anlegen oder bearbeiten, bei „Wann?“",
  },
  "start-simple": {
    id: "start-simple",
    text: "Fang klein an: Etwas Kleines jeden Tag wird eher zur Gewohnheit als etwas Großes ab und zu.",
    why: "Gewohnheiten entstehen durch Wiederholung in der gleichen Situation. In einer Studie liefen einfache Handlungen wie ein Glas Wasser schneller automatisch als aufwendigere wie Sport. Steigern kannst du später immer noch.",
    sources: [
      LALLY,
      { label: "Gardner u. a., 2012", url: doi("10.3399/bjgp12X659466") },
    ],
    place: "Neues Daily, nach dem Titel",
  },
  "missed-day": {
    id: "missed-day",
    text: "Ein verpasster Tag schadet deiner Gewohnheit kaum. Wichtig ist, dass du morgen wieder dabei bist.",
    why: "In einer Studie mit fast hundert Menschen hat ein einzelner ausgelassener Tag den Aufbau der Gewohnheit nicht spürbar gebremst. Schwierig wurde es erst bei sehr unregelmäßigem Üben.",
    sources: [LALLY],
    place: "Dailies, wenn eine Serie gerade gerissen ist",
  },
  "planning-buffer": {
    id: "planning-buffer",
    text: "Dinge dauern meist länger als gedacht. Lass heute etwas Luft zwischen deinen Aufgaben.",
    why: "Wir schätzen unsere eigene Zeit meist zu knapp, selbst wenn es früher auch länger gedauert hat. In einer Studie war nur etwa ein Drittel der Studierenden zum selbst geschätzten Termin fertig. Es hilft, eine Aufgabe vor dem Schätzen in einzelne Schritte zu zerlegen.",
    sources: [
      {
        label: "Buehler u. a., 1994",
        url: doi("10.1037/0022-3514.67.3.366"),
      },
      {
        label: "Kruger & Evans, 2004",
        url: doi("10.1016/j.jesp.2003.11.001"),
      },
    ],
    place: "Heute, wenn der Tag voll ist",
  },
  "fixed-time": {
    id: "fixed-time",
    text: "Mit Tag und Uhrzeit erledigst du eine Aufgabe eher als mit „irgendwann“.",
    why: "Wer festlegt, wann genau er etwas tut, setzt es häufiger um. In einem großen Feldversuch ließen sich mehr Beschäftigte impfen, wenn sie Datum und Uhrzeit notiert hatten; das Datum allein reichte nicht. Der Effekt war klein, aber messbar.",
    sources: [
      { label: "Milkman u. a., 2011", url: doi("10.1073/pnas.1103170108") },
    ],
    place: "Quest anlegen oder bearbeiten, wenn du den Tag herausnimmst",
  },
  "effort-goal": {
    id: "effort-goal",
    text: "Ein Zeitziel liegt ganz bei dir: Wenn du dran warst, hast du es geschafft, egal wie es lief.",
    why: "Ziele für das eigene Tun hast du selbst in der Hand, Ergebnisse hängen auch von anderem ab. In Studien aus dem Sport brachten Ziele für das eigene Vorgehen mehr als reine Ergebnisziele und stärkten das Zutrauen in die eigenen Fähigkeiten.",
    sources: [
      {
        label: "Williamson u. a., 2022",
        url: doi("10.1080/1750984X.2022.2116723"),
      },
    ],
    place: "Einstellungen › Arbeitszeit und Arbeitsziel, beim Festlegen",
  },
  "campaign-why": {
    id: "campaign-why",
    text: "Schreib in einem Satz auf, warum dir dieses Projekt wichtig ist.",
    why: "Ziele, die zu deinen eigenen Werten passen, verfolgen Menschen ausdauernder und erreichen sie öfter als Ziele aus Pflichtgefühl. Dein Satz erinnert dich daran, wenn es später zäh wird.",
    sources: [
      {
        label: "Sheldon & Elliot, 1999",
        url: doi("10.1037/0022-3514.76.3.482"),
      },
      {
        label: "Koestner u. a., 2008",
        url: doi("10.1111/j.1467-6494.2008.00519.x"),
      },
    ],
    place: "Neue Kampagne, beim Warum",
  },
  "habit-two-months": {
    id: "habit-two-months",
    text: "Ein Monat ist ein guter Anfang. Bis etwas wirklich von selbst läuft, dauert es oft eher zwei Monate.",
    why: "Die bekannten 21 Tage stammen nicht aus der Forschung. In einer Studie dauerte es im Mittel 66 Tage, bis eine neue Gewohnheit automatisch lief, je nach Person und Handlung zwischen 18 und über 250 Tagen.",
    sources: [LALLY],
    place: "Monats-Challenge starten",
  },
  "obstacle-plan": {
    id: "obstacle-plan",
    text: "Was kam dazwischen? Ein Plan „Wenn das passiert, dann mache ich …“ hilft beim nächsten Mal.",
    why: "Wer sich sein Ziel vorstellt, dann das wahrscheinlichste Hindernis, und dafür einen Wenn-dann-Plan macht, erreicht Ziele öfter. Der Effekt ist eher klein, zeigt sich aber über viele Studien hinweg.",
    sources: [
      { label: "Wang u. a., 2021", url: doi("10.3389/fpsyg.2021.565202") },
    ],
    place: "Dailies, wenn eines in einer Woche mehrmals offen blieb",
  },
  "fresh-start": {
    id: "fresh-start",
    text: "Viele fangen am Monatsanfang neu an. Wenn du etwas wieder aufnehmen willst, ist heute ein guter Tag.",
    why: "Neue Abschnitte wie ein Wochen- oder Monatsbeginn fühlen sich wie ein Neuanfang an. Menschen gehen dann häufiger ins Fitnessstudio und setzen sich öfter neue Ziele.",
    sources: [{ label: "Dai u. a., 2014", url: doi("10.1287/mnsc.2014.1901") }],
    place: "Heute, am Ersten eines Monats",
  },
  "micro-break": {
    id: "micro-break",
    text: "Du arbeitest schon länger am Stück. Eine Pause von ein paar Minuten tut dir wahrscheinlich gut.",
    why: "Kurze Pausen von bis zu zehn Minuten machten in vielen Versuchen wacher und weniger müde. Auf die Leistung wirkten sie vor allem bei Routinearbeit, bei sehr fordernden Aufgaben war kein Effekt sicher.",
    sources: [
      {
        label: "Albulescu u. a., 2022",
        url: doi("10.1371/journal.pone.0272460"),
      },
    ],
    place: "Heute und Fokus-Modus, wenn die Stoppuhr lange am Stück läuft",
  },
  "kind-restart": {
    id: "kind-restart",
    text: "Nicht alles geschafft ist in Ordnung. Freundlich mit dir zu sein hilft eher beim Dranbleiben als Ärger.",
    why: "In Versuchen übten Menschen nach einem Misserfolg länger weiter, wenn sie freundlich statt streng mit sich umgingen. Auch im Alltag gehen Selbstmitgefühl und gesunde Gewohnheiten oft zusammen. Die Studien sind eher klein, die Richtung ist aber stimmig.",
    sources: [
      {
        label: "Breines & Chen, 2012",
        url: doi("10.1177/0146167212445599"),
      },
      { label: "Sirois u. a., 2015", url: doi("10.1037/hea0000158") },
    ],
    place: "Heute am Abend, wenn Quests offen sind",
  },
};

/**
 * Which hint wins where several apply on one screen: the one closest to a
 * decision being made right now first. `fixed-time` and `cue-anchor` sit in
 * the quest and the Daily form, never on one screen.
 */
export const HINT_RANK: readonly HintId[] = [
  "cue-anchor",
  "fixed-time",
  "start-simple",
  "campaign-why",
  "habit-two-months",
  "effort-goal",
  "obstacle-plan",
  "missed-day",
  "micro-break",
  "planning-buffer",
  "kind-restart",
  "fresh-start",
];

/** The hints Einstellungen lists: those with a place in the app. */
export const PLACED_HINTS: readonly Hint[] = HINT_RANK.map(
  (id) => HINTS[id],
).filter((hint) => hint.place !== null);

/** What a screen knows when it picks its one hint. */
export type HintChoice = {
  /** The hints whose moment came on this screen (they stay). */
  triggered: ReadonlySet<HintId>;
  /** May this hint show at all (hints on, not tapped away)? */
  available: (id: HintId) => boolean;
  /** The hint the screen shows now: it keeps its place. */
  current: HintId | null;
  /** A hint was tapped away here: nothing more on this screen. */
  spent: boolean;
};

/** At most one hint per screen; null for none. */
export function chooseHint(choice: HintChoice): HintId | null {
  if (choice.spent) return null;
  const { triggered, available, current } = choice;
  if (current && triggered.has(current) && available(current)) return current;
  return HINT_RANK.find((id) => triggered.has(id) && available(id)) ?? null;
}

/* The moments. Each threshold is a product choice (docs/hints.md › Offen). */

/** From this time on Heute counts as evening (`kind-restart`). */
export const EVENING_MINUTES = 20 * 60;
/** Planned time counts against the hours until then (`planning-buffer`). */
export const DAY_END_MINUTES = 22 * 60;
/** This many open quests make a full day whatever their Soll. */
export const FULL_DAY_QUESTS = 8;
/** A stretch without a pause this long earns `micro-break`. */
export const LONG_STRETCH_MINUTES = 75;
/** Missed runs in the last seven days for `obstacle-plan`. */
export const OBSTACLE_MISSES = 3;

const open = (entry: DayEntry) =>
  (entry.kind === "quest" || entry.kind === "run") &&
  entry.status === "pending";

/**
 * `planning-buffer`: before the evening, today's open Soll reaches the time
 * left until 22:00, or eight quests are open.
 */
export function dayIsFull(entries: DayEntry[], nowMinutes: number): boolean {
  if (nowMinutes >= EVENING_MINUTES) return false;
  const pending = entries.filter(open);
  const quests = pending.filter((entry) => entry.kind === "quest").length;
  if (quests >= FULL_DAY_QUESTS) return true;
  const planned = pending.reduce(
    (sum, entry) =>
      sum +
      Math.max(0, (entry.plannedDurationMinutes ?? 0) - entry.workedMinutes),
    0,
  );
  return planned > 0 && planned >= DAY_END_MINUTES - nowMinutes;
}

/** `kind-restart`: from 20:00 on, a quest of today is still open. */
export function eveningWithOpenQuests(
  entries: DayEntry[],
  nowMinutes: number,
): boolean {
  return (
    nowMinutes >= EVENING_MINUTES &&
    entries.some((entry) => entry.kind === "quest" && open(entry))
  );
}

/**
 * `fresh-start`: the first of a month, with something to take up again:
 * a paused Daily, or something left from an earlier day.
 */
export function freshStartDay(
  today: string,
  entries: DayEntry[],
  habits: Pick<HabitResponse, "isActive">[],
): boolean {
  if (!today.endsWith("-01")) return false;
  return (
    habits.some((habit) => !habit.isActive) ||
    entries.some((entry) => open(entry) && entry.isOverdue)
  );
}

/**
 * When the running stretch reaches `micro-break`'s length, as epoch
 * milliseconds; null while nothing runs or the stopwatch is paused.
 */
export function longStretchAt(
  timer: Pick<Timer, "state" | "runningSince"> | null,
): number | null {
  if (!timer || timer.state !== "running" || !timer.runningSince) return null;
  return Date.parse(timer.runningSince) + LONG_STRETCH_MINUTES * 60_000;
}

type Recent = NonNullable<HabitResponse["streak"]["recentDays"]>;

const decided = (days: Recent) =>
  days.filter((day) => day.state === "done" || day.state === "missed");

/**
 * `missed-day`: a Daily whose series just broke: it counts a series, had
 * one, stands at 0 now, and its last decided run was missed (no run done
 * since).
 */
export function seriesJustBroke(habit: HabitResponse, today: string): boolean {
  const { streak } = habit;
  if (!habit.isActive || (habit.progressMode ?? "streak") !== "streak")
    return false;
  if (streak.current !== 0 || streak.best === 0) return false;
  const last = decided(streak.recentDays ?? [])
    .filter((day) => day.date < today)
    .at(-1);
  return last?.state === "missed" && last.date >= addDays(today, -7);
}

/** `obstacle-plan`: three or more missed runs in the seven days before today. */
export function oftenMissed(habit: HabitResponse, today: string): boolean {
  if (!habit.isActive) return false;
  const from = addDays(today, -7);
  const misses = (habit.streak.recentDays ?? []).filter(
    (day) => day.state === "missed" && day.date >= from && day.date < today,
  ).length;
  return misses >= OBSTACLE_MISSES;
}

/**
 * Where the Dailies' hints stand: per hint the first Daily, in the list's
 * order, it is about. The screen still shows only one of them.
 */
export function dailyHintPlaces(
  habits: HabitResponse[],
  today: string,
): Partial<Record<HintId, number>> {
  const places: Partial<Record<HintId, number>> = {};
  const often = habits.find((habit) => oftenMissed(habit, today));
  if (often) places["obstacle-plan"] = often.id;
  const broke = habits.find((habit) => seriesJustBroke(habit, today));
  if (broke) places["missed-day"] = broke.id;
  return places;
}
