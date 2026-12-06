<script setup lang="ts">
import { computed, nextTick, ref, useId } from "vue";
import { useCampaignDateAnswer } from "../composables/useCampaignDateAnswer";
import type { CampaignQuestion } from "../types/day-planner";
import { addDays } from "../utils/date";
import { dayAndMonth } from "../utils/field-format";
import DateField from "./DateField.vue";

/**
 * "„Triathlon“ hatte den 3. Juli als Zieldatum. Wie geht es weiter?"
 * (docs/campaign-target-date.md › Datum vorbei): a calm card on Heute
 * while an open campaign's date went by, like the adoption question. Its
 * one state lives in `useCampaignDateAnswer`; the view reloads after the
 * answer and the card goes once the server no longer asks.
 */
const props = defineProps<{
  question: CampaignQuestion;
  /** Today in Berlin, from the server's day. */
  today: string;
  disabled?: boolean;
}>();
const emit = defineEmits<{
  answered: [message: string];
}>();

const titleId = useId();
const dateId = useId();
const errorId = useId();
const hintId = useId();
const dateField = ref<HTMLElement | null>(null);
const { state, locked, startMoving, stopMoving, setDate, answer } =
  useCampaignDateAnswer();

const shut = computed(() => locked.value || props.disabled);
/** The date field shows while moving, saving a move, or a move failed. */
const moving = computed(
  () =>
    state.value.step === "moving" ||
    ((state.value.step === "saving" || state.value.step === "failed") &&
      state.value.action === "move"),
);
const date = computed({
  get: () =>
    state.value.step === "moving" ||
    state.value.step === "saving" ||
    state.value.step === "failed"
      ? state.value.date
      : "",
  set: setDate,
});
const tomorrow = computed(() => addDays(props.today, 1));
const error = computed(() =>
  state.value.step === "failed" ? state.value.message : null,
);
const savingAs = (action: "move" | "complete") =>
  state.value.step === "saving" && state.value.action === action;

async function openDate(): Promise<void> {
  if (shut.value) return;
  startMoving();
  await nextTick();
  dateField.value?.querySelector("input")?.focus();
}

function submit(action: "move" | "complete"): void {
  if (shut.value) return;
  if (action === "move" && (!date.value || date.value < tomorrow.value))
    return;
  void answer(props.question, action, (message) => emit("answered", message));
}
</script>

<template>
  <section
    class="card target-question"
    :aria-labelledby="titleId"
    :data-campaign-question="question.id"
  >
    <h2 :id="titleId" class="target-question__title">
      „{{ question.title }}“ hatte den {{ dayAndMonth(question.targetDate) }}
      als Zieldatum. Wie geht es weiter?
    </h2>
    <form
      v-if="moving"
      class="target-question__move"
      @submit.prevent="submit('move')"
    >
      <div ref="dateField" class="field target-question__field">
        <label :for="dateId">Neues Zieldatum</label>
        <DateField
          :id="dateId"
          v-model="date"
          name="targetDate"
          :today="today"
          :min="tomorrow"
          :disabled="shut"
          :aria-describedby="error ? `${hintId} ${errorId}` : hintId"
        />
        <small :id="hintId" class="target-question__hint"
          >Frühestens morgen.</small
        >
      </div>
      <div class="target-question__answers">
        <button
          class="btn btn--primary"
          type="submit"
          :disabled="shut || !date || date < tomorrow"
          :aria-busy="savingAs('move') || undefined"
        >
          Speichern
        </button>
        <button class="btn" type="button" :disabled="shut" @click="stopMoving">
          Abbrechen
        </button>
      </div>
    </form>
    <div v-else class="target-question__answers">
      <button
        class="btn btn--primary"
        type="button"
        data-target-answer="move"
        :disabled="shut"
        @click="openDate"
      >
        Zieldatum verschieben
      </button>
      <button
        class="btn"
        type="button"
        data-target-answer="complete"
        :disabled="shut"
        :aria-busy="savingAs('complete') || undefined"
        @click="submit('complete')"
      >
        So abschließen
      </button>
    </div>
    <p v-if="error" :id="errorId" class="form-error" role="alert">
      {{ error }}
    </p>
  </section>
</template>

<style scoped>
.target-question {
  display: grid;
  gap: var(--space-2);
  margin-bottom: var(--space-4);
}

.target-question p {
  margin: 0;
}

.target-question__title {
  margin: 0;
  color: var(--color-ink);
  font-size: 1.125rem;
  font-weight: 800;
  line-height: 1.3;
  text-wrap: balance;
  overflow-wrap: break-word;
}

.target-question__move {
  display: grid;
  gap: var(--space-2);
}

.target-question__field {
  max-width: 16rem;
}

.target-question__hint {
  color: var(--color-ink-muted);
  font-size: 0.875rem;
}

.target-question__answers {
  display: flex;
  flex-wrap: wrap;
  gap: var(--space-2) var(--space-3);
  margin-top: var(--space-2);
}
</style>
