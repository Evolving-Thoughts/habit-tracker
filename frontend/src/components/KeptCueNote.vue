<script setup lang="ts">
import { computed } from "vue";
import type { HabitLink } from "../types/cue";
import { keptCueLines } from "../utils/routine-cue";

/**
 * In a Daily's delete confirmation: the Dailies that follow it keep
 * "nach <title>" as their own words (docs/routine-cues.md).
 */
const props = defineProps<{ title: string; followers?: HabitLink[] }>();
const lines = computed(() => keptCueLines(props.title, props.followers ?? []));
</script>

<template>
  <ul v-if="lines.length" class="kept-cue" data-test="kept-cue">
    <li v-for="line in lines" :key="line">{{ line }}</li>
  </ul>
</template>

<style scoped>
.kept-cue {
  display: grid;
  gap: var(--space-1);
  margin: 0;
  padding: 0;
  color: var(--color-ink-muted);
  font-size: 0.875rem;
  list-style: none;
}
</style>
