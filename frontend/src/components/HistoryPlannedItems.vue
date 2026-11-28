<script lang="ts">
import type { HistoryPlannedItem } from "../types/history";
import type { MenuEntry } from "../utils/row-actions";

/** What the calendar lets a planned row do; the view owns every write. */
export type PlannedActions = {
  /** Open quests and today's Daily runs get the ring, ticked like on Heute. */
  checkable: (item: HistoryPlannedItem) => boolean;
  complete: (item: HistoryPlannedItem) => void;
  /** The title opens the editor where the entry is stored. */
  editable: (item: HistoryPlannedItem) => boolean;
  edit: (item: HistoryPlannedItem) => void;
  /** "Aktionen für …": quick moves, "Anderer Tag …" and "Bearbeiten". */
  menu: (item: HistoryPlannedItem) => MenuEntry[];
  /** ▶ on an open quest and on a daily run that is due. */
  measure: (item: HistoryPlannedItem) => {
    kind: "todo" | "occurrence";
    targetId: number;
    eligible: boolean;
  } | null;
  busy: (item: HistoryPlannedItem) => boolean;
};
</script>

<script setup lang="ts">
import { computed } from "vue";
import CardMeta from "./CardMeta.vue";
import ItemRow from "./ItemRow.vue";
import { historyFacts } from "../utils/card-facts";

const props = defineProps<{
  items: HistoryPlannedItem[];
  /** Without it the list is read-only. */
  actions?: PlannedActions;
}>();

/* Each row with what it says about itself. */
const rows = computed(() =>
  props.items.map((item) => ({ item, facts: historyFacts(item) })),
);

const can = <K extends "checkable" | "editable">(
  kind: K,
  item: HistoryPlannedItem,
) => props.actions?.[kind](item) ?? false;
/* Rows without a ring keep its place, so all titles of the list line up. */
const anyCheckable = computed(() =>
  props.items.some((item) => can("checkable", item)),
);
</script>

<template>
  <ul class="planned-items">
    <li
      v-for="{ item, facts } in rows"
      :key="item.key"
      class="planned-item"
      :data-focus-key="item.key"
    >
      <ItemRow
        :title="item.title"
        :checkable="can('checkable', item)"
        :keep-ring-column="anyCheckable"
        :editable="can('editable', item)"
        :busy="actions?.busy(item) ?? false"
        :campaign-mark="facts.mark"
        :measure="actions?.measure(item) ?? null"
        :menu="actions?.menu(item) ?? []"
        wrap-meta
        @toggle="actions?.complete(item)"
        @edit="actions?.edit(item)"
      >
        <template v-if="facts.line.length" #meta>
          <CardMeta :line="facts.line" />
        </template>
        <template v-if="facts.why" #below>
          <p class="card-why">{{ facts.why }}</p>
        </template>
      </ItemRow>
    </li>
  </ul>
</template>

<style scoped>
.planned-items {
  display: grid;
  gap: var(--space-2);
  margin: 0;
  padding: 0;
  list-style: none;
}

.planned-item {
  min-width: 0;
}
</style>
