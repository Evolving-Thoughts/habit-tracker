<script setup lang="ts">
import { useId } from "vue";
import { useAdoptionAnswer } from "../composables/useAdoptionAnswer";
import type {
  ChallengeAdoption,
  ChallengeQuestion,
} from "../types/month-challenge";
import {
  ADOPTION_NOTE,
  adoptionResult,
  adoptionTitle,
} from "../utils/month-challenge";

/**
 * "„Sport“ in den Alltag übernehmen?" (docs/challenges.md › In den Alltag
 * übernehmen): asked once a challenge on a Daily made for it is closed. A
 * calm card on Heute (`card`, with the honest result) and the same question
 * on the challenge's card in the Dailies, whose card says the result
 * already. The answer is written for the view (`useAdoptionAnswer`), which
 * holds meanwhile, reloads and says what it did (`answered`).
 */
const props = defineProps<{
  question: ChallengeQuestion;
  /** Heute's own card, its title a section heading. */
  card?: boolean;
  disabled?: boolean;
}>();
const emit = defineEmits<{
  answered: [message: string];
}>();

const titleId = useId();
const adoption = useAdoptionAnswer();
const { busy, locked, error } = adoption;

function answer(choice: ChallengeAdoption): void {
  if (locked.value || props.disabled) return;
  void adoption.answer(props.question, choice, (message) =>
    emit("answered", message),
  );
}
</script>

<template>
  <component
    :is="card ? 'section' : 'div'"
    class="adoption"
    :class="{ 'card adoption--card': card }"
    :aria-labelledby="card ? titleId : undefined"
    :data-adoption-question="question.id"
  >
    <component
      :is="card ? 'h2' : 'h4'"
      :id="titleId"
      class="adoption__title"
    >
      {{ adoptionTitle(question.title) }}
    </component>
    <p v-if="card" class="adoption__result">{{ adoptionResult(question) }}</p>
    <p class="adoption__note">{{ ADOPTION_NOTE }}</p>
    <div class="adoption__answers">
      <button
        class="btn btn--primary"
        type="button"
        data-adoption="kept"
        :disabled="locked || disabled"
        :aria-busy="busy || undefined"
        @click="answer('kept')"
      >
        Als Daily behalten
      </button>
      <button
        class="btn"
        type="button"
        data-adoption="retired"
        :disabled="locked || disabled"
        @click="answer('retired')"
      >
        Nicht übernehmen
      </button>
    </div>
    <p v-if="error" class="form-error" role="alert">{{ error }}</p>
  </component>
</template>

<style scoped>
.adoption {
  display: grid;
  gap: var(--space-2);
}

.adoption p {
  margin: 0;
}

.adoption__title {
  margin: 0;
  color: var(--color-ink);
  font-size: 1rem;
  font-weight: 800;
  line-height: 1.3;
  text-wrap: balance;
  overflow-wrap: anywhere;
}

.adoption--card {
  gap: var(--space-2);
  margin-bottom: var(--space-4);
}

.adoption--card .adoption__title {
  font-size: 1.125rem;
}

.adoption__result {
  color: var(--color-ink);
  font-weight: 700;
  font-variant-numeric: tabular-nums;
}

.adoption__note {
  max-width: 60ch;
  color: var(--color-ink-muted);
  font-size: 0.9375rem;
  text-wrap: pretty;
}

.adoption__answers {
  display: flex;
  flex-wrap: wrap;
  gap: var(--space-2) var(--space-3);
  margin-top: var(--space-2);
}
</style>
