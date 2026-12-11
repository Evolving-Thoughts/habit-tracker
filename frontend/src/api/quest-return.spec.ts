import { beforeEach, describe, expect, it, vi } from "vitest";
import { aHierarchyTodo } from "../test/builders";
import { goBack, readReturn } from "./quest-return";
import { reorderChildren, updateTodo } from "./day-planner.api";
import { getTodoHierarchy } from "./todo-hierarchy.api";

vi.mock("./day-planner.api", () => ({
  reorderChildren: vi.fn(),
  updateTodo: vi.fn(),
}));
vi.mock("./todo-hierarchy.api", () => ({ getTodoHierarchy: vi.fn() }));

beforeEach(() => vi.resetAllMocks());

describe("goBack", () => {
  it("puts a quest back below its quest at its old place", async () => {
    vi.mocked(getTodoHierarchy).mockResolvedValue([
      aHierarchyTodo({ id: 1, parentId: null }),
      aHierarchyTodo({ id: 2, parentId: 1 }),
      aHierarchyTodo({ id: 3, parentId: 1 }),
      aHierarchyTodo({ id: 4, parentId: 1 }),
    ]);
    const place = await readReturn(2);
    await goBack(2, place);
    expect(updateTodo).toHaveBeenCalledWith(2, { parentId: 1 });
    expect(reorderChildren).toHaveBeenCalledWith(1, [2, 3, 4]);
  });

  it("only takes the quest back to the top when it stood there", async () => {
    await goBack(5, { parentId: null, siblings: [] });
    expect(updateTodo).toHaveBeenCalledWith(5, { parentId: null });
    expect(reorderChildren).not.toHaveBeenCalled();
  });
});
