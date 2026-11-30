import { addDays } from '../common/date/local-day';
import type { Refusal } from '../common/refusal';

/** An Auszeit may start up to this many days in the past. */
export const ABSENCE_DAYS_BACK = 7;

export type AbsenceDays = { startDate: string; endDate: string };

const hardcoreRefusal = (titles: string[]): Refusal => ({
  status: 409,
  message: `Dailies auf Hardcore erst ab morgen: ${titles.join(', ')}.`,
});

/**
 * Why a new Auszeit may not be: it ends before it starts, starts more than
 * 7 days back, or covers Dailies on Hardcore (`hardcoreTitles`) from today or
 * earlier, since Hardcore takes an Auszeit only in advance.
 */
export function absenceRefusal(
  days: AbsenceDays,
  today: string,
  hardcoreTitles: string[],
): Refusal | null {
  if (days.endDate < days.startDate)
    return {
      status: 400,
      message: 'Eine Auszeit endet nicht vor ihrem Beginn.',
    };
  if (days.startDate < addDays(today, -ABSENCE_DAYS_BACK))
    return {
      status: 409,
      message: 'Eine Auszeit beginnt höchstens 7 Tage zurück.',
    };
  if (days.startDate <= today && hardcoreTitles.length)
    return hardcoreRefusal(hardcoreTitles);
  return null;
}

/**
 * Why an Auszeit may not end on `endDate` now: it is over already (ended
 * before yesterday), the new end lies before its start or before
 * yesterday, or a longer one would reach back into today for Dailies on
 * Hardcore.
 */
export function newEndRefusal(
  absence: AbsenceDays,
  endDate: string,
  today: string,
  hardcoreTitles: string[],
): Refusal | null {
  const yesterday = addDays(today, -1);
  if (absence.endDate < yesterday)
    return { status: 409, message: 'Diese Auszeit ist schon vorbei.' };
  if (endDate < absence.startDate)
    return {
      status: 400,
      message: 'Eine Auszeit endet nicht vor ihrem Beginn; lösche sie dann.',
    };
  if (endDate < yesterday)
    return { status: 409, message: 'Eine Auszeit endet frühestens gestern.' };
  if (
    endDate > absence.endDate &&
    absence.endDate < today &&
    hardcoreTitles.length
  )
    return hardcoreRefusal(hardcoreTitles);
  return null;
}

/** An Auszeit can be deleted only while it lies within the last 7 days. */
export function deleteRefusal(
  absence: AbsenceDays,
  today: string,
): Refusal | null {
  return absence.startDate < addDays(today, -ABSENCE_DAYS_BACK)
    ? {
        status: 409,
        message: 'Nur Auszeiten der letzten 7 Tage lassen sich löschen.',
      }
    : null;
}
