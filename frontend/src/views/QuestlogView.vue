<script setup lang="ts">
import { computed, ref } from "vue";
import { getBacklogTodos, updateTodo } from "../api/day-planner.api";
import { useRowDialogs, type RowDialog } from "../composables/useRowDialogs";
import { useRowHost } from "../composables/useRowHost";
import { useSortable } from "../composables/useSortable";
import { useOrderChanges } from "../composables/useOrderChanges";
import AppIcon from "../components/AppIcon.vue";
import CardMeta from "../components/CardMeta.vue";
import ItemRow from "../components/ItemRow.vue";
import { useCategoryLabels } from "../composables/useCategoryLabels";
import { useViewSession } from "../composables/useViewSession";
import { useTicks } from "../composables/useTicks";
import { getCurrentDateInTimeZone } from "../utils/date";
import CreateButton from "../components/CreateButton.vue";
import QuickAddQuest from "../components/QuickAddQuest.vue";
import CreateItemDialog from "../components/CreateItemDialog.vue";
import RowDialogs from "../components/RowDialogs.vue";
import type { TodoResponse } from "../types/todo";
import { questFacts } from "../utils/card-facts";
import { backlogMove, backlogStep } from "../utils/day-move";
import { measureOf, questRow } from "../utils/row-actions";
import { goBack, readReturn } from "../api/quest-return";
import { nestedLabel, type QuestReturn } from "../utils/subquests";

const page = ref<HTMLElement | null>(null);

const successMessage = ref<string | null>(null);

const creationOpen = ref(false);
/** Opened by a long press on Plus: a quest, its title dictated at once. */
const creationDictate = ref(false);

/** Category names and marks for the meta line. */
const { load: loadCategories, labelOf } = useCategoryLabels();
async function loadDump(): Promise<TodoResponse[]> {
  const [backlog] = await Promise.all([getBacklogTodos(), loadCategories()]);
  return backlog;
}

const session = useViewSession({
  holding: () => rows.holding() || creationOpen.value,
});
const {
  data: todos,
  isLoading,
  errorMessage,
  reload: loadTodos,
} = session.resource(loadDump, {
  initial: [] as TodoResponse[],
  fallbackError: "Die Quests konnten nicht geladen werden.",
});
const { write, applied, busy: isSaving, writeError } = session;

/*
 * A quest's dialogs: the shared editor (at its day for "Anderer Tag …"),
 * "In Kampagne verschieben …" or "Löschen". Each says in the status line
 * what it did; a deleted quest leaves the done list too.
 */
const SAVED: Partial<Record<RowDialog["kind"], string>> = {
  edit: "Änderungen gespeichert.",
  reparent: "Quest verschoben.",
  delete: "Quest gelöscht.",
};
const rows = useRowDialogs({
  root: page,
  session,
  today: getCurrentDateInTimeZone,
  blocked: () => isLoading.value,
  opened: () => {
    writeError.value = null;
    successMessage.value = null;
  },
  saved: (dialog) => {
    if (dialog.kind === "delete") forgetDone(dialog.target.id);
    successMessage.value = SAVED[dialog.kind] ?? null;
  },
});
const dialogOpen = computed(() => rows.dialog.value !== null);

const isBusy = computed(() => {
  return isLoading.value || isSaving.value;
});

/*
 * The server's backlog holds only open todos. Items ticked here stay visible
 * under "N erledigt" until the view is left, so a slip can be taken back.
 */
const doneHere = ref<TodoResponse[]>([]);
const doneOpen = ref(false);
const done = computed(() =>
  doneHere.value.filter(
    (item) => !todos.value.some((open) => open.id === item.id),
  ),
);
function forgetDone(id: number): void {
  doneHere.value = doneHere.value.filter((item) => item.id !== id);
}

/* Rings and the undo toast: `useTicks`. */
const ticks = useTicks(write);

/* Each quest with what its card says about itself. */
const lists = computed(() =>
  [
    { key: "open", items: todos.value },
    { key: "done", items: doneOpen.value ? done.value : [] },
  ].map((list) => ({
    ...list,
    rows: list.items.map((todo) => ({
      todo,
      facts: questFacts(todo, labelOf(todo.categoryId)),
    })),
  })),
);

/** The ring: done, or open again (`useRowHost`). */
function toggleTodo(todo: TodoResponse): void {
  successMessage.value = null;
  void host.tick(todo);
}

/** The editor of a quest. */
function openEditing(todo: TodoResponse): void {
  host.edit(todo);
}

function openCreation(dictate = false): void {
  if (isBusy.value || dialogOpen.value) return;
  successMessage.value = null;
  creationDictate.value = dictate;
  creationOpen.value = true;
}
async function onCreated(): Promise<void> {
  successMessage.value = "Quest erstellt.";
  await applied();
  creationOpen.value = false;
}

