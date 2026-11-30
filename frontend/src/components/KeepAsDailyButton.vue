<script setup lang="ts">
import { ref } from "vue";
import { answerAdoption } from "../api/month-challenges.api";
import type { MonthChallenge } from "../types/month-challenge";
import { adoptionMessage } from "../utils/month-challenge";

/**
 * "Doch als Daily behalten" for a closed challenge whose Daily was not taken
 * over: on the card of this month's ended challenge and in "Vergangene
 * Challenges".
 */
const props = defineProps<{
  challenge: MonthChallenge;
  disabled: boolean;
}>();
const emit = defineEmits<{
  busy: [value: boolean];
  /** Taken over; the view reloads and says `message`. */
  changed: [message: string];
}>();

const writing = ref(false);
const error = ref<string | null>(null);

async function keep(): Promise<void> {
  if (writing.value || props.disabled) return;
  writing.value = true;
  emit("busy", true);
  error.value = null;
  let done = false;
  try {
    await answerAdoption(props.challenge.id, "kept");
    done = true;
  } catch (cause) {
    error.value =
      cause instanceof Error
        ? cause.message
        : "Die Antwort konnte nicht gespeichert werden.";
  } finally {
    writing.value = false;
    emit("busy", false);
  }
  if (done) emit("changed", adoptionMessage("kept", props.challenge.title));
}
</script>

<template>
  <div class="keep-as-daily">
    <button
      class="btn"
      type="button"
      :disabled="disabled || writing"
      :aria-busy="writing || undefined"
      :aria-label="`Doch als Daily behalten: ${challenge.title}`"
      @click="keep"
    >
      Doch als Daily behalten
    </button>
    <span v-if="error" class="form-error" role="alert">{{ error }}</span>
  </div>
</template>

<style scoped>
.keep-as-daily {
  display: grid;
  gap: var(--space-1);
  justify-items: start;
}
</style>
