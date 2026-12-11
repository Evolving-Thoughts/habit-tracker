import type { SummaryPart } from "../composables/useSettingSummary";

/**
 * Einstellungen in eight groups (DESIGN.md › Einstellungs-Gruppe). Every
 * setting belongs to exactly one group; its `id` is its address
 * (`?abschnitt=<id>`) and the anchor of its card, the group's `id` the
 * address of the group (`?gruppe=<id>`). The search reads titles and
 * keywords.
 */
export type SettingId =
  | "arbeitszeit"
  | "wochenziel"
  | "verschieben"
  | "kategorien"
  | "fokus-sperre"
  | "ablenkung"
  | "fokus-klang"
  | "benachrichtigungen"
  | "das-beste"
  | "feiern"
  | "toene"
  | "hinweise"
  | "darstellung"
  | "spracheingabe"
  | "tastatur"
  | "google-kalender"
  | "gezogene-quests"
  | "meine-daten"
  | "konto";

export type SettingEntry = {
  id: SettingId;
  title: string;
  keywords: readonly string[];
  /** A quiet sentence instead of a card (the Fokus-Klang lives in the Fokus-Modus). */
  note?: string;
};

export type GroupId =
  | "planen"
  | "kategorien"
  | "fokus"
  | "benachrichtigungen"
  | "feiern"
  | "darstellung"
  | "kalender"
  | "konto";

export type SettingGroup = {
  id: GroupId;
  title: string;
  /** What its summary is made of, in this order. */
  summary: readonly SummaryPart[];
  entries: readonly SettingEntry[];
};

export const GROUP_QUERY = "gruppe";

export const SETTING_GROUPS: readonly SettingGroup[] = [
  {
    id: "planen",
    title: "Planen und Ziele",
    summary: ["work-goal", "campaign-hours"],
    entries: [
      {
        id: "arbeitszeit",
        title: "Arbeitszeit und Arbeitsziel",
        keywords: ["Arbeitsziel", "Ziel", "Stunden", "Wochentage", "Werktage"],
      },
      {
        id: "wochenziel",
        title: "Kampagnen-Stunden pro Woche",
        keywords: ["Wochenziel", "Kampagnen", "Kampagne", "Stunden"],
      },
      {
        id: "verschieben",
        title: "Oft verschobene Quests",
        keywords: ["Verschieben", "verschoben", "Frage", "später"],
      },
    ],
  },
  {
    id: "kategorien",
    title: "Kategorien",
    summary: ["categories"],
    entries: [
      {
        id: "kategorien",
        title: "Kategorien",
        keywords: ["Wochensoll", "Farbe", "Marke", "Kategorie"],
      },
    ],
  },
  {
    id: "fokus",
    title: "Fokus",
    summary: ["focus-block", "nudges"],
    entries: [
      {
        id: "fokus-sperre",
        title: "Fokus-Sperre",
        keywords: ["Sperre", "sperren", "Apps", "Websites", "Sperrliste"],
      },
      {
        id: "ablenkung",
        title: "Erinnerungen bei Ablenkung",
        keywords: ["Ablenkung", "Erinnerungszeiten", "Handy", "Nudge"],
      },
      {
        id: "fokus-klang",
        title: "Fokus-Klang",
        keywords: ["Klang", "Klänge", "Musik", "Geräusche", "Regen"],
        note: "Den Klang wählst du direkt im Fokus-Modus, dort bleibt er für das nächste Mal.",
      },
    ],
  },
  {
    id: "benachrichtigungen",
    title: "Benachrichtigungen",
    summary: ["notifications", "day-best"],
    entries: [
      {
        id: "benachrichtigungen",
        title: "Benachrichtigungen",
        keywords: ["Push", "Mitteilungen", "Erinnerungen", "Arbeitsbeginn"],
      },
      {
        id: "das-beste",
        title: "Das Beste des Tages",
        keywords: ["Das Beste", "Erinnerung", "abends", "Kartenzeit"],
      },
    ],
  },
  {
    id: "feiern",
    title: "Feiern und Töne",
    summary: ["celebrations", "sounds"],
    entries: [
      {
        id: "feiern",
        title: "Feiern",
        keywords: ["Moment", "Tag geschafft", "Arbeitsziel erreicht", "Kampagne abgeschlossen"],
      },
      {
        id: "toene",
        title: "Töne",
        keywords: ["Ton", "Sound", "Lautstärke"],
      },
      {
        id: "hinweise",
        title: "Hinweise",
        keywords: ["Hinweis", "Forschung", "Tipps"],
      },
    ],
  },
  {
    id: "darstellung",
    title: "Darstellung und Eingabe",
    summary: ["theme", "voice"],
    entries: [
      {
        id: "darstellung",
        title: "Darstellung",
        keywords: ["Hell", "Dunkel", "Thema", "Dark Mode", "Farben"],
      },
      {
        id: "spracheingabe",
        title: "Spracheingabe",
        keywords: ["Sprache", "Mikrofon", "Diktieren", "Whisper"],
      },
      {
        id: "tastatur",
        title: "Tastatur",
        keywords: ["Tastenkürzel", "Shortcuts", "Tasten"],
      },
    ],
  },
  {
    id: "kalender",
    title: "Kalender und Daten",
    summary: ["calendar"],
    entries: [
      {
        id: "google-kalender",
        title: "Google Kalender",
        keywords: ["Google", "Termine", "Synchronisieren", "Kalender"],
      },
      {
        id: "gezogene-quests",
        title: "Ins Logbuch gezogene Quests",
        keywords: ["Logbuch", "Tageskalender", "Ziehen", "Termin", "Google"],
      },
      {
        id: "meine-daten",
        title: "Meine Daten",
        keywords: ["Export", "Import", "CSV", "JSON", "Sicherung", "Backup"],
      },
    ],
  },
  {
    id: "konto",
    title: "Konto",
    summary: [],
    entries: [
      {
        id: "konto",
        title: "Konto",
        keywords: ["Abmelden", "E-Mail", "Mailadresse"],
      },
    ],
  },
];

