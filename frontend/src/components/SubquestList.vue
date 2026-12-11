<script setup lang="ts">
import { computed, inject, nextTick, ref, useId, watch } from "vue";
import { createTodo, reorderChildren } from "../api/day-planner.api";
import { notifyDataChanged } from "../composables/data-sync";
import { useSortable } from "../composables/useSortable";
import { TICKS, useTicks, type TickWrite } from "../composables/useTicks";
import type { TodoResponse } from "../types/todo";
import type { HierarchyTodo } from "../types/todo-hierarchy";
import { getCurrentDateInTimeZone } from "../utils/date";
import { doneWords, movedOrder, subquestInput } from "../utils/subquests";
import AppIcon from "./AppIcon.vue";
import CheckRing from "./CheckRing.vue";

/**
 * "Unter-Quests" in a quest's editor: the quests directly below it in
 * their order, each with its handle (drag, or the arrow keys on it), its
 * ring (done with the undo toast, as everywhere), its title, its minutes
 * and "›" to its own editor; last the field that adds one. Every step is
 * written at once, apart from the editor's "Speichern".
 */
const props = defineProps<{
  parent: Pick<TodoResponse, "id" | "title" | "scheduledDate">;
  children: HierarchyTodo[];
  disabled?: boolean;
}>();
const emit = defineEmits<{
  /** Something below changed: the editor reads the tree again. */
  changed: [];
  /** "›": the editor of this quest. */
  open: [id: number];
}>();

const headingId = useId();
const errorMessage = ref<string | null>(null);
const status = ref("");
const busy = ref(false);
const title = ref("");
const field = ref<HTMLInputElement | null>(null);
const list = ref<HTMLElement | null>(null);

/* The order as sorted here, until the tree read after it arrives. */
const sorted = ref<number[] | null>(null);
watch(
  () => props.children,
  () => (sorted.value = null),
);
const rows = computed(() => {
  if (!sorted.value) return props.children;
  const byId = new Map(props.children.map((child) => [child.id, child]));
  return sorted.value.flatMap((id) => byId.get(id) ?? []);
});
const summary = computed(() =>
  rows.value.length ? doneWords(rows.value) : "",
);

/** A step's write: the error stays above the field until the next step. */
const write: TickWrite = async (action, { fallbackError }) => {
  errorMessage.value = null;
  busy.value = true;
  try {
    await action();
    return true;
  } catch (error) {
    errorMessage.value =
      error instanceof Error ? error.message : fallbackError;
    return false;
  } finally {
    busy.value = false;
  }
};
const ticks = inject(TICKS, null) ? useTicks(write) : null;

async function toggle(child: HierarchyTodo): Promise<void> {
  if (busy.value || props.disabled) return;
  const target = { kind: "todo" as const, targetId: child.id, title: child.title };
  const went = !ticks
    ? false
    : child.completed
      ? await ticks.reopen(target)
      : await ticks.complete(target, { onUndone: () => emit("changed") });
  if (went) emit("changed");
}

async function add(): Promise<void> {
  if (busy.value || props.disabled) return;
  let input;
  try {
    input = subquestInput(title.value, props.parent, getCurrentDateInTimeZone());
  } catch (error) {
    errorMessage.value = (error as Error).message;
    return;
  }
  const added = await write(() => createTodo(input), {
    fallbackError: "Die Unter-Quest konnte nicht angelegt werden.",
  });
  if (!added) return;
  status.value = `„${input.title}“ angelegt.`;
  title.value = "";
  notifyDataChanged();
  emit("changed");
  await nextTick();
  field.value?.focus();
}

async function move(from: number, to: number): Promise<void> {
  if (busy.value || props.disabled || from === to) return;
  const child = rows.value[from];
  if (!child) return;
  const ids = movedOrder(rows.value, from, to);
  sorted.value = ids;
  const moved = await write(() => reorderChildren(props.parent.id, ids), {
    fallbackError: "Die Reihenfolge konnte nicht gespeichert werden.",
  });
  if (!moved) {
    sorted.value = null;
    return;
  }
  status.value = `„${child.title}“ steht jetzt an Stelle ${ids.indexOf(child.id) + 1} von ${ids.length}.`;
  notifyDataChanged();
  emit("changed");
}

