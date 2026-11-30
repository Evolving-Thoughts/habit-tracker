<script setup lang="ts">
import { onMounted, onUnmounted, provide } from "vue";
import { createTicksController, TICKS } from "../composables/useTicks";
import CampaignCompletionDialog from "./CampaignCompletionDialog.vue";
import UndoToast from "./UndoToast.vue";

/**
 * Holds the app's one campaign question and one undo toast for every tick
 * below it (`useTicks`): the views, the stopwatch bar and the Fokus-Modus
 * all ask and offer the undo here. Closing or reloading the page sends a
 * held step (a Logbuch delete) on its way.
 */
defineProps<{
  /** The view stands alone (the Fokus-Modus): the toast sits at the bottom. */
  immersive?: boolean;
}>();

const ticks = createTicksController();
provide(TICKS, ticks);

const flush = (): void => ticks.flush();
onMounted(() => window.addEventListener("pagehide", flush));
onUnmounted(() => {
  window.removeEventListener("pagehide", flush);
  ticks.answerCampaign(false);
});
</script>

<template>
  <slot />
  <CampaignCompletionDialog
    v-if="ticks.question.value"
    :title="ticks.question.value.title"
    :open="ticks.question.value.open"
    @confirm="ticks.answerCampaign(true)"
    @cancel="ticks.answerCampaign(false)"
  />
  <UndoToast
    :label="ticks.undo.value?.label ?? null"
    :bare="immersive"
    @undo="ticks.undoLast"
  />
</template>
