import { rowProblems } from './export-fields';
import {
  EXPORT_FORMAT,
  type ExportDocument,
  READABLE_FORMAT_VERSIONS,
  SETTING_NAMES,
  SETTINGS,
  TABLE_NAMES,
  TABLES,
  type TableName,
} from './export-format';
import { upgradeExportFile } from './export-upgrade';

/** How many problems a refusal names; the rest are counted. */
export const SHOWN_PROBLEMS = 5;
/** Checking stops after this many: the file is broken either way. */
const MAX_PROBLEMS = 50;

export type FileCheck =
  | { ok: true; document: ExportDocument }
  | { ok: false; problems: string[]; foreign?: boolean };

type Reference = {
  table: TableName;
  field: string;
  target: TableName;
};

/** Every id that must name a row of the same file. Work logs may not. */
const REFERENCES: readonly Reference[] = [
  { table: 'todos', field: 'parentId', target: 'todos' },
  { table: 'todos', field: 'categoryId', target: 'categories' },
  { table: 'todos', field: 'goalHabitId', target: 'habits' },
  { table: 'goalSnapshots', field: 'rootTodoId', target: 'todos' },
  { table: 'habits', field: 'categoryId', target: 'categories' },
  { table: 'habits', field: 'campaignId', target: 'todos' },
  { table: 'habits', field: 'cueHabitId', target: 'habits' },
  { table: 'habitScheduleVersions', field: 'habitId', target: 'habits' },
  { table: 'habitProgressChanges', field: 'habitId', target: 'habits' },
  { table: 'habitForecastPlaces', field: 'habitId', target: 'habits' },
  { table: 'habitOccurrences', field: 'habitId', target: 'habits' },
  {
    table: 'habitOccurrences',
    field: 'scheduleVersionId',
    target: 'habitScheduleVersions',
  },
  { table: 'monthChallenges', field: 'habitId', target: 'habits' },
  { table: 'celebratedCampaigns', field: 'campaignId', target: 'todos' },
];

const WITH_IDS = [
  'categories',
  'todos',
  'habits',
  'habitScheduleVersions',
  'habitOccurrences',
] as const satisfies readonly TableName[];

const where = (table: string, index: number) =>
  `„${table}“, Eintrag ${index + 1}`;

/**
 * Checks a parsed file completely before anything touches the database:
 * format and version, every field of every row, and every reference
 * between rows. Only an own export of a readable version passes; an
 * older one comes back in the shape of the current version.
 */
export function checkExportFile(input: unknown): FileCheck {
  if (typeof input !== 'object' || input === null || Array.isArray(input))
    return { ok: false, foreign: true, problems: [] };
  if ((input as Record<string, unknown>).format !== EXPORT_FORMAT)
    return { ok: false, foreign: true, problems: [] };
  const version = (input as Record<string, unknown>).formatVersion;
  if (!(READABLE_FORMAT_VERSIONS as readonly unknown[]).includes(version))
    return {
      ok: false,
      problems: [
        `Die Datei hat die Formatversion ${String(version)}; diese App liest die Versionen ${READABLE_FORMAT_VERSIONS.join(' bis ')}.`,
      ],
    };
  const file = upgradeExportFile(input as Record<string, unknown>);
  const problems: string[] = [];
  const add = (problem: string): boolean => {
    problems.push(problem);
    return problems.length < MAX_PROBLEMS;
  };
  if (
    typeof file.exportedAt !== 'string' ||
    Number.isNaN(Date.parse(file.exportedAt))
  )
    add('Feld „exportedAt“ fehlt oder ist kein Zeitpunkt.');
  const data = file.data;
  if (typeof data !== 'object' || data === null || Array.isArray(data))
    return { ok: false, problems: ['Feld „data“ fehlt.'] };
  const tables = data as Record<string, unknown>;

  rows: for (const table of TABLE_NAMES) {
    const rows = tables[table];
    if (!Array.isArray(rows)) {
      if (!add(`Die Liste „${table}“ fehlt.`)) break;
      continue;
    }
    for (const [index, row] of rows.entries())
      for (const problem of rowProblems(row, TABLES[table]))
        if (!add(`${where(table, index)}, ${problem}.`)) break rows;
  }
  const settings = tables.settings;
  if (typeof settings !== 'object' || settings === null)
    add('Feld „settings“ fehlt.');
  else
    for (const name of SETTING_NAMES) {
      const value = (settings as Record<string, unknown>)[name];
      if (value === undefined) add(`Einstellung „${name}“ fehlt.`);
      else if (value !== null)
        for (const problem of rowProblems(value, SETTINGS[name]))
          add(`Einstellung „${name}“, ${problem}.`);
    }
  if (problems.length) return { ok: false, problems };

  const document = file as ExportDocument;
  problems.push(...referenceProblems(document).slice(0, MAX_PROBLEMS));
  return problems.length ? { ok: false, problems } : { ok: true, document };
}