useSortable(list, {
  item: "[data-subquest-id]",
  handle: ".subquest-list__grip",
  onMove: (from, to) => void move(from, to),
});

/** The arrow keys on a handle move its quest one place. */
async function onGripKey(event: KeyboardEvent, index: number): Promise<void> {
  const step =
    event.key === "ArrowUp" ? -1 : event.key === "ArrowDown" ? 1 : 0;
  if (!step) return;
  event.preventDefault();
  const to = index + step;
  if (to < 0 || to >= rows.value.length) return;
  const id = rows.value[index]!.id;
  await move(index, to);
  await nextTick();
  list.value
    ?.querySelector<HTMLElement>(`[data-subquest-id="${id}"] .subquest-list__grip`)
    ?.focus();
}

/** Enter adds; it never sends the editor's own form. */
function onFieldKey(event: KeyboardEvent): void {
  if (event.key !== "Enter" || event.isComposing) return;
  event.preventDefault();
  void add();
}

function minutes(child: HierarchyTodo): string | null {
  return child.plannedDurationMinutes
    ? `${child.plannedDurationMinutes} Min.`
    : null;
}
</script>

<template>
  <section class="subquest-list dialog-own" :aria-labelledby="headingId">
    <div class="subquest-list__head">
      <h3 :id="headingId" class="subquest-list__title">Unter-Quests</h3>
      <span v-if="summary" class="subquest-list__count">{{ summary }}</span>
    </div>

    <div
      class="subquest-list__card"
      :class="{ 'subquest-list__card--empty': rows.length === 0 }"
    >
      <ul v-if="rows.length" ref="list" class="subquest-list__rows">
        <li
          v-for="(child, index) in rows"
          :key="child.id"
          class="subquest-list__row"
          :data-subquest-id="child.id"
        >
          <button
            class="subquest-list__grip"
            type="button"
            :aria-label="`„${child.title}“ verschieben (Pfeiltasten hoch und runter)`"
            :disabled="disabled || busy"
            @keydown="onGripKey($event, index)"
          >
            <AppIcon name="grip" />
          </button>
          <CheckRing
            class="subquest-list__ring"
            :checked="child.completed"
            :label="
              child.completed
                ? `${child.title} wieder öffnen`
                : `${child.title} erledigen`
            "
            :disabled="disabled || busy || !ticks"
            :aria-pressed="child.completed"
            @toggle="toggle(child)"
          />
          <span
            class="subquest-list__name"
            :class="{ 'subquest-list__name--done': child.completed }"
            >{{ child.title }}</span
          >
          <span v-if="minutes(child)" class="subquest-list__minutes">{{
            minutes(child)
          }}</span>
          <button
            class="subquest-list__open"
            type="button"
            :aria-label="`${child.title} bearbeiten`"
            :disabled="disabled"
            @click="emit('open', child.id)"
          >
            <AppIcon name="chevron" />
          </button>
        </li>
      </ul>

      <div class="subquest-list__add">
        <label class="visually-hidden" :for="`${headingId}-add`"
          >Unter-Quest hinzufügen</label
        >
        <input
          :id="`${headingId}-add`"
          ref="field"
          v-model="title"
          class="subquest-list__input"
          name="subquestTitle"
          maxlength="200"
          autocomplete="off"
          enterkeyhint="done"
          placeholder="Unter-Quest hinzufügen …"
          :disabled="disabled"
          @keydown="onFieldKey"
        />
        <button
          class="subquest-list__plus"
          type="button"
          aria-label="Unter-Quest anlegen"
          :disabled="disabled || busy"
          @click="add"
        >
          <AppIcon name="plus" />
        </button>
      </div>
    </div>

    <p v-if="errorMessage" class="form-error" role="alert">
      {{ errorMessage }}
    </p>
    <p class="visually-hidden" role="status">{{ status }}</p>
  </section>
</template>

<style scoped>
.subquest-list {
  display: grid;
  gap: var(--space-2);
}

