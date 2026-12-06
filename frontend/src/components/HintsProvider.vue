<script setup lang="ts">
import { onMounted, onUnmounted, provide } from "vue";
import { createHintsStore, HINTS_STORE } from "../composables/useHints";

/**
 * The signed-in person's hints for everything below (docs/hints.md). It
 * lives inside the per-user part of App.vue, so another sign-in starts
 * with a store of its own.
 */
const store = createHintsStore();
provide(HINTS_STORE, store);

let stop: (() => void) | null = null;
onMounted(() => (stop = store.start()));
onUnmounted(() => stop?.());
</script>

<template>
  <slot />
</template>
