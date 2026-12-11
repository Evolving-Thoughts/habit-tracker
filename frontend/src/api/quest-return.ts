import { getTodoHierarchy } from "./todo-hierarchy.api";
import { reorderChildren, updateTodo } from "./day-planner.api";
import { questReturn, type QuestReturn } from "../utils/subquests";

/** Reads where a quest stands now, for `goBack` after a move. */
export async function readReturn(id: number): Promise<QuestReturn> {
  return questReturn(await getTodoHierarchy(), id);
}

/** Puts a quest back below its old quest, at its old place among the others. */
export async function goBack(id: number, place: QuestReturn): Promise<void> {
  await updateTodo(id, { parentId: place.parentId });
  if (place.parentId !== null && place.siblings.length > 1)
    await reorderChildren(place.parentId, place.siblings);
}
