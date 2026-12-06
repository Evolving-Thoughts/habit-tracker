<script setup lang="ts">
import { inject, onMounted, onUnmounted, provide } from "vue";
import { CELEBRATIONS, createCelebrations } from "../composables/celebrations";
import { TICKS } from "../composables/useTicks";
import CelebrationMoment from "./CelebrationMoment.vue";

/**
 * The app's one place for moments (docs/celebrations.md), on every view:
 * a day done and the work goal reached come from the server's answer, a
 * campaign from its completion here (`useTicks`).
 */
const celebrations = createCelebrations();
provide(CELEBRATIONS, celebrations);
const ticks = inject(TICKS, null);

let stops: (() => void)[] = [];
onMounted(() => {
  stops = [celebrations.start()];
  if (ticks)
    stops.push(
      ticks.onCampaignCompleted(
        (todoId) => void celebrations.campaignCompleted(todoId),
      ),
    );
});
onUnmounted(() => {
  for (const stop of stops) stop();
});
</script>

<template>
  <slot />
  <CelebrationMoment
    v-if="celebrations.view.value"
    :key="JSON.stringify(celebrations.view.value.moment)"
    :moment="celebrations.view.value.moment"
    @close="celebrations.close"
  />
</template>
