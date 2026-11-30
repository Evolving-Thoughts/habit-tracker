/** What ordering a day needs to know about an item. */
export type Orderable = {
  scheduledDate: string;
  /** HH:mm of an appointment or timed habit; null when only the day is set. */
  timeOfDay: string | null;
  /** Where the user sorted it; null if it was never sorted. */
  dayPosition: number | null;
  id: number;
  /** The Daily of a habit run; absent for anything else. */
  habitId?: number | null;
  /** The Daily a habit run follows (its cue, docs/routine-cues.md). */
  cueHabitId?: number | null;
};

/**
 * The order of the days: earlier day first (carried-over items), and within
 * a day one sequence in which appointments are anchors.
 *
 * - What only has its day follows the order the user sorted it into;
 *   whatever was never sorted comes last, oldest first, so new items join
 *   at the end.
 * - Appointments and timed habits stand in that same sequence at their
 *   stored place, so an item can be sorted between two of them. Among each
 *   other they always follow the clock: one stored before an earlier one
 *   moves down to it. One never sorted stands right after the appointment
 *   before it on the clock, or at the head of the day.
 * - A run whose Daily follows another (its cue) and that was never sorted
 *   stands right after the cue's run of that day, after earlier followers
 *   of that cue and their own followers. Without a cue run that day it is
 *   an item like any other. A follower is no anchor: once sorted it keeps
 *   its place.
 *
 * `tie` decides between items that would otherwise be equal (same place,
 * same id), for callers whose items have no id of their own.
 */
export function sortInDay<T>(
  items: readonly T[],
  orderOf: (item: T) => Orderable,
  tie: (first: T, second: T) => number = () => 0,
): T[] {
  const entries = items.map((item) => ({ item, order: orderOf(item) }));
  const dates = [...new Set(entries.map(({ order }) => order.scheduledDate))];
  dates.sort();
  return dates.flatMap((date) =>
    mergeDay(
      entries.filter(({ order }) => order.scheduledDate === date),
      tie,
    ),
  );
}

type Entry<T> = { item: T; order: Orderable };

function mergeDay<T>(
  entries: Entry<T>[],
  tie: (first: T, second: T) => number,
): T[] {
  const byPlace =
    (empty: number) =>
    (first: Entry<T>, second: Entry<T>): number => {
      const firstPlace = first.order.dayPosition ?? empty;
      const secondPlace = second.order.dayPosition ?? empty;
      if (firstPlace !== secondPlace) return firstPlace - secondPlace;
      return first.order.id - second.order.id || tie(first.item, second.item);
    };
  const runs = new Set(entries.map(({ order }) => order.habitId));
  const follows = ({ order }: Entry<T>): boolean =>
    order.dayPosition === null &&
    order.cueHabitId !== null &&
    order.cueHabitId !== undefined &&
    runs.has(order.cueHabitId);
  const followers = entries
    .filter(follows)
    .sort(byPlace(Number.POSITIVE_INFINITY));
  const rest = entries.filter((entry) => !follows(entry));

  const open = rest
    .filter(({ order }) => order.timeOfDay === null)
    .sort(byPlace(Number.POSITIVE_INFINITY));
  const anchors = rest
    .filter(({ order }) => order.timeOfDay !== null)
    .sort(
      (first, second) =>
        first.order.timeOfDay!.localeCompare(second.order.timeOfDay!) ||
        byPlace(Number.NEGATIVE_INFINITY)(first, second),
    );

  // An anchor never stands before one that is earlier on the clock.
  let floor = Number.NEGATIVE_INFINITY;
  const placed = anchors.map((entry) => {
    floor = Math.max(floor, entry.order.dayPosition ?? floor);
    return { entry, place: floor };
  });

  const merged: Entry<T>[] = [];
  let next = 0;
  for (const entry of open) {
    const place = entry.order.dayPosition ?? Number.POSITIVE_INFINITY;
    while (next < placed.length && placed[next].place <= place)
      merged.push(placed[next++].entry);
    merged.push(entry);
  }
  while (next < placed.length) merged.push(placed[next++].entry);
  return withFollowers(merged, followers).map(({ item }) => item);
}

/** `merged` with each follower right after its cue's run, chains following on. */
function withFollowers<T>(
  merged: Entry<T>[],
  followers: Entry<T>[],
): Entry<T>[] {
  const waiting = new Set(followers);
  const result: Entry<T>[] = [];
  const place = (entry: Entry<T>): void => {
    result.push(entry);
    for (const follower of followers)
      if (
        waiting.has(follower) &&
        entry.order.habitId !== null &&
        entry.order.habitId !== undefined &&
        follower.order.cueHabitId === entry.order.habitId
      ) {
        waiting.delete(follower);
        place(follower);
      }
  };
  merged.forEach(place);
  // Only a cycle, which the habits refuse, could leave one waiting.
  return [...result, ...waiting];
}
