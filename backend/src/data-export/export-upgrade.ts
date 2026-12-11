import { EXPORT_FORMAT_VERSION } from './export-format';

type Raw = Record<string, unknown>;

const isObject = (value: unknown): value is Raw =>
  typeof value === 'object' && value !== null && !Array.isArray(value);

/**
 * Version 1 (until December 2026) had no campaign target date, work goals,
 * celebration marks, hints or work start reminder. What it lacks becomes
 * what the app does without it: no target date, no work goal, nothing
 * celebrated or read yet, default settings, the reminder on. Fields the
 * file has stay as they are; the checks run afterwards.
 */
function fromVersion1(data: Raw): Raw {
  const settings = data.settings;
  const nudge = isObject(settings) ? settings.nudge : undefined;
  return {
    ...data,
    todos: Array.isArray(data.todos)
      ? data.todos.map((todo: unknown) =>
          isObject(todo)
            ? { targetDate: null, targetKind: null, ...todo }
            : todo,
        )
      : data.todos,
    workGoals: data.workGoals ?? [],
    celebratedDays: data.celebratedDays ?? [],
    celebratedCampaigns: data.celebratedCampaigns ?? [],
    hintAcknowledgements: data.hintAcknowledgements ?? [],
    settings: isObject(settings)
      ? {
          celebration: null,
          hint: null,
          ...settings,
          nudge: isObject(nudge)
            ? { workStartReminder: true, ...nudge }
            : nudge,
        }
      : settings,
  };
}

/**
 * Version 2 (until December 2026) had no dragged-in quests (docs/timebox.md)
 * and no order among the quests below a quest: none of its quests is dragged
 * in, they stand by creation, and the calendar settings are the defaults.
 */
function fromVersion2(data: Raw): Raw {
  const settings = data.settings;
  return {
    ...data,
    todos: Array.isArray(data.todos)
      ? data.todos.map((todo: unknown) =>
          isObject(todo)
            ? { timeboxed: false, siblingPosition: null, ...todo }
            : todo,
        )
      : data.todos,
    settings: isObject(settings) ? { calendar: null, ...settings } : settings,
  };
}

/**
 * A readable older file in the shape of the current version, untouched
 * otherwise. Returns the input itself for the current version.
 */
export function upgradeExportFile(file: Raw): Raw {
  const version = file.formatVersion;
  if ((version !== 1 && version !== 2) || !isObject(file.data)) return file;
  const data = version === 1 ? fromVersion1(file.data) : file.data;
  return {
    ...file,
    formatVersion: EXPORT_FORMAT_VERSION,
    data: fromVersion2(data),
  };
}
