import { describe, expect, it } from "vitest";
import {
  groupedOrder,
  groupedStepTarget,
  groupedTarget,
  groupKey,
  NO_CAMPAIGN,
  questGroups,
  showsGroups,
  type Groupable,
} from "./questlog-groups";

const campaign = (id: number) => ({
  id,
  title: `Kampagne ${id}`,
  color: null,
  icon: null,
});
const quest = (id: number, campaignId: number | null = null): Groupable => ({
  id,
  campaign: campaignId === null ? null : campaign(campaignId),
});
const ids = (list: readonly Groupable[]) => list.map(({ id }) => id);

/** The list without the item, with it put back at `index`. */
function placed(list: readonly Groupable[], item: Groupable, index: number) {
  const rows = groupedOrder(list).filter((entry) => entry.id !== item.id);
  rows.splice(index, 0, item);
  return rows;
}

// Stored order: a, none, b, a, none, b
const list = [
  quest(1, 10),
  quest(2),
  quest(3, 20),
  quest(4, 10),
  quest(5),
  quest(6, 20),
];

describe("questGroups", () => {
  it("orders campaigns by their highest quest, Ohne Kampagne last", () => {
    const groups = questGroups(list);
    expect(groups.map(({ key }) => key)).toEqual(["10", "20", NO_CAMPAIGN]);
    expect(groups.map((group) => ids(group.items))).toEqual([
      [1, 4],
      [3, 6],
      [2, 5],
    ]);
    expect(groups[0]!.campaign).toEqual(campaign(10));
    expect(groups[2]!.campaign).toBeNull();
  });

  it("shows groups only once a quest has a campaign", () => {
    expect(showsGroups([quest(1), quest(2)])).toBe(false);
    expect(showsGroups(list)).toBe(true);
    expect(ids(groupedOrder([quest(2), quest(1)]))).toEqual([2, 1]);
  });
});

describe("groupedTarget", () => {
  // Grouped: 1 4 | 3 6 | 2 5
  it("places a quest within its own group's list", () => {
    expect(ids(placed(list, list[3]!, groupedTarget(list, list[3]!, { group: "10", index: 0 }))))
      .toEqual([4, 1, 3, 6, 2, 5]);
    expect(ids(placed(list, list[1]!, groupedTarget(list, list[1]!, { group: NO_CAMPAIGN, index: 5 }))))
      .toEqual([1, 4, 3, 6, 5, 2]);
  });

  it("dropped in another group, goes to its own group's nearest edge", () => {
    // Quest 1 (group 10) dropped in group 20, below it: end of its group.
    expect(ids(placed(list, list[0]!, groupedTarget(list, list[0]!, { group: "20", index: 0 }))))
      .toEqual([4, 1, 3, 6, 2, 5]);
    // Quest 5 (none) dropped at the top of group 10: head of none.
    expect(ids(placed(list, list[4]!, groupedTarget(list, list[4]!, { group: "10", index: 0 }))))
      .toEqual([1, 4, 3, 6, 5, 2]);
  });

  it("reads an index into the whole grouped list when no group is named", () => {
    expect(groupedTarget(list, list[5]!, { index: 0 })).toBe(2);
    expect(groupedTarget(list, list[5]!, { index: 3 })).toBe(3);
  });

  it("keeps the only quest of a group where it is", () => {
    const alone = [quest(1, 10), quest(2, 20), quest(3)];
    expect(groupedTarget(alone, alone[1]!, { group: "10", index: 0 })).toBe(1);
  });

  it("puts a quest from a day with a new campaign between groups, above Ohne Kampagne", () => {
    const fresh = quest(9, 30);
    // Dropped inside group 10: after it.
    expect(groupedTarget(list, fresh, { index: 1 })).toBe(2);
    // Dropped among the quests without campaign: right above them.
    expect(groupedTarget(list, fresh, { index: 6 })).toBe(4);
    // At the very top: a group of its own there.
    expect(groupedTarget(list, fresh, { index: 0 })).toBe(0);
  });

  it("puts a quest from a day without campaign into Ohne Kampagne", () => {
    const flat = [quest(1, 10), quest(2, 10)];
    expect(groupedTarget(flat, quest(9), { index: 0 })).toBe(2);
    expect(groupedTarget(list, quest(9), { group: "10", index: 0 })).toBe(4);
  });

  it("always leaves the list grouped, every quest in its own group", () => {
    // Every quest of a few mixed lists, dropped at every place of every list.
    const lists = [
      list,
      [quest(1), quest(2, 10), quest(3)],
      [quest(1, 10), quest(2, 20), quest(3, 10), quest(4, 30), quest(5, 20)],
      [quest(1, 10)],
    ];
    for (const entries of lists)
      for (const item of entries)
        for (const group of [undefined, "10", "20", "30", NO_CAMPAIGN])
          for (let index = -1; index <= entries.length + 1; index += 1) {
            const result = placed(
              entries,
              item,
              groupedTarget(entries, item, { group, index }),
            );
            // Grouping it again changes nothing: it is grouped already.
            expect(ids(groupedOrder(result))).toEqual(ids(result));
            // The groups keep their order.
            expect(questGroups(result).map(({ key }) => key)).toEqual(
              questGroups(entries).map(({ key }) => key),
            );
          }
  });
});

describe("groupedStepTarget", () => {
  it("steps within the group and stops at its edges", () => {
    // Grouped: 1 4 | 3 6 | 2 5
    expect(groupedStepTarget(list, list[0]!, "down")).toBe(1);
    expect(groupedStepTarget(list, list[3]!, "up")).toBe(0);
    expect(groupedStepTarget(list, list[3]!, "down")).toBeNull();
    expect(groupedStepTarget(list, list[2]!, "up")).toBeNull();
    expect(groupedStepTarget(list, list[0]!, "up")).toBeNull();
    expect(groupedStepTarget(list, list[4]!, "down")).toBeNull();
    expect(groupedStepTarget(list, quest(99), "up")).toBeNull();
  });

  it("keys a group by its campaign", () => {
    expect(groupKey(quest(1, 10))).toBe("10");
    expect(groupKey(quest(1))).toBe(NO_CAMPAIGN);
  });
});
