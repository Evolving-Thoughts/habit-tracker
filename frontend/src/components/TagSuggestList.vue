<script setup lang="ts">
import type { TagRow } from "../composables/useTagSuggest";
import AppIcon from "./AppIcon.vue";

type IconName = InstanceType<typeof AppIcon>["$props"]["name"];

/**
 * The list under a quest field while a "#" tag is typed (useTagSuggest):
 * a category with its square, a campaign with its round badge, the kind
 * in words beside each name, new ones last in deep orange with a plus.
 * It looks like ComboBox's list; the field keeps the focus.
 */
defineProps<{
  id: string;
  rows: TagRow[];
  active: number;
  optionId: (index: number) => string;
}>();
const emit = defineEmits<{ pick: [index: number]; hover: [index: number] }>();

const kindWord = (row: TagRow) =>
  row.kind === "category" ? "Kategorie" : "Kampagne";
</script>

<template>
  <ul
    :id="id"
    class="tag-list"
    role="listbox"
    aria-label="Kategorien und Kampagnen"
    @mousedown.prevent
  >
    <li
      v-for="(row, index) in rows"
      :id="optionId(index)"
      :key="row.key"
      class="tag-list__option"
      :class="{
        'tag-list__option--active': index === active,
        'tag-list__option--new': row.isNew,
      }"
      role="option"
      :aria-selected="index === active"
      @click="emit('pick', index)"
      @mousemove="emit('hover', index)"
    >
      <AppIcon v-if="row.isNew" name="plus" class="tag-list__plus" />
      <span
        v-else-if="row.mark || row.icon"
        class="tag-list__mark"
        :class="{ 'tag-list__mark--badge': row.kind === 'campaign' }"
        :style="row.mark ? { '--mark': row.mark } : undefined"
        aria-hidden="true"
      >
        <AppIcon v-if="row.icon" :name="row.icon as IconName" />
      </span>
      <span class="tag-list__text">
        <template v-if="row.isNew"
          >Neue {{ kindWord(row) }} „{{ row.label }}“</template
        >
        <template v-else>{{ row.label }}</template>
      </span>
      <span v-if="!row.isNew" class="tag-list__kind">{{ kindWord(row) }}</span>
    </li>
  </ul>
</template>

<style scoped>
.tag-list {
  position: absolute;
  top: calc(100% + var(--space-1));
  right: 0;
  left: 0;
  z-index: 3;
  max-height: 16rem;
  margin: 0;
  padding: var(--space-1);
  overflow-y: auto;
  border-radius: var(--radius-control);
  background: var(--color-surface);
  box-shadow: var(--shadow-popover);
  list-style: none;
}

.tag-list__option {
  display: flex;
  gap: var(--space-2);
  align-items: center;
  min-height: var(--tap);
  padding: 0 var(--space-3);
  border-radius: var(--radius-control);
  color: var(--color-ink);
  font-weight: 600;
  cursor: pointer;
}

/* The keyboard's row: tint plus an inner bar on the left, never colour alone. */
.tag-list__option--active {
  background: var(--color-action-tint);
  box-shadow: inset 3px 0 0 var(--color-action-strong);
  color: var(--color-action-strong);
}

.tag-list__option--new {
  color: var(--color-action-strong);
  font-weight: 700;
}

.tag-list__mark {
  display: inline-grid;
  flex: none;
  width: 0.625rem;
  height: 0.625rem;
  place-items: center;
  border-radius: 0.2rem;
  background: var(--mark, var(--color-ink-soft));
  color: var(--color-on-action);
}

.tag-list__mark--badge {
  width: 1.125rem;
  height: 1.125rem;
  border-radius: 50%;
}

.tag-list__mark--badge :deep(svg) {
  width: 0.75rem;
  height: 0.75rem;
  stroke-width: 2.6;
}

.tag-list__plus {
  flex: none;
  width: 1.125rem;
  height: 1.125rem;
}

.tag-list__text {
  flex: 1;
  min-width: 0;
  overflow-wrap: anywhere;
}

.tag-list__kind {
  flex: none;
  color: var(--color-ink-muted);
  font-size: 0.8125rem;
  font-weight: 400;
}
</style>
