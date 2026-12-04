<script setup lang="ts">
import { watch } from "vue";
import { useHintScreen } from "../composables/useHints";
import type { HintId } from "../types/hints";
import HintNote from "./HintNote.vue";

/**
 * Where a hint may stand: once `when` holds, its moment came on this screen
 * (it stays so while the screen is open); the note shows if the screen
 * picks this hint (docs/hints.md).
 */
const props = withDefaults(
  defineProps<{ id: HintId; when: boolean; surface?: "card" | "page" }>(),
  { surface: "card" },
);
const screen = useHintScreen();
watch(
  () => props.when,
  (now) => {
    if (now) screen.trigger(props.id);
  },
  { immediate: true },
);
</script>

<template>
  <HintNote v-if="screen.shown.value === id" :id="id" :surface="surface" />
</template>
