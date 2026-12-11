<script setup lang="ts">
import { computed, type Ref } from "vue";
import AppIcon from "./AppIcon.vue";
import PlanEntry from "./PlanEntry.vue";
import QuestGroupHeading from "./QuestGroupHeading.vue";
import QuickAddQuest from "./QuickAddQuest.vue";
import SortableList from "./SortableList.vue";
import { useBoardList } from "../composables/useBoardList";
import { useCampaignFolds } from "../composables/useCampaignFolds";
import { dragData, drags, entryKey } from "../utils/day-entry";
import type { BoardDrop } from "../utils/day-move";
import type { MenuEntry } from "../utils/row-actions";
import {
  groupTitle,
  questGroups,
  showsGroups,
  type GroupCampaign,
} from "../utils/questlog-groups";
import { questlogEntry, type QuestlogQuest } from "../utils/week-plan";

/**
 * The Questlog at the far left of the board: open quests without a day in
 * the Questlog's own order. Each card drags onto any day, or to another
 * place in the column; a quest from the board dropped here loses its day.
 * The keyboard plans and sorts through each card's menu (the Plan's:
 * the board's days first, the stopwatch, up and down).
 * On top a quick add puts a new quest at the head or the end of its order.
 * Once a quest has a campaign the column is sorted by campaign like the
 * Questlog (`questlog-groups.ts`): each group folds (shared with the
 * Questlog, `useCampaignFolds`) and is a list of its own, and a quest
 * dropped here goes into its own group. Collapsed it is a slim rail.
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

/** Each list of the column takes cards from the whole board. */
function sortList(list: Ref<HTMLElement | null>): void {
  useBoardList(list, {
    place: () => "questlog",
    group: "week-plan",
    busy: () => props.busy,
    takes: () => props.open,
    onDrop: (drop) => emit("move", drop),
  });
}

const folds = useCampaignFolds();
const FLAT = "all";
type Group = {
  key: string;
  campaign: GroupCampaign | null;
  flat: boolean;
  items: QuestlogQuest[];
};
const groups = computed<Group[]>(() =>
  showsGroups(props.todos)
    ? questGroups(props.todos).map((group) => ({ ...group, flat: false }))
    : [{ key: FLAT, campaign: null, flat: true, items: props.todos }],
);

/* Shown like the board's rows; the day is only set once it lands. */
const lists = computed(() =>
  groups.value.map((group) => ({
    ...group,
    shown: group.flat || folds.isOpen(group.key),
    entries: group.items.map((todo) => ({
      todo,
      entry: questlogEntry(todo, null),
    })),
  })),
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
      <template v-for="list in lists" :key="list.key">
        <QuestGroupHeading
          v-if="!list.flat"
          class="plan-questlog__group"
          :campaign="list.campaign"
          :count="list.items.length"
          :open="list.shown"
          :controls="`plan-questlog-group-${list.key}`"
          :level="3"
          @toggle="folds.toggle(list.key)"
        />
        <SortableList
          v-if="list.shown"
          :id="list.flat ? undefined : `plan-questlog-group-${list.key}`"
          tag="ol"
          class="plan-questlog__list"
          :class="{ 'plan-questlog__list--group': !list.flat }"
          :aria-label="list.flat ? 'Quests ohne Tag' : groupTitle(list)"
          :data-questlog-group="list.flat ? undefined : list.key"
          :sorts="sortList"
        >
          <li
            v-for="{ todo, entry } in list.entries"
            :key="todo.id"
            :data-focus-key="entryKey(entry)"
            v-bind="dragData(entry, today)"
          >
            <PlanEntry
              :entry="entry"
              :busy="busy"
              :draggable="drags(entry, today)"
              :menu="menu(todo)"
              :heading="list.flat ? 3 : 4"
              @edit="emit('edit', todo)"
            />
          </li>
          <li v-if="!todos.length" class="plan-questlog__empty">
            Nichts im Questlog.
          </li>
        </SortableList>
      </template>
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
  /* The quick-add field's own width may not widen the column. */
  grid-template-columns: minmax(0, 1fr);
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

/* A group's list holds only its quests; drops land in its own group anyway. */
.plan-questlog__list--group {
  min-height: 0;
}

/* The group's head sits in the column's own inset, a step below the group above. */
.plan-questlog__group {
  margin-top: var(--space-2);
}

.plan-questlog__group :deep(.fold-toggle) {
  width: 100%;
  padding-right: var(--space-2);
}

.plan-questlog__group :deep(.quest-group__name) {
  flex: 1;
  text-align: start;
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
