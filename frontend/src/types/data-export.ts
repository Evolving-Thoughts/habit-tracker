/** Einstellungen › Meine Daten (docs/data-export.md). */
export type ImportMode = "merge" | "replace";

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
  | "focusBlockEntries";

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
