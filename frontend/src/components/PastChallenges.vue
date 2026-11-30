<script setup lang="ts">
import { ref } from "vue";
import { answerAdoption } from "../api/month-challenges.api";
import AppIcon from "./AppIcon.vue";
import type { MonthChallenge } from "../types/month-challenge";
import {
  adoptionMessage,
  monthTitle,
  resultLabel,
} from "../utils/month-challenge";

/**
 * Dailies › "Vergangene Challenges" at the bottom: every closed challenge,
 * newest first, with its honest result, folded away until opened. One whose
 * Daily was not taken over offers "Doch als Daily behalten".
 */
const props = defineProps<{
  /** Earlier months, newest first, as the server sends them. */
  past: MonthChallenge[];
  disabled: boolean;
}>();
const emit = defineEmits<{
  /** An answer changed; the view reloads and says `message`. */
  changed: [message: string];
  active: [value: boolean];
}>();

const open = ref(false);
const writingId = ref<number | null>(null);
const error = ref<string | null>(null);

async function keep(challenge: MonthChallenge): Promise<void> {
  if (writingId.value !== null || props.disabled) return;
  writingId.value = challenge.id;
  emit("active", true);
  error.value = null;
  let done = false;
  try {
    await answerAdoption(challenge.id, "kept");
    done = true;
  } catch (cause) {
    error.value =
      cause instanceof Error
        ? cause.message
        : "Die Antwort konnte nicht gespeichert werden.";
  } finally {
    writingId.value = null;
    emit("active", false);
  }
  if (done) emit("changed", adoptionMessage("kept", challenge.title));
}
</script>

<template>
  <section class="past-challenges" aria-labelledby="past-challenges-title">
    <h2 id="past-challenges-title" class="past-challenges__heading">
      <button
        class="fold-toggle"
        type="button"
        :aria-expanded="open"
        aria-controls="past-challenges-list"
        @click="open = !open"
      >
        Vergangene Challenges
        <span class="count">{{ past.length }}</span>
        <AppIcon name="chevron" />
      </button>
    </h2>
    <div v-if="open" id="past-challenges-list" class="past-challenges__body">
      <p v-if="error" class="form-error" role="alert">{{ error }}</p>
      <ul class="past-challenges__list card">
        <li
          v-for="challenge in past"
          :key="challenge.id"
          class="past-challenges__row"
          :data-challenge-id="challenge.id"
        >
          <span class="past-challenges__month">{{
            monthTitle(challenge.month)
          }}</span>
          <span class="past-challenges__title">{{ challenge.title }}</span>
          <span class="past-challenges__result">
            <AppIcon
              v-if="challenge.status === 'succeeded'"
              name="check"
              class="past-challenges__check"
            />{{ resultLabel(challenge) }}
            <span
              v-if="challenge.status !== 'succeeded' && challenge.total > 0"
              class="past-challenges__detail"
              >({{ challenge.done }} von {{ challenge.total }})</span
            >
          </span>
          <button
            v-if="challenge.adoption === 'retired' && challenge.habitId !== null"
            class="btn past-challenges__keep"
            type="button"
            :disabled="disabled || writingId !== null"
            :aria-busy="writingId === challenge.id || undefined"
            :aria-label="`${challenge.title} doch als Daily behalten`"
            @click="keep(challenge)"
          >
            Doch als Daily behalten
          </button>
        </li>
      </ul>
    </div>
  </section>
</template>

<style scoped>
.past-challenges {
  display: grid;
  gap: var(--space-2);
  margin-top: var(--space-5);
}

.past-challenges__heading {
  margin: 0;
  font-size: 1rem;
}

.past-challenges__heading .fold-toggle {
  margin-left: calc(var(--space-3) * -1);
  color: var(--color-ink);
  font-weight: 800;
}

.past-challenges__body {
  display: grid;
  gap: var(--space-2);
}

.past-challenges__list {
  margin: 0;
  padding-block: var(--space-1);
  list-style: none;
}

/* Month, Daily and result in a row; under each other only when narrow. */
.past-challenges__row {
  display: grid;
  grid-template-columns: minmax(7rem, 9rem) minmax(0, 1fr) auto;
  gap: var(--space-1) var(--space-3);
  align-items: baseline;
  padding: var(--space-2) 0;
  border-top: 1px solid var(--color-line);
}

.past-challenges__row:first-child {
  border-top: 0;
}

.past-challenges__month {
  color: var(--color-ink-muted);
  font-size: 0.875rem;
  font-weight: 700;
}

.past-challenges__title {
  min-width: 0;
  overflow-wrap: anywhere;
}

.past-challenges__result {
  display: inline-flex;
  gap: 0.25rem;
  align-items: center;
  color: var(--color-ink);
  font-weight: 700;
  font-variant-numeric: tabular-nums;
  white-space: nowrap;
}

.past-challenges__check {
  width: 1.125rem;
  height: 1.125rem;
}

.past-challenges__detail {
  color: var(--color-ink-muted);
  font-weight: 600;
}

.past-challenges__keep {
  grid-column: 2 / -1;
  justify-self: start;
}

@media (max-width: 30rem) {
  .past-challenges__row {
    grid-template-columns: minmax(0, 1fr) auto;
  }

  .past-challenges__month {
    grid-column: 1 / -1;
  }

  .past-challenges__keep {
    grid-column: 1 / -1;
  }
}
</style>
