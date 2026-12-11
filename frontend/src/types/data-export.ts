/** Einstellungen › Meine Daten (docs/data-export.md). */
export type ImportMode = "merge" | "replace";

/** The versions the server imports; older ones it upgrades itself. */
export const READABLE_FORMAT_VERSIONS = [1, 2, 3] as const;

export type ImportKind =
  | "todos"
  | "habits"
  | "habitOccurrences"
  | "workLogs"
  | "categories"
  | "reflections"
  | "dayBests"
  | "weekReviews"
  | "monthChallenges"
  | "absences"
  | "weeklyQuestTargets"
  | "focusBlockEntries"
  | "workGoals";

export type ImportKindCount = {
  kind: ImportKind;
  incoming: number;
  added: number;
  present: number;
  left: number;
  current: number;
};

export type ImportPreview = {
  mode: ImportMode;
  token: string;
  exportedAt: string;
  kinds: ImportKindCount[];
  refusal: string | null;
};

export type ImportResult = {
  mode: ImportMode;
  kinds: ImportKindCount[];
};

export type CsvTable = "logbook" | "quests" | "runs";