function referenceProblems({ data }: ExportDocument): string[] {
  const problems: string[] = [];
  const ids = new Map<TableName, Set<number>>();
  for (const table of WITH_IDS) {
    const seen = new Set<number>();
    for (const [index, row] of data[table].entries()) {
      if (seen.has(row.id))
        problems.push(
          `${where(table, index)}: die id ${row.id} steht doppelt.`,
        );
      seen.add(row.id);
    }
    ids.set(table, seen);
  }
  for (const { table, field, target } of REFERENCES)
    for (const [index, row] of (
      data[table] as unknown as Record<string, unknown>[]
    ).entries()) {
      const value = row[field] as number | null;
      if (value !== null && !ids.get(target)!.has(value))
        problems.push(
          `${where(table, index)}, Feld „${field}“: ${value} fehlt in „${target}“.`,
        );
    }
  const versionHabit = new Map(
    data.habitScheduleVersions.map((version) => [version.id, version.habitId]),
  );
  for (const [index, run] of data.habitOccurrences.entries()) {
    const habitId = versionHabit.get(run.scheduleVersionId);
    if (habitId !== undefined && habitId !== run.habitId)
      problems.push(
        `${where('habitOccurrences', index)}: der Zeitplan gehört zu einem anderen Daily.`,
      );
  }
  for (const [index, absence] of data.absences.entries())
    for (const habitId of absence.habitIds)
      if (!ids.get('habits')!.has(habitId))
        problems.push(
          `${where('absences', index)}, Feld „habitIds“: ${habitId} fehlt in „habits“.`,
        );
  for (const [index, log] of data.workLogs.entries())
    if ((log.todoId === null) === (log.occurrenceId === null))
      problems.push(
        `${where('workLogs', index)}: genau eines von „todoId“ und „occurrenceId“ muss gesetzt sein.`,
      );
  if (!problems.length && hasParentCycle(data.todos))
    problems.push('„todos“: die Eltern bilden einen Kreis.');
  return problems;
}

function hasParentCycle(
  todos: readonly { id: number; parentId: number | null }[],
): boolean {
  const parentOf = new Map(todos.map((todo) => [todo.id, todo.parentId]));
  const settled = new Set<number>();
  for (const todo of todos) {
    const path = new Set<number>();
    let current: number | null = todo.id;
    while (current !== null && !settled.has(current)) {
      if (path.has(current)) return true;
      path.add(current);
      current = parentOf.get(current) ?? null;
    }
    for (const step of path) settled.add(step);
  }
  return false;
}

/** The refusal's words: the first problems, the rest as a count. */
export function describeProblems(problems: readonly string[]): string {
  const shown = problems.slice(0, SHOWN_PROBLEMS);
  const rest = problems.length - shown.length;
  return [
    'Die Datei lässt sich nicht importieren. Es wurde nichts geändert.',
    ...shown,
    ...(rest > 0 ? [`… und ${rest} weitere Fehler.`] : []),
  ].join(' ');
}

export const FOREIGN_FILE_MESSAGE =
  'Das ist keine Sicherung aus dieser App. Importieren lassen sich nur Dateien, die du hier unter „Alles exportieren (JSON)“ gespeichert hast.';