/*
 * The Questlog keeps the order it is sorted into: the whole card drags (a
 * finger after a long press), and "Nach oben" / "Nach unten" in its menu
 * do the same by key. The new order shows at once and is then stored.
 */
const openList = ref<HTMLElement | null>(null);
function listRef(key: string) {
  return (element: unknown) => {
    if (key === "open") openList.value = (element as HTMLElement | null) ?? null;
  };
}
const order = useOrderChanges(todos, session, {
  key: "order",
  said: (line) => (successMessage.value = line || null),
  root: page,
});
useSortable(openList, {
  item: "[data-todo-id]",
  onMove: (from, to) => {
    const todo = todos.value[from];
    if (todo && !dialogOpen.value && !isLoading.value)
      void order.run((list) => backlogMove(list, todo, to));
  },
  // Held over the middle of another quest, the card goes below it.
  dropTarget: {
    selector: "[data-nest-target]",
    band: 0.5,
    accepts: () => !dialogOpen.value && !isLoading.value && !isSaving.value,
    onDrop: (item, target) =>
      void nestByDrag(Number(item.dataset.todoId), Number(target.dataset.todoId)),
  },
});

/**
 * Dropped onto another quest: it becomes an Unter-Quest of that one (which
 * leaves the Questlog, now worked on through it), with the toast's way back.
 */
async function nestByDrag(id: number, parentId: number): Promise<void> {
  const todo = todos.value.find((entry) => entry.id === id);
  const parent = todos.value.find((entry) => entry.id === parentId);
  if (!todo || !parent || id === parentId) return;
  let place: QuestReturn = { parentId: todo.parentId, siblings: [] };
  successMessage.value = null;
  const nested = await write(async () => {
    place = await readReturn(id).catch(() => place);
    await updateTodo(id, { parentId });
  }, {
    key: "order",
    fallbackError: "Die Quest konnte nicht verschoben werden.",
  });
  if (!nested) return;
  const label = nestedLabel(todo.title, parent.title);
  successMessage.value = `${label}.`;
  ticks.offerStep(label, () => goBack(id, place));
}
function shiftInList(todo: TodoResponse, direction: "up" | "down"): void {
  if (dialogOpen.value || isLoading.value) return;
  void order.run((list) => backlogStep(list, todo, direction), {
    key: `todo-${todo.id}`,
  });
}

/*
 * What a quest of the list can do, its ring, menu and keys (`useRowHost`).
 * Einplanen for today, tomorrow or next week is the same step as T, D and
 * W, with the editor's own save; "Anderer Tag …" opens the editor at its
 * day field. What only the Questlog has goes with each quest: its place in
 * the order, and the done list, where a quest ticked here stays in sight
 * under "N erledigt" until the view is left (`ticked`).
 */
const host = useRowHost<TodoResponse>({
  root: page,
  today: getCurrentDateInTimeZone,
  session,
  ticks,
  dialogs: rows,
  rows: () => todos.value,
  call: (todo) => ({
    key: `todo-${todo.id}`,
    row: questRow(todo),
    step: (direction) =>
      backlogStep(todos.value, todo, direction)
        ? () => shiftInList(todo, direction)
        : undefined,
    ticked: (done) => {
      forgetDone(todo.id);
      if (!done) return;
      successMessage.value = null;
      doneHere.value = [{ ...todo, completed: true }, ...doneHere.value];
    },
  }),
  said: (line) => (successMessage.value = line),
  busy: () => isBusy.value,
  keys: {
    handlers: {
      "quest.new": () => {
        if (isBusy.value || dialogOpen.value) return;
        openCreation();
      },
    },
  },
});
</script>

