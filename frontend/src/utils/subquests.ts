import type { CreateTodoInput, TodoResponse } from "../types/todo";
import type { HierarchyTodo } from "../types/todo-hierarchy";
import { hierarchyChildren } from "./todo-hierarchy";

/*
 * Unter-Quests: the quests below a quest that is no campaign. A quest's
 * campaign is the field "Kampagne" while it is at the top or directly in a
 * campaign; below another quest it is that quest's (the campaign of the
 * tree) and cannot differ (PRODUCT.md › Kampagnen und Dailies verbunden).
 */

/** Where a quest stands, as its editor shows it. */
export type QuestPlace =
  /** At the top or directly in a campaign: the field "Kampagne" chooses. */
  | { kind: "campaign" }
  /** Below another quest: the card "Unter-Quest von". */
  | {
      kind: "subquest";
      parentId: number;
      /** Known once the tree is loaded. */
      parentTitle: string | null;
      campaign: TodoResponse["campaign"];
    };

/**
 * A quest whose parent is itself below something is an Unter-Quest; one
 * whose parent is at the top stands directly in that campaign.
 */
export function questPlace(
  todo: TodoResponse,
  tree: HierarchyTodo[] | null,
): QuestPlace {
  if (todo.parentId === null) return { kind: "campaign" };
  const parent = tree?.find((entry) => entry.id === todo.parentId) ?? null;
  const parentAtTop = parent
    ? parent.parentId === null
    : todo.campaign?.id === todo.parentId;
  if (parentAtTop) return { kind: "campaign" };
  return {
    kind: "subquest",
    parentId: todo.parentId,
    parentTitle: parent?.title ?? null,
    campaign: todo.campaign,
  };
}

/** "Lösen": a quest directly in the same campaign, or at the top without one. */
export function releasedParentId(todo: Pick<TodoResponse, "campaign">): number | null {
  return todo.campaign?.id ?? null;
}

/** The quests directly below `id`, in their order. */
export function childrenOf(
  tree: HierarchyTodo[],
  id: number,
): HierarchyTodo[] {
  return hierarchyChildren(tree).get(id) ?? [];
}

/** "1 von 3 erledigt". */
export function doneWords(children: Pick<HierarchyTodo, "completed">[]): string {
  const done = children.filter((child) => child.completed).length;
  return `${done} von ${children.length} erledigt`;
}

/**
 * A new Unter-Quest from the editor's field: below the quest, on its day
 * while that day has not passed (a planned quest split into steps keeps
 * them on its day), without a time. The category is left to the server,
 * which gives it the quest's; the campaign follows through the tree.
 */
export function subquestInput(
  title: string,
  parent: Pick<TodoResponse, "id" | "scheduledDate">,
  today: string,
): CreateTodoInput {
  const trimmed = title.trim();
  if (!trimmed) throw new Error("Bitte gib einen Titel ein.");
  if (trimmed.length > 200)
    throw new Error("Der Titel darf höchstens 200 Zeichen enthalten.");
  const day = parent.scheduledDate;
  return {
    title: trimmed,
    parentId: parent.id,
    scheduledDate: day && day >= today ? day : null,
    timeOfDay: null,
    plannedDurationMinutes: null,
  };
}

/** A quest "Unter eine Quest legen …" may go below, as the dialog lists it. */
export type NestChoice = {
  todo: HierarchyTodo;
  /** Titles above it, from the top down. */
  lead: string[];
  /** The campaign at the top of its tree; null for a loose quest. */
  campaign: HierarchyTodo | null;
};

/**
 * Every open quest `id` may go below: not itself, nothing below it and no
 * campaign (for those there is "In Kampagne verschieben …"), in tree order.
 */
export function nestChoices(tree: HierarchyTodo[], id: number): NestChoice[] {
  const groups = hierarchyChildren(tree);
  const choices: NestChoice[] = [];
  const seen = new Set<number>();
  type Step = { todo: HierarchyTodo; lead: string[]; top: HierarchyTodo };
  // Iterative, like visibleHierarchy: a deep chain must not overflow the stack.
  const stack: Step[] = (groups.get(null) ?? [])
    .slice()
    .reverse()
    .map((top) => ({ todo: top, lead: [], top }));
  while (stack.length) {
    const { todo, lead, top } = stack.pop()!;
    if (seen.has(todo.id) || todo.id === id) continue;
    seen.add(todo.id);
    if (!todo.completed && !todo.isCampaign)
      choices.push({
        todo,
        lead,
        campaign: top.isCampaign ? top : null,
      });
    const here = [...lead, todo.title];
    for (const child of (groups.get(todo.id) ?? []).slice().reverse())
      stack.push({ todo: child, lead: here, top });
  }
  return choices;
}

/** The toast after a quest went below another: "„A“ liegt jetzt unter „B“". */
export function nestedLabel(title: string, parentTitle: string): string {
  return `„${title}“ liegt jetzt unter „${parentTitle}“`;
}

/** The ids of `children` with `id` moved to `to`, for `reorderChildren`. */
export function movedOrder(
  children: { id: number }[],
  from: number,
  to: number,
): number[] {
  const ids = children.map((child) => child.id);
  if (from < 0 || from >= ids.length) return ids;
  const [moved] = ids.splice(from, 1);
  ids.splice(Math.max(0, Math.min(to, ids.length)), 0, moved!);
  return ids;
}

/**
 * The way back to where a quest stands now: below which quest and, there,
 * between which siblings. A quest that moves elsewhere comes last at its new
 * place, so taking it back needs the old order too.
 */
export type QuestReturn = { parentId: number | null; siblings: number[] };

export function questReturn(tree: HierarchyTodo[], id: number): QuestReturn {
  const parentId = tree.find((todo) => todo.id === id)?.parentId ?? null;
  return {
    parentId,
    siblings:
      parentId === null ? [] : childrenOf(tree, parentId).map((todo) => todo.id),
  };
}
