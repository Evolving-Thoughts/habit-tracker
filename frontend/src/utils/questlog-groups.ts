import type { TodoResponse } from "../types/todo";

/**
 * The Questlog sorted by campaign (docs/day-order.md › The Questlog's
 * order): one group per campaign, in the order their highest quest stands
 * in the stored order, and „Ohne Kampagne“ always last. Within a group the
 * stored order stays. Groups only show once a quest has a campaign; until
 * then the list is flat. A quest only ever moves within its own group.
 */

export type GroupCampaign = NonNullable<TodoResponse["campaign"]>;

/** What grouping needs of a quest. */
export type Groupable = { id: number; campaign: GroupCampaign | null };

/** The key of the group of quests without a campaign. */
export const NO_CAMPAIGN = "none";

export const NO_CAMPAIGN_TITLE = "Ohne Kampagne";

export type QuestGroup<T extends Groupable> = {
  /** The campaign's id as text, or `NO_CAMPAIGN`. */
  key: string;
  campaign: GroupCampaign | null;
  items: T[];
};

export function groupKey(quest: Groupable): string {
  return quest.campaign ? String(quest.campaign.id) : NO_CAMPAIGN;
}

/** Whether the list shows groups: at least one quest has a campaign. */
export function showsGroups(list: readonly Groupable[]): boolean {
  return list.some((quest) => quest.campaign !== null);
}

export function groupTitle(group: { campaign: GroupCampaign | null }): string {
  return group.campaign?.title ?? NO_CAMPAIGN_TITLE;
}

/** The groups in their order, „Ohne Kampagne“ last. */
export function questGroups<T extends Groupable>(
  list: readonly T[],
): QuestGroup<T>[] {
  const groups = new Map<string, QuestGroup<T>>();
  for (const quest of list) {
    const key = groupKey(quest);
    const group = groups.get(key);
    if (group) group.items.push(quest);
    else groups.set(key, { key, campaign: quest.campaign, items: [quest] });
  }
  const none = groups.get(NO_CAMPAIGN);
  groups.delete(NO_CAMPAIGN);
  return none ? [...groups.values(), none] : [...groups.values()];
}

/** The whole list in grouped order: each group's quests together. */
export function groupedOrder<T extends Groupable>(list: readonly T[]): T[] {
  return questGroups(list).flatMap((group) => group.items);
}

/** Where a group's quests stand in a grouped list: [start, end). */
function rangeOf(
  rows: readonly Groupable[],
  key: string,
): { start: number; end: number } | null {
  const start = rows.findIndex((quest) => groupKey(quest) === key);
  if (start === -1) return null;
  let end = start;
  while (end < rows.length && groupKey(rows[end]!) === key) end += 1;
  return { start, end };
}

const clamp = (value: number, min: number, max: number) =>
  Math.max(min, Math.min(value, max));

/**
 * Where a dropped quest goes: its index among the other quests in grouped
 * order (what `backlogMove` takes). `drop.index` counts within the list of
 * `drop.group`, or within the whole grouped list when no group is named (a
 * flat list, a menu step). The quest stays in its own group: dropped in
 * another group, it goes to the edge of its own nearest that one. A quest
 * whose group is new (it comes from a day) lands where it was dropped,
 * but never inside another group and never below „Ohne Kampagne“.
 */
export function groupedTarget<T extends Groupable>(
  list: readonly T[],
  item: T,
  drop: { group?: string; index: number },
): number {
  const grouped = groupedOrder(list);
  const rows = grouped.filter((quest) => quest.id !== item.id);
  let at = clamp(drop.index, 0, rows.length);
  if (drop.group !== undefined) {
    const target = rangeOf(rows, drop.group);
    at = target
      ? target.start + clamp(drop.index, 0, target.end - target.start)
      : rows.length;
  }
  const own = rangeOf(rows, groupKey(item));
  if (own) return clamp(at, own.start, own.end);
  // The only quest of its group keeps its place among the groups.
  const from = grouped.findIndex((quest) => quest.id === item.id);
  if (from !== -1) return from;
  if (!item.campaign) return rows.length;
  for (const group of questGroups(rows)) {
    const range = rangeOf(rows, group.key)!;
    if (group.key === NO_CAMPAIGN) return Math.min(at, range.start);
    if (at > range.start && at < range.end) return range.end;
  }
  return at;
}

/**
 * „Nach oben“ / „Nach unten“: the quest's index one place on within its
 * group, among the other quests in grouped order; null at the group's edge.
 */
export function groupedStepTarget<T extends Groupable>(
  list: readonly T[],
  item: T,
  direction: "up" | "down",
): number | null {
  const grouped = groupedOrder(list);
  const at = grouped.findIndex((quest) => quest.id === item.id);
  if (at === -1) return null;
  const to = at + (direction === "up" ? -1 : 1);
  const neighbour = grouped[to];
  return neighbour && groupKey(neighbour) === groupKey(item) ? to : null;
}