.subquest-list__head {
  display: flex;
  gap: var(--space-3);
  align-items: baseline;
  justify-content: space-between;
}

.subquest-list__title {
  margin: 0;
  color: var(--color-ink-muted);
  font-size: 0.875rem;
  font-weight: 700;
}

.subquest-list__count {
  color: var(--color-ink-muted);
  font-size: 0.875rem;
  font-weight: 600;
  font-variant-numeric: tabular-nums;
}

/* One card, rows between hairlines; the field is its last row. */
.subquest-list__card {
  overflow: hidden;
  border: 1px solid var(--color-line);
  border-radius: var(--radius-control);
  background: var(--color-surface);
}

.subquest-list__card--empty {
  border-style: dashed;
  border-color: var(--color-line-strong);
}

.subquest-list__rows {
  margin: 0;
  padding: 0;
  list-style: none;
}

.subquest-list__row {
  display: flex;
  gap: var(--space-1);
  align-items: center;
  min-height: var(--tap);
  padding-right: var(--space-1);
  border-bottom: 1px solid var(--color-line);
  background: var(--color-surface);
}

.subquest-list__name {
  flex: 1;
  min-width: 0;
  overflow: hidden;
  color: var(--color-ink);
  font-weight: 600;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.subquest-list__name--done {
  color: var(--color-ink-muted);
  text-decoration: line-through;
}

.subquest-list__minutes {
  flex: none;
  color: var(--color-ink-muted);
  font-size: 0.875rem;
  font-variant-numeric: tabular-nums;
}

/* Round icon targets of their own (`.dialog-own`: a dialog leaves them be). */
.subquest-list .subquest-list__grip,
.subquest-list .subquest-list__open,
.subquest-list .subquest-list__ring {
  display: grid;
  flex: none;
  width: var(--tap);
  min-height: var(--tap);
  height: var(--tap);
  place-items: center;
  padding: 0;
  border: 0;
  border-radius: 50%;
  background: transparent;
  color: var(--color-ink-muted);
}

.subquest-list .subquest-list__grip {
  width: 2rem;
  border-radius: var(--radius-control);
  color: var(--color-ink-soft);
  cursor: grab;
  touch-action: none;
  -webkit-user-select: none;
  user-select: none;
}

.subquest-list .subquest-list__grip:is(:hover, :focus-visible):not(:disabled),
.subquest-list .subquest-list__open:hover:not(:disabled) {
  background: var(--color-action-tint);
  color: var(--color-action-strong);
}

.subquest-list .subquest-list__ring {
  color: var(--color-on-action);
}

.subquest-list :where(.subquest-list__grip, .subquest-list__open) :deep(svg) {
  width: 1.125rem;
  height: 1.125rem;
}

/* The row being dragged lifts off the card. */
.subquest-list__row.sortable-chosen {
  box-shadow: var(--shadow-card);
}

.subquest-list__add {
  display: flex;
  gap: var(--space-2);
  align-items: center;
  padding: 0 var(--space-1) 0 var(--space-3);
}

.subquest-list .subquest-list__input {
  flex: 1;
  min-width: 0;
  min-height: var(--tap);
  padding: 0;
  border: 0;
  background: transparent;
  color: var(--color-ink);
  font: inherit;
  font-weight: 400;
}

.subquest-list .subquest-list__input:focus-visible {
  outline: none;
}

.subquest-list__add:focus-within {
  outline: 3px solid var(--color-action-strong);
  outline-offset: -3px;
  border-radius: var(--radius-control);
}

/* The round tinted plus: the field's own way to add, besides Enter. */
.subquest-list .subquest-list__plus {
  display: grid;
  flex: none;
  width: var(--tap);
  min-height: var(--tap);
  height: var(--tap);
  place-items: center;
  padding: 0;
  border-radius: 50%;
  background: var(--color-action-tint);
  color: var(--color-action-strong);
}

.subquest-list .subquest-list__plus :deep(svg) {
  width: 1.25rem;
  height: 1.25rem;
}

.subquest-list .subquest-list__plus:hover:not(:disabled) {
  background: var(--color-action-tint-hover);
}
</style>
