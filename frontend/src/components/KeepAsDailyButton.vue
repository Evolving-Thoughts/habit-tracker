<script setup lang="ts">
import { useAdoptionAnswer } from "../composables/useAdoptionAnswer";
import type { MonthChallenge } from "../types/month-challenge";

/**
 * "Doch als Daily behalten" for a closed challenge whose Daily was not taken
 * over: on the card of this month's ended challenge and in "Vergangene
 * Challenges". The answer is the question's own (`useAdoptionAnswer`).
 */
const props = defineProps<{
  challenge: MonthChallenge;
  disabled: boolean;
}>();
const emit = defineEmits<{
  /** Taken over; the view reloads and says `message`. */
  changed: [message: string];
}>();

const adoption = useAdoptionAnswer();
const { busy: writing, locked, error } = adoption;

function keep(): void {
  if (locked.value || props.disabled) return;
  void adoption.answer(props.challenge, "kept", (message) =>
    emit("changed", message),
  );
}
</script>

<template>
  <div class="keep-as-daily">
    <button
      class="btn"
      type="button"
      :disabled="disabled || locked"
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
