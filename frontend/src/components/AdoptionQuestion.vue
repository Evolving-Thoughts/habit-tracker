<script setup lang="ts">
import { ref, useId } from "vue";
import { answerAdoption } from "../api/month-challenges.api";
import type {
  ChallengeAdoption,
  ChallengeQuestion,
} from "../types/month-challenge";
import {
  ADOPTION_NOTE,
  adoptionMessage,
  adoptionResult,
  adoptionTitle,
} from "../utils/month-challenge";

/**
 * "„Sport“ in den Alltag übernehmen?" (docs/challenges.md › In den Alltag
 * übernehmen): asked once a challenge on a Daily made for it is closed. A
 * calm card on Heute (`card`, with the honest result) and the same question
 * on the challenge's card in the Dailies, whose card says the result
 * already. The answer goes to the server; the view reloads and says what it
 * did (`answered`).
 */
const props = defineProps<{
  question: ChallengeQuestion;
  /** Heute's own card, its title a section heading. */
  card?: boolean;
  disabled?: boolean;
}>();
const emit = defineEmits<{
  answered: [message: string];
  busy: [value: boolean];
}>();

const titleId = useId();
const busy = ref(false);
const error = ref<string | null>(null);

async function answer(adoption: ChallengeAdoption): Promise<void> {
  if (busy.value || props.disabled) return;
  busy.value = true;
  emit("busy", true);
  error.value = null;
  let done = false;
  try {
    await answerAdoption(props.question.id, adoption);
    done = true;
  } catch (cause) {
    error.value =
      cause instanceof Error
        ? cause.message
        : "Die Antwort konnte nicht gespeichert werden.";
  } finally {
    busy.value = false;
    emit("busy", false);
  }
  // Only once it no longer holds the view, so the view's reload goes through.
  if (done) emit("answered", adoptionMessage(adoption, props.question.title));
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
        :disabled="busy || disabled"
        :aria-busy="busy || undefined"
        @click="answer('kept')"
      >
        Als Daily behalten
      </button>
      <button
        class="btn"
        type="button"
        data-adoption="retired"
        :disabled="busy || disabled"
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
