<script setup lang="ts">
import { computed, onBeforeUnmount, ref, watch } from "vue";
import { decideHeldSeries, getHabits } from "../api/day-planner.api";
import { notifyDataChanged } from "../composables/data-sync";
import { getCurrentDateInTimeZone } from "../utils/date";
import {
  heldQuestion,
  heldQueue,
  heldResult,
  type HeldHabit,
} from "../utils/held-series";
import ModalDialog from "./ModalDialog.vue";
import NoticeToast from "./NoticeToast.vue";

/**
 * When a series would end (docs/dranbleiben.md › When a series would end),
 * once for the whole app (`App.vue`): each time Heute opens (`active`), the
 * Dailies whose series is held are asked about, one dialog per Daily, the
 * oldest break first. Closing the dialog leaves the rest for the next time
 * Heute opens. The answer's outcome stands in a toast.
 */
const props = defineProps<{ active: boolean }>();

const queue = ref<HeldHabit[]>([]);
const busy = ref(false);
const error = ref("");
const notice = ref<string | null>(null);
let noticeTimer: ReturnType<typeof setTimeout> | undefined;
/** Each opening of Heute reads anew; an older read that lands late is dropped. */
let reading = 0;

const current = computed(() => queue.value[0] ?? null);
const question = computed(() =>
  current.value
    ? heldQuestion(current.value, getCurrentDateInTimeZone())
    : null,
);

async function read(): Promise<void> {
  const token = ++reading;
  try {
    const habits = await getHabits();
    if (token === reading && props.active) queue.value = heldQueue(habits);
  } catch {
    // Heute works without the question; it comes again next time.
  }
}
watch(
  () => props.active,
  (active) => {
    error.value = "";
    if (active) void read();
    else {
      reading += 1;
      if (!busy.value) queue.value = [];
    }
  },
  { immediate: true },
);

function say(message: string): void {
  notice.value = message;
  clearTimeout(noticeTimer);
  noticeTimer = setTimeout(() => (notice.value = null), 10_000);
}
onBeforeUnmount(() => clearTimeout(noticeTimer));

async function answer(decision: "keep" | "end" | "strength"): Promise<void> {
  const habit = current.value;
  if (!habit || busy.value) return;
  busy.value = true;
  error.value = "";
  try {
    const answered = await decideHeldSeries(habit.id, decision);
    queue.value = queue.value.slice(1);
    say(heldResult(decision, answered));
    notifyDataChanged();
  } catch (cause) {
    error.value =
      cause instanceof Error
        ? cause.message
        : "Die Antwort konnte nicht gespeichert werden.";
  } finally {
    busy.value = false;
  }
}

function close(): void {
  if (busy.value) return;
  queue.value = [];
}
</script>

<template>
  <ModalDialog
    v-if="current && question"
    :key="current.id"
    :title="question.title"
    :busy="busy"
    focus-selector="[data-primary]"
    @close="close"
  >
    <div class="held-question" :data-habit-id="current.id">
      <p class="held-question__lead">{{ question.lead }}</p>
      <p v-if="question.note" class="held-question__note">
        {{ question.note }}
      </p>
      <div class="held-question__answers">
        <button
          v-if="question.keep"
          class="btn btn--primary"
          type="button"
          data-primary
          data-decision="keep"
          :disabled="busy"
          @click="answer('keep')"
        >
          {{ question.keep.label }}
        </button>
        <button
          v-else
          class="btn btn--primary"
          type="button"
          data-primary
          data-decision="strength"
          :disabled="busy"
          @click="answer('strength')"
        >
          Zu Stärke wechseln
        </button>
        <button
          class="btn"
          type="button"
          data-decision="end"
          :disabled="busy"
          @click="answer('end')"
        >
          Serie enden lassen, neu anfangen
        </button>
      </div>
      <p v-if="error" class="form-error" role="alert">{{ error }}</p>
    </div>
  </ModalDialog>
  <NoticeToast :message="notice" @close="notice = null" />
</template>

<style scoped>
.held-question {
  display: grid;
  gap: var(--space-4);
}

.held-question p {
  margin: 0;
}

.held-question__lead {
  text-wrap: pretty;
}

.held-question__note {
  color: var(--color-ink-muted);
  font-size: 0.9375rem;
  text-wrap: pretty;
}

.held-question__answers {
  display: grid;
  gap: var(--space-2);
}
</style>
