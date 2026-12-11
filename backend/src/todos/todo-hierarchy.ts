/**
 * Todo hierarchy: every rule about the tree, over an in-memory snapshot of
 * todos (all of a user's todos, an ancestor chain, or a subtree). No I/O and
 * no framework exceptions; the service maps the two error types to HTTP.
 *
 * A parent's own completion is independent of its subtree: nothing here
 * completes or reopens other nodes. Progress shows the todos below a node,
 * never the node itself.
 */
export interface HierarchyTodo {
  id: number;
  parentId?: number | null;
  completed: boolean;
  plannedDurationMinutes: number | null;
}
export interface TodoProgress {
  mode: 'count' | 'duration';
  completed: number;
  total: number;
  percentage: number;
  knownDurationMinutes: number;
  /** Todos below the node, and how many of them are done. */
  todoCount: number;
  doneCount: number;
}

/** What inheriting a reason needs to know about a todo. */
export interface WhyNode {
  id: number;
  parentId?: number | null;
  why?: string | null;
  title: string;
}
/** A reason taken over from an ancestor, and which one. */
export type InheritedWhy = { text: string; fromId: number; fromTitle: string };

/**
 * The reason a todo below `parentId` takes over: that of the nearest
 * ancestor stating one. Null at the top level, when no ancestor has a reason,
 * or when the chain leaves the snapshot. Stops on a cycle instead of looping.
 */
export function inheritedWhy(
  nodes: ReadonlyMap<number, WhyNode>,
  parentId: number | null | undefined,
): InheritedWhy | null {
  const seen = new Set<number>();
  let current = parentId ?? null;
  while (current !== null && !seen.has(current)) {
    seen.add(current);
    const node = nodes.get(current);
    if (!node) return null;
    if (node.why)
      return { text: node.why, fromId: node.id, fromTitle: node.title };
    current = node.parentId ?? null;
  }
  return null;
}

/**
 * Todos in the order siblings are shown: by their sorted place, unsorted
 * ones after (newest last), each group by id. Only siblings compare in a
 * meaningful way; the whole list keeps that order within every parent.
 */
export function bySiblingOrder<
  T extends { id: number; siblingPosition: number | null },
>(todos: T[]): T[] {
  return [...todos].sort(
    (a, b) =>
      (a.siblingPosition ?? Infinity) - (b.siblingPosition ?? Infinity) ||
      a.id - b.id,
  );
}

/** The requested placement is invalid (client error). */
export class InvalidPlacementError extends Error {}
/** Stored data contains a cycle (server-side integrity problem). */
export class CorruptHierarchyError extends Error {
  constructor() {
    super('Invalid todo hierarchy');
  }
}

export class TodoTree<T extends HierarchyTodo> {
  private constructor(
    private readonly byId: Map<number, T>,
    private readonly children: Map<number, T[]>,
    /** Nodes without a parent in the snapshot, in id order. */
    readonly roots: T[],
  ) {}

  /**
   * Builds the tree. A node whose parent is not in the snapshot counts as a
   * root, so a partial snapshot (or an orphan) never breaks reading.
   * Throws CorruptHierarchyError if the stored parents form a cycle.
   */
  static of<T extends HierarchyTodo>(todos: T[]): TodoTree<T> {
    const sorted = [...todos].sort((a, b) => a.id - b.id);
    const byId = new Map(sorted.map((todo) => [todo.id, todo]));
    const children = new Map<number, T[]>();
    const roots: T[] = [];
    for (const todo of sorted) {
      const parentId = todo.parentId ?? null;
      if (parentId === null || !byId.has(parentId)) roots.push(todo);
      else {
        const siblings = children.get(parentId);
        if (siblings) siblings.push(todo);
        else children.set(parentId, [todo]);
      }
    }
    const tree = new TodoTree(byId, children, roots);
    // Every node must be reachable from a root; the rest sit on a cycle.
    let reachable = 0;
    tree.walk(roots, () => reachable++);
    if (reachable !== byId.size) throw new CorruptHierarchyError();
    return tree;
  }

  get(id: number): T | undefined {
    return this.byId.get(id);
  }

  /** The node and all its descendants, in id order. */
  subtree(rootId: number): T[] {
    const root = this.byId.get(rootId);
    if (!root) return [];
    const nodes: T[] = [];
    this.walk([root], (node) => nodes.push(node));
    return nodes.sort((a, b) => a.id - b.id);
  }

  /**
   * Checks that todo `id` (null for a new todo) may sit below `parentId`.
   * The snapshot must contain the parent's ancestor chain.
   */
  assertCanPlace(id: number | null, parentId: number | null): void {
    let current = parentId;
    const seen = new Set<number>();
    while (current !== null) {
      if (current === id)
        throw new InvalidPlacementError(
          'A todo cannot be moved below itself or a descendant',
        );
      if (seen.has(current)) throw new CorruptHierarchyError();
      seen.add(current);
      const node = this.byId.get(current);
      if (!node) {
        if (current === parentId)
          throw new InvalidPlacementError('Parent is unavailable');
        return; // The chain ends at a node whose parent is gone: a root.
      }
      current = node.parentId ?? null;
    }
  }

  /**
   * Bottom-up progress of the todos below every node; each counts once. The
   * node itself is left out, so a campaign with three quests shows "1/3":
   * its own completion is its own (see the class comment), not progress.
   * A todo without todos below it has no progress (`todoCount` 0).
   */
  progress(): Map<number, TodoProgress> {
    const totals = new Map<
      number,
      {
        count: number;
        done: number;
        known: number;
        doneMinutes: number;
        missing: number;
      }
    >();
    const result = new Map<number, TodoProgress>();
    // Reverse pre-order visits every child before its parent (iterative, no depth limit).
    const order: T[] = [];
    this.walk(this.roots, (node) => order.push(node));
    for (const node of order.reverse()) {
      // What lies below the node; its parent adds the node itself on top.
      const below = { count: 0, done: 0, known: 0, doneMinutes: 0, missing: 0 };
      for (const child of this.children.get(node.id) ?? []) {
        const sub = totals.get(child.id)!;
        below.count += sub.count;
        below.done += sub.done;
        below.known += sub.known;
        below.doneMinutes += sub.doneMinutes;
        below.missing += sub.missing;
      }
      const minutes = node.plannedDurationMinutes;
      totals.set(node.id, {
        count: below.count + 1,
        done: below.done + Number(node.completed),
        known: below.known + (minutes ?? 0),
        doneMinutes: below.doneMinutes + (node.completed ? (minutes ?? 0) : 0),
        missing: below.missing + Number(minutes == null),
      });
      const byDuration = below.count > 0 && below.missing === 0;
      const completed = byDuration ? below.doneMinutes : below.done;
      const total = byDuration ? below.known : below.count;
      result.set(node.id, {
        mode: byDuration ? 'duration' : 'count',
        completed,
        total,
        percentage: total > 0 ? (completed / total) * 100 : 0,
        knownDurationMinutes: below.known,
        todoCount: below.count,
        doneCount: below.done,
      });
    }
    return result;
  }

  /** Iterative depth-first walk from `starts`, never visiting a node twice. */
  private walk(starts: T[], visit: (node: T) => void): void {
    const stack = [...starts].reverse();
    const seen = new Set<number>();
    while (stack.length) {
      const node = stack.pop()!;
      if (seen.has(node.id)) continue;
      seen.add(node.id);
      visit(node);
      const next = this.children.get(node.id) ?? [];
      for (let i = next.length - 1; i >= 0; i--) stack.push(next[i]);
    }
  }
}
