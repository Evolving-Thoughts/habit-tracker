import { describe, expect, it } from "vitest";
import { aHierarchyTodo, aTodo } from "../test/builders";
import {
  childrenOf,
  doneWords,
  movedOrder,
  nestChoices,
  questReturn,
  questPlace,
  releasedParentId,
  subquestInput,
} from "./subquests";

const BUCH = { id: 1, title: "Buch", color: null, icon: null };
const TREE = [
  aHierarchyTodo({ id: 1, title: "Buch", isCampaign: true }),
  aHierarchyTodo({ id: 2, title: "Kapitel 1", parentId: 1, campaign: BUCH }),
  aHierarchyTodo({ id: 3, title: "Szene", parentId: 2, campaign: BUCH }),
  aHierarchyTodo({
    id: 4,
    title: "Erledigt",
    parentId: 2,
    completed: true,
    campaign: BUCH,
  }),
  aHierarchyTodo({ id: 5, title: "Zahnarzt" }),
];

describe("questPlace", () => {
  it("chooses the campaign at the top and directly in a campaign", () => {
    expect(questPlace(aTodo({ id: 5 }), TREE)).toEqual({ kind: "campaign" });
    expect(
      questPlace(aTodo({ id: 2, parentId: 1, campaign: BUCH }), TREE),
    ).toEqual({ kind: "campaign" });
  });

  it("names the quest above and the campaign of the tree below a quest", () => {
    expect(
      questPlace(aTodo({ id: 3, parentId: 2, campaign: BUCH }), TREE),
    ).toEqual({
      kind: "subquest",
      parentId: 2,
      parentTitle: "Kapitel 1",
      campaign: BUCH,
    });
  });

  it("reads the place from the quest itself before the tree is loaded", () => {
    expect(
      questPlace(aTodo({ id: 2, parentId: 1, campaign: BUCH }), null),
    ).toEqual({ kind: "campaign" });
    expect(
      questPlace(aTodo({ id: 3, parentId: 2, campaign: BUCH }), null),
    ).toMatchObject({ kind: "subquest", parentTitle: null });
  });
});

describe("releasedParentId", () => {
  it("goes directly into the campaign, or to the top without one", () => {
    expect(releasedParentId({ campaign: BUCH })).toBe(1);
    expect(releasedParentId({ campaign: null })).toBeNull();
  });
});

describe("childrenOf and doneWords", () => {
  it("counts the done quests directly below", () => {
    const children = childrenOf(TREE, 2);
    expect(children.map(({ id }) => id)).toEqual([3, 4]);
    expect(doneWords(children)).toBe("1 von 2 erledigt");
    expect(childrenOf(TREE, 5)).toEqual([]);
  });
});

describe("subquestInput", () => {
  it("keeps the quest's day while it has not passed, never a time", () => {
    const parent = { id: 2, scheduledDate: "2026-12-12" };
    expect(subquestInput(" Gliederung ", parent, "2026-12-11")).toEqual({
      title: "Gliederung",
      parentId: 2,
      scheduledDate: "2026-12-12",
      timeOfDay: null,
      plannedDurationMinutes: null,
    });
    expect(
      subquestInput("Alt", { id: 2, scheduledDate: "2026-12-01" }, "2026-12-11")
        .scheduledDate,
    ).toBeNull();
    expect(
      subquestInput("Ohne", { id: 2, scheduledDate: null }, "2026-12-11")
        .scheduledDate,
    ).toBeNull();
  });

  it("refuses an empty or too long title", () => {
    const parent = { id: 2, scheduledDate: null };
    expect(() => subquestInput("  ", parent, "2026-12-11")).toThrow(
      "Bitte gib einen Titel ein.",
    );
    expect(() => subquestInput("x".repeat(201), parent, "2026-12-11")).toThrow(
      "höchstens 200",
    );
  });
});

describe("nestChoices", () => {
  const titles = (id: number) =>
    nestChoices(TREE, id).map((choice) =>
      [...choice.lead, choice.todo.title].join(" › "),
    );

  it("lists open quests that are no campaign, never the quest or below it", () => {
    expect(titles(5)).toEqual(["Buch › Kapitel 1", "Buch › Kapitel 1 › Szene"]);
    expect(titles(2)).toEqual(["Zahnarzt"]);
  });

  it("names the campaign of the tree, none for a loose quest", () => {
    const [kapitel] = nestChoices(TREE, 5);
    expect(kapitel!.campaign?.id).toBe(1);
    const [zahnarzt] = nestChoices(TREE, 3).filter(
      (choice) => choice.todo.id === 5,
    );
    expect(zahnarzt!.campaign).toBeNull();
  });
});

describe("movedOrder", () => {
  it("moves one id to its new place", () => {
    const children = [{ id: 1 }, { id: 2 }, { id: 3 }];
    expect(movedOrder(children, 0, 2)).toEqual([2, 3, 1]);
    expect(movedOrder(children, 2, 0)).toEqual([3, 1, 2]);
    expect(movedOrder(children, 5, 0)).toEqual([1, 2, 3]);
  });
});

describe("questReturn", () => {
  it("keeps the old quest and the order of the quests there", () => {
    const tree = [
      aHierarchyTodo({ id: 1, parentId: null }),
      aHierarchyTodo({ id: 2, parentId: 1 }),
      aHierarchyTodo({ id: 3, parentId: 1 }),
      aHierarchyTodo({ id: 4, parentId: 1 }),
    ];
    expect(questReturn(tree, 3)).toEqual({ parentId: 1, siblings: [2, 3, 4] });
    expect(questReturn(tree, 1)).toEqual({ parentId: null, siblings: [] });
  });
});
