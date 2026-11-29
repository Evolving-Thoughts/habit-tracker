<script setup lang="ts">
import { computed, onUnmounted, ref, watch } from "vue";
import { useRoute, useRouter } from "vue-router";
import { getNudgeState, takeDayOff } from "../api/nudges.api";
import { useTimer } from "../composables/useTimer";
import { nudgeNative } from "../native/nudge-plugin";
import { DAY_OFF_QUESTION, QUESTION_QUERY } from "../routes";
import type { NudgeFocus } from "../types/nudges";
import ModalDialog from "./ModalDialog.vue";

/**
 * „Heute frei“ on a nudge (docs/nudges.md) opens the app with this
 * question (`?frage=heute-frei`): a day off is fine, but if it is rather a
 * lack of drive, five minutes at the focus quest often get one going.
 */
const route = useRoute();
const router = useRouter();
const timer = useTimer();

const open = computed(() => route.query[QUESTION_QUERY] === DAY_OFF_QUESTION);
const focus = ref<NudgeFocus | null>(null);
const loading = ref(false);
const busy = ref(false);
const error = ref("");

watch(
  open,
  async (isOpen) => {
    if (!isOpen) return;
    error.value = "";
    focus.value = null;
    loading.value = true;
    try {
      focus.value = (await getNudgeState()).focus;
    } catch {
      // Without the quest the question still offers the day off.
    } finally {
      loading.value = false;
    }
  },
  { immediate: true },
);

function close(): void {
  const query = { ...route.query };
  delete query[QUESTION_QUERY];
  void router.replace({ query });
}

async function fiveMinutes(): Promise<void> {
  const quest = focus.value;
  if (!quest || !timer) return;
  close();
  await timer.start({
    kind: quest.kind,
    targetId: quest.id,
    title: quest.title,
    targetMinutes: 5,
  });
}

async function dayOff(): Promise<void> {
  busy.value = true;
  error.value = "";
  try {
    await takeDayOff();
    close();
  } catch (cause) {
    error.value =
      cause instanceof Error ? cause.message : "Das hat nicht geklappt.";
  } finally {
    busy.value = false;
  }
}

/* Tapped on the phone's nudge: the plugin tells the page. */
const stop = nudgeNative()?.onDayOff(() => {
  void router.replace({
    name: "today",
    query: { [QUESTION_QUERY]: DAY_OFF_QUESTION },
  });
});
onUnmounted(() => stop?.());
</script>

<template>
  <ModalDialog
    v-if="open"
    title="Heute frei nehmen?"
    :busy="busy"
    focus-selector="[data-primary]"
    @close="close"
  >
    <div class="day-off-question">
      <p>
        Wenn du krank bist oder dir den Tag freinimmst: Gönn ihn dir, bis morgen
        kommt keine Erinnerung mehr.
      </p>
      <p v-if="focus">
        Ist es eher, dass du gerade keine Lust hast? Dann reichen oft 5 Minuten
        an „{{ focus.title }}“, um reinzukommen. Danach entscheidest du neu.
      </p>
      <div class="day-off-question__answers">
        <button
          v-if="focus"
          class="btn btn--primary"
          type="button"
          data-primary
          :disabled="busy"
          @click="fiveMinutes"
        >
          Doch 5 Minuten
        </button>
        <button
          class="btn"
          :class="{ 'btn--primary': !focus && !loading }"
          type="button"
          :data-primary="focus ? undefined : ''"
          :disabled="busy || loading"
          @click="dayOff"
        >
          Ja, heute frei
        </button>
      </div>
      <p v-if="error" class="form-error" role="alert">{{ error }}</p>
    </div>
  </ModalDialog>
</template>

<style scoped>
.day-off-question {
  display: grid;
  gap: var(--space-3);
}

.day-off-question p {
  max-width: 60ch;
  margin: 0;
  text-wrap: pretty;
}

.day-off-question__answers {
  display: flex;
  flex-wrap: wrap;
  gap: var(--space-2);
  margin-top: var(--space-2);
}
</style>