/** Addresses from before the groups that now lead elsewhere. */
const RENAMED: Record<string, SettingId> = {
  arbeitsziel: "arbeitszeit",
  "fokus-klaenge": "fokus-klang",
};

/** The setting an address names, also an old one; null for none. */
export function settingOf(name: unknown): SettingId | null {
  if (typeof name !== "string") return null;
  const id = RENAMED[name] ?? name;
  return SETTING_GROUPS.some((group) =>
    group.entries.some((entry) => entry.id === id),
  )
    ? (id as SettingId)
    : null;
}

export function groupOfSetting(id: SettingId): SettingGroup {
  return SETTING_GROUPS.find((group) =>
    group.entries.some((entry) => entry.id === id),
  )!;
}

export function groupOf(name: unknown): SettingGroup | null {
  return SETTING_GROUPS.find((group) => group.id === name) ?? null;
}

function folded(text: string): string {
  return text
    .toLocaleLowerCase("de")
    .replace(/ß/g, "ss")
    .normalize("NFD")
    .replace(/\p{M}/gu, "");
}

/** Whether a setting fits the search; every word must fit somewhere. */
export function matches(entry: SettingEntry, query: string): boolean {
  const words = folded(query).split(/\s+/).filter(Boolean);
  if (!words.length) return true;
  const haystack = folded([entry.title, ...entry.keywords].join(" "));
  return words.every((word) => haystack.includes(word));
}

/**
 * The summary of a group as parts: never shortened, it breaks only between
 * parts (the view puts „ · “ between them).
 */
export function summaryParts(
  group: SettingGroup,
  partOf: (part: SummaryPart) => string | null,
): string[] {
  return group.summary.flatMap((part) => {
    const text = partOf(part);
    return text ? [text] : [];
  });
}
