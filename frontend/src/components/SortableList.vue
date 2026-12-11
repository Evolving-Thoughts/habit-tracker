<script setup lang="ts">
import { ref, type Ref } from "vue";

/**
 * A list element that hands itself to a sorting composable (`useSortable`,
 * `useBoardList`), for a view with as many lists as it has groups (the
 * Questlog's campaigns): each list sorts on its own, and a list that goes
 * away takes its sorting with it. Without `sorts` it is a plain list.
 */
const props = defineProps<{
  tag: "ul" | "ol";
  sorts?: (list: Ref<HTMLElement | null>) => void;
}>();

const list = ref<HTMLElement | null>(null);
props.sorts?.(list);
</script>

<template>
  <component :is="tag" ref="list"><slot /></component>
</template>