<template>
  <main ref="page" class="page questlog">
    <header class="page-header">
      <h1 class="page-title">Questlog</h1>
      <p class="page-lead">Quests ohne Tag, an denen du arbeiten kannst.</p>
    </header>

    <CreateItemDialog
      v-if="creationOpen"
      :dictate="creationDictate"
      kind="todo"
      @close="creationOpen = false"
      @created="onCreated"
    />

    <RowDialogs :dialogs="rows" />

    <div v-if="errorMessage && !dialogOpen" class="alert questlog__alert">
      <p role="alert">{{ errorMessage }}</p>
      <button
        class="btn btn--ground"
        type="button"
        :disabled="isLoading"
        @click="loadTodos()"
      >
        Erneut versuchen
      </button>
    </div>
    <div
      v-if="writeError && !dialogOpen"
      class="alert questlog__alert"
      role="alert"
    >
      <p>{{ writeError }}</p>
    </div>

    <p v-if="successMessage" class="questlog__status" role="status">
      {{ successMessage }}
    </p>

    <!-- A new quest without a day: at the head or the end of the order (↑ / ↓). -->
    <QuickAddQuest
      :date="null"
      label="Quest ins Questlog hinzufügen"
      @created="applied()"
    />

    <div
      v-if="isLoading"
      class="skeleton"
      role="status"
      aria-label="Quests werden geladen"
    >
      <span />
      <span />
      <span />
    </div>

    <template v-else>
      <div
        v-if="todos.length === 0 && !errorMessage"
        class="empty-state questlog__empty"
      >
        <strong>Dein Questlog ist leer.</strong>
        <span>Schreib oben hinein, was ansteht, oder tippe auf Plus.</span>
      </div>

      <!-- Each list opens with an h2, so the rows' h3 never skip a level. -->
      <template v-for="list in lists" :key="list.key">
        <h2
          v-if="list.key === 'done' && done.length"
          class="dump-done__heading"
        >
          <button
            class="fold-toggle dump-done__toggle"
            type="button"
            :aria-expanded="doneOpen"
            aria-controls="dump-done-list"
            @click="doneOpen = !doneOpen"
          >
            {{ done.length }} erledigt
            <AppIcon name="chevron" />
          </button>
        </h2>
        <h2
          v-else-if="list.key !== 'done' && list.items.length"
          class="visually-hidden"
        >
          Offene Quests
        </h2>

        <ul
          v-if="list.items.length"
          :id="list.key === 'done' ? 'dump-done-list' : undefined"
          :ref="listRef(list.key)"
          class="dump-list"
          :aria-label="list.key === 'done' ? 'Erledigt' : 'Offene Quests'"
        >
          <li
            v-for="{ todo, facts } in list.rows"
            :key="todo.id"
            :data-todo-id="todo.id"
            :data-focus-key="`todo-${todo.id}`"
            :data-nest-target="list.key === 'open' ? '' : undefined"
            :data-nest-label="
              list.key === 'open' ? `Unter „${todo.title}“ legen` : undefined
            "
          >
            <ItemRow
              class="dump-item"
              :title="todo.title"
              :state="todo.completed ? 'completed' : 'open'"
              :ring-pressed="todo.completed"
              :busy="isBusy"
              :draggable="!todo.completed"
              :campaign-mark="facts.mark"
              :measure="todo.completed ? null : measureOf(questRow(todo))"
              :menu="host.menu(todo)"
              @toggle="toggleTodo(todo)"
              @edit="openEditing(todo)"
            >
              <template v-if="facts.line.length" #meta>
                <CardMeta :line="facts.line" />
              </template>
              <template v-if="facts.why" #below>
                <p class="card-why card-why--measure">{{ facts.why }}</p>
              </template>
            </ItemRow>
          </li>
        </ul>
      </template>
    </template>

    <!-- After the content in reading order; fixed in place, it looks the same. -->
    <CreateButton
      label="Quest erstellen"
      :disabled="isBusy || dialogOpen"
      @click="openCreation()"
      @dictate="openCreation(true)"
    />
  </main>
</template>

<style scoped>
.questlog__alert,
.questlog__empty {
  margin-bottom: var(--space-4);
}

.questlog__status {
  margin: 0 0 var(--space-4);
  color: var(--color-ink-muted);
  font-weight: 600;
}

/* List: each quest on the shared row (ItemRow). */
.dump-list {
  display: grid;
  gap: var(--space-2);
  margin: 0;
  padding: 0;
  list-style: none;
}

/*
 * A quest held over the middle of another one goes below it: that row
 * rises as the target, outlined in ink, and says so in a pill.
 */
.dump-list > li {
  position: relative;
  border-radius: var(--radius-card);
  transition:
    outline-color 160ms var(--ease-out),
    background-color 160ms var(--ease-out);
}

[data-card-dragging] .dump-list > li.drop-target--over {
  outline: 2px solid var(--color-ink);
  outline-offset: 2px;
  background: var(--color-action-tint-hover);
}

[data-card-dragging] .dump-list > li.drop-target--over::after {
  content: attr(data-nest-label);
  position: absolute;
  top: 50%;
  right: var(--space-4);
  max-width: 60%;
  padding: var(--space-1) var(--space-3);
  overflow: hidden;
  border-radius: var(--radius-pill);
  background: var(--color-ink);
  color: var(--color-surface);
  font-size: 0.875rem;
  font-weight: 700;
  text-overflow: ellipsis;
  white-space: nowrap;
  translate: 0 -50%;
  pointer-events: none;
}

/* Finished items fold away, like on Heute; the heading only carries the level. */
.dump-done__heading {
  margin: 0;
  font: inherit;
}

/* The shared disclosure (.fold-toggle in style.css); only its place here. */
.dump-done__toggle {
  margin: var(--space-5) 0 var(--space-2);
}

</style>
