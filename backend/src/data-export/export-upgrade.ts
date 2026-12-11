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
 * Fields added within version 3 without a new version: the nudges' own hours
 * (December 2026). Without them the nudges follow the Arbeitszeit, as before.
 */
function withLaterFields(data: Raw): Raw {
  const settings = data.settings;
  const nudge = isObject(settings) ? settings.nudge : undefined;
  if (!isObject(settings) || !isObject(nudge)) return data;
  return {
    ...data,
    settings: { ...settings, nudge: { nudgeHours: null, ...nudge } },
  };
}

/**
 * A readable older file in the shape of the current version, untouched
 * otherwise. A current file only gains the fields added since it was made.
 */
export function upgradeExportFile(file: Raw): Raw {
  if (!isObject(file.data)) return file;
  const version = file.formatVersion;
  if (version === EXPORT_FORMAT_VERSION)
    return { ...file, data: withLaterFields(file.data) };
  if (version !== 1 && version !== 2) return file;
  const data = version === 1 ? fromVersion1(file.data) : file.data;
  return {
    ...file,
    formatVersion: EXPORT_FORMAT_VERSION,
    data: withLaterFields(fromVersion2(data)),
  };
}
