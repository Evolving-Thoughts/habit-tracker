<script setup lang="ts">
import { computed, ref } from "vue";
import AppIcon from "./AppIcon.vue";
import PlanEntry from "./PlanEntry.vue";
import QuickAddQuest from "./QuickAddQuest.vue";
import { useSortable } from "../composables/useSortable";
import { dragData, drags, DRAGGABLE, entryKey } from "../utils/day-entry";
import { boardDrop, type BoardDrop } from "../utils/day-move";
import type { MenuEntry } from "../utils/row-actions";
import { questlogEntry, type QuestlogQuest } from "../utils/week-plan";

/**
 * The Questlog at the far left of the board: open quests without a day in
 * the Questlog's own order. Each card drags onto any day, or to another
 * place in the column; a quest from the board dropped here loses its day.
 * The keyboard plans and sorts through each card's menu (the Plan's:
 * the board's days first, the stopwatch, up and down).
 * On top a quick add puts a new quest at the head or the end of its order.
 * Collapsed it is a slim rail.
 */
const props = defineProps<{
  todos: QuestlogQuest[];
  today: string;
  open: boolean;
  busy: boolean;
  /** A card's "Aktionen für …". */
  menu: (todo: QuestlogQuest) => MenuEntry[];
}>();

const emit = defineEmits<{
  toggle: [];
  /** A card was dropped on a day or at a place in the column. */
  move: [drop: BoardDrop];
  edit: [todo: QuestlogQuest];
  /** The quick add made a quest. */
  created: [];
}>();

const list = ref<HTMLElement | null>(null);
useSortable(list, {
  item: DRAGGABLE,
  group: "week-plan",
  accepts: () => props.open && !props.busy,
  onMove: (_from, _to, { item, list: target, index }) => {
    const drop = boardDrop(item, target, index);
    if (drop && !props.busy) emit("move", drop);
  },
});

/* Shown like the board's rows; the day is only set once it lands. */
const entries = computed(() =>
  props.todos.map((todo) => ({ todo, entry: questlogEntry(todo, null) })),
);
</script>

<template>
  <aside
    class="plan-questlog"
    :class="{ 'plan-questlog--closed': !open }"
    aria-labelledby="plan-questlog-title"
  >
    <header class="plan-questlog__header">
      <h2 id="plan-questlog-title" class="plan-questlog__title">
        <AppIcon name="questlog" />
        <span class="plan-questlog__name">Questlog</span>
        <span class="count">{{ todos.length }}</span>
      </h2>
      <button
        type="button"
        class="btn btn--quiet btn--icon plan-questlog__toggle"
        :aria-expanded="open"
        aria-controls="plan-questlog-list"
        :aria-label="open ? 'Questlog ausblenden' : 'Questlog einblenden'"
        :title="open ? 'Questlog ausblenden' : 'Questlog einblenden'"
        @click="emit('toggle')"
      >
        <AppIcon :name="open ? 'chevron-left' : 'chevron'" />
      </button>
    </header>
    <div v-show="open" id="plan-questlog-list" class="plan-questlog__body">
      <QuickAddQuest
        column
        :date="null"
        label="Quest ins Questlog hinzufügen"
        :place-toggle="false"
        @created="emit('created')"
      />
      <p class="plan-questlog__lead">
        Auf einen Tag ziehen oder über „…“ einplanen.
      </p>
      <ol
        ref="list"
        class="plan-questlog__list"
        aria-label="Quests ohne Tag"
        data-questlog
      >
        <li
          v-for="{ todo, entry } in entries"
          :key="todo.id"
          :data-focus-key="entryKey(entry)"
          v-bind="dragData(entry, today)"
        >
          <PlanEntry
            :entry="entry"
            :busy="busy"
            :draggable="drags(entry, today)"
            :menu="menu(todo)"
            @edit="emit('edit', todo)"
          />
        </li>
        <li v-if="!todos.length" class="plan-questlog__empty">
          Nichts im Questlog.
        </li>
      </ol>
    </div>
  </aside>
</template>

<style scoped>
/*
 * It stays at the left edge when the board has to scroll sideways, so the
 * Questlog never leaves the view: its translucent surface lies on an opaque
 * ground, and the ground also covers the gap the days scroll through.
 */
.plan-questlog {
  position: sticky;
  left: 0;
  z-index: 1;
  display: flex;
  flex-direction: column;
  gap: var(--space-2);
  min-width: 0;
  padding: var(--space-2) var(--space-2) var(--space-2);
  border-radius: var(--radius-card);
  background-color: var(--color-ground);
  background-image: linear-gradient(
    var(--color-surface-faint),
    var(--color-surface-faint)
  );
  box-shadow: var(--space-2) 0 0 0 var(--color-ground);
}

.plan-questlog__header {
  display: flex;
  gap: var(--space-1);
  align-items: center;
  justify-content: space-between;
  padding-left: var(--space-2);
}

.plan-questlog__title {
  display: flex;
  gap: var(--space-2);
  align-items: center;
  min-width: 0;
  margin: 0;
  font-size: 1rem;
  font-weight: 800;
  line-height: 1.3;
}

.plan-questlog__title :deep(svg) {
  width: 1.125rem;
  height: 1.125rem;
  color: var(--color-ink-muted);
}

.plan-questlog__title .count {
  font-size: 0.875rem;
}

.plan-questlog__lead {
  margin: 0;
  padding: 0 var(--space-2);
  color: var(--color-ink-muted);
  font-size: 0.8125rem;
  font-weight: 600;
}

.plan-questlog__body {
  display: grid;
  gap: var(--space-2);
}

/* The list is also where drops land, so it never collapses. */
.plan-questlog__list {
  display: grid;
  gap: var(--space-2);
  align-content: start;
  min-height: var(--tap);
  margin: 0;
  padding: 0;
  list-style: none;
}

.plan-questlog__empty {
  padding: var(--space-2);
  color: var(--color-ink-muted);
  font-size: 0.875rem;
}

/* Collapsed: a rail as wide as its toggle, the count below it. */
.plan-questlog--closed {
  align-items: center;
  width: var(--tap);
  padding-inline: 0;
}

.plan-questlog--closed .plan-questlog__header {
  flex-direction: column-reverse;
  gap: var(--space-2);
  padding-left: 0;
}

.plan-questlog--closed .plan-questlog__title {
  flex-direction: column;
  gap: var(--space-1);
}

.plan-questlog--closed .plan-questlog__name {
  writing-mode: vertical-rl;
  transform: rotate(180deg);
  font-size: 0.875rem;
}

/*
 * On a phone the Questlog is the board's first column like any other, a
 * screen wide: it neither sticks nor folds away, the chips above reach it.
 */
@media (max-width: 39.99rem) {
  .plan-questlog {
    position: static;
    padding: var(--space-3) 0.375rem 0.375rem;
    box-shadow: none;
  }

  .plan-questlog__header {
    min-height: var(--tap);
  }

  .plan-questlog__toggle {
    display: none;
  }
}
</style>
