<script setup lang="ts">
import { computed, nextTick, ref, watch } from "vue";
import {
  createTodo,
  deleteTodo,
  rescheduleTodo,
  updateTodo,
} from "../api/day-planner.api";
import {
  answerPostpone,
  restoreTodo,
  savePostponeSettings,
} from "../api/postpone.api";
import { unplanQuest } from "../api/questlog.api";
import { getDeletionPreview } from "../api/todo-hierarchy.api";
import { notifyDataChanged } from "../composables/data-sync";
import {
  forgetPostponeSettings,
  rememberPostponeSettings,
  usePostponeQuestion,
} from "../composables/usePostponeQuestion";
import { useTimer } from "../composables/useTimer";
import { useTicks } from "../composables/useTicks";
import {
  goOnLabel,
  questionTitle,
  waitingSince,
} from "../utils/postpone-question";
import ModalDialog from "./ModalDialog.vue";
import QuestNotes from "./QuestNotes.vue";
import TimeField from "./TimeField.vue";

/**
 * The question before an often postponed quest moves to a later day
 * (docs/postponed-quests.md), once for the whole app (`App.vue`): every
 * move asks `askBeforePostpone` first, and this answers it. Step 1 asks
 * whether the quest still matters; only "Ja, heute machen" leads to
 * step 2, what held it up, each reason with one suggestion and one button.
 * Every answer but closing the dialog counts as answered, so the question
 * waits for three more postponements. A delete from here is undone with
 * the toast (`POST /todos/:id/restore`).
 */
const { asking, settle, close } = usePostponeQuestion();
const timer = useTimer();
// A new sign-in mounts this anew: its settings are read again.
forgetPostponeSettings();

type Reason = "big" | "unclear" | "drive" | "interrupted";
const step = ref<1 | 2>(1);
const reason = ref<Reason | null>(null);
const busy = ref(false);
const error = ref("");
const firstStep = ref("");
const time = ref("");
const notesOpen = ref(false);
const reasonList = ref<HTMLElement | null>(null);

watch(asking, (next, previous) => {
  if (next && next !== previous) {
    step.value = 1;
    reason.value = null;
    error.value = "";
    firstStep.value = "";
    time.value = "";
    notesOpen.value = false;
  }
});

const ask = computed(() => asking.value);
const title = computed(() =>
  !ask.value
    ? ""
    : step.value === 1
      ? questionTitle(ask.value.title, ask.value.count)
      : "Was hat dich bisher abgehalten?",
);

const REASONS: { key: Reason; label: string }[] = [
  { key: "big", label: "Zu groß" },
  { key: "unclear", label: "Unklar, was zu tun ist" },
  { key: "drive", label: "Keine Lust" },
  { key: "interrupted", label: "Kam immer etwas dazwischen" },
];
const reasons = computed(() =>
  timer ? REASONS : REASONS.filter((item) => item.key !== "drive"),
);

/*
 * A delete from here is undone with the app's one toast (`useTicks`); a
 * failed restore offers it again.
 */
const ticks = useTicks(
  (action, { fallbackError }) =>
    run(async () => {
      await action();
    }, fallbackError),
  {
    onOtherUndo: (held) => {
      if (held.kind === "todo") void undoDelete(held);
    },
  },
);

/** Runs a step; a failure stays in the dialog with its message. */
async function run(
  action: () => Promise<void>,
  fallback: string,
): Promise<boolean> {
  if (busy.value) return false;
  busy.value = true;
  error.value = "";
  try {
    await action();
    return true;
  } catch (cause) {
    error.value = cause instanceof Error ? cause.message : fallback;
    return false;
  } finally {
    busy.value = false;
  }
}

/** Stores the answer: three more postponements until the next question. */
async function answered(id: number): Promise<void> {
  await answerPostpone(id);
  rememberPostponeSettings({
    askOnPostpone: true,
    firstQuestionShown: true,
  });
}

function done(go: boolean): void {
  settle(go);
  close();
}

async function today(): Promise<void> {
  const current = ask.value;
  if (!current) return;
  const ok = await run(async () => {
    await answered(current.todoId);
    if (current.day !== current.today)
      await rescheduleTodo(current.todoId, current.today, true);
    notifyDataChanged();
  }, "Die Quest konnte nicht auf heute gelegt werden.");
  if (!ok) return;
  settle(false);
  step.value = 2;
  // The button pressed is gone: the focus starts at the first reason.
  await nextTick();
  reasonList.value?.querySelector<HTMLElement>("button")?.focus();
}

async function later(): Promise<void> {
  const current = ask.value;
  if (!current) return;
  const ok = await run(async () => {
    await answered(current.todoId);
    await unplanQuest(current.todoId);
    notifyDataChanged();
  }, "Die Quest konnte nicht in den Questlog gelegt werden.");
  if (ok) done(false);
}

async function remove(): Promise<void> {
  const current = ask.value;
  if (!current) return;
  const ok = await run(async () => {
    await answered(current.todoId);
    const preview = await getDeletionPreview(current.todoId);
    await deleteTodo(current.todoId, preview.confirmationToken);
    notifyDataChanged();
  }, "Die Quest konnte nicht gelöscht werden.");
  if (!ok) return;
  done(false);
  const label = `„${current.title}“ gelöscht`;
  ticks.offerUndo({ kind: "todo", id: current.todoId, label }, label);
}

async function undoDelete(held: { id: number; label: string }): Promise<void> {
  try {
    await restoreTodo(held.id);
    notifyDataChanged();
  } catch {
    ticks.offerUndo({ kind: "todo", ...held }, held.label);
  }
}

async function goOn(): Promise<void> {
  const current = ask.value;
  if (!current) return;
  const ok = await run(
    () => answered(current.todoId),
    "Die Antwort konnte nicht gespeichert werden.",
  );
  if (ok) done(true);
}

async function stopAsking(): Promise<void> {
  const current = ask.value;
  if (!current) return;
  const ok = await run(async () => {
    await answered(current.todoId);
    rememberPostponeSettings(await savePostponeSettings(false));
  }, "Die Einstellung konnte nicht gespeichert werden.");
  if (ok) done(true);
}

/* Step 2: one suggestion per reason. */

async function addFirstStep(): Promise<void> {
  const current = ask.value;
  const text = firstStep.value.trim();
  if (!current || !text) return;
  const ok = await run(async () => {
    await createTodo({
      title: text,
      parentId: current.todoId,
      scheduledDate: current.today,
      timeOfDay: null,
      plannedDurationMinutes: null,
    });
    notifyDataChanged();
  }, "Der erste Schritt konnte nicht angelegt werden.");
  if (ok) close();
}

async function fiveMinutes(): Promise<void> {
  const current = ask.value;
  if (!current || !timer) return;
  close();
  await timer.start({
    kind: "todo",
    targetId: current.todoId,
    title: current.title,
    targetMinutes: 5,
  });
}

async function setTime(): Promise<void> {
  const current = ask.value;
  if (!current || !/^\d{2}:\d{2}$/.test(time.value)) return;
  const ok = await run(async () => {
    await updateTodo(current.todoId, {
      scheduledDate: current.today,
      timeOfDay: time.value,
    });
    notifyDataChanged();
  }, "Die Uhrzeit konnte nicht gespeichert werden.");
  if (ok) close();
}
</script>

<template>
  <ModalDialog
    v-if="ask"
    :title="title"
    :busy="busy"
    focus-selector="[data-primary]"
    @close="close"
  >
    <div v-if="step === 1" class="postpone-question">
      <p class="postpone-question__lead">
        Sie wartet {{ waitingSince(ask.since, ask.today) }}. Ist sie dir noch
        wichtig?
      </p>
      <div class="postpone-question__answers">
        <button
          class="btn btn--primary"
          type="button"
          data-primary
          :disabled="busy"
          @click="today"
        >
          Ja, heute machen
        </button>
        <button class="btn" type="button" :disabled="busy" @click="later">
          Später, zurück in den Questlog
        </button>
        <button class="btn" type="button" :disabled="busy" @click="remove">
          Nicht mehr wichtig, löschen
        </button>
      </div>
      <div class="postpone-question__quiet">
        <button
          class="btn btn--quiet"
          type="button"
          :disabled="busy"
          @click="goOn"
        >
          {{ goOnLabel(ask.date, ask.today) }}
        </button>
        <button
          v-if="ask.first"
          class="btn btn--quiet"
          type="button"
          :disabled="busy"
          @click="stopAsking"
        >
          Nicht mehr nachfragen
        </button>
      </div>
    </div>

    <div v-else class="postpone-question">
      <p class="postpone-question__lead" role="status">
        „{{ ask.title }}“ steht jetzt auf heute.
      </p>
      <ul
        ref="reasonList"
        class="chips postpone-question__reasons"
        aria-label="Was dich abgehalten hat"
      >
        <li v-for="item in reasons" :key="item.key">
          <button
            class="chip"
            type="button"
            :aria-pressed="reason === item.key"
            @click="reason = item.key"
          >
            {{ item.label }}
          </button>
        </li>
      </ul>

      <form
        v-if="reason === 'big'"
        class="postpone-question__offer"
        @submit.prevent="addFirstStep"
      >
        <p>
          Fang mit dem ersten Schritt an. Er kommt als Unter-Quest auf heute.
        </p>
        <label class="field">
          Erster Schritt
          <input v-model="firstStep" name="firstStep" maxlength="200" />
        </label>
        <button
          class="btn btn--primary"
          type="submit"
          :disabled="busy || !firstStep.trim()"
        >
          Als Unter-Quest anlegen
        </button>
      </form>

      <div v-else-if="reason === 'unclear'" class="postpone-question__offer">
        <p>Schreib auf, was du schon weißt und was noch fehlt.</p>
        <QuestNotes
          v-if="notesOpen"
          :key="ask.todoId"
          :target="{ kind: 'todo', id: ask.todoId }"
        />
        <button
          v-else
          class="btn btn--primary"
          type="button"
          data-primary
          @click="notesOpen = true"
        >
          Notizen öffnen
        </button>
      </div>

      <div v-else-if="reason === 'drive'" class="postpone-question__offer">
        <p>
          Oft reichen 5 Minuten, um reinzukommen. Danach entscheidest du neu.
        </p>
        <button
          class="btn btn--primary"
          type="button"
          data-primary
          @click="fiveMinutes"
        >
          Nur 5 Minuten
        </button>
      </div>

      <form
        v-else-if="reason === 'interrupted'"
        class="postpone-question__offer"
        @submit.prevent="setTime"
      >
        <p>Gib ihr heute eine feste Uhrzeit, dann hat sie ihren Platz.</p>
        <div class="field postpone-question__time">
          <label for="postpone-time">Uhrzeit</label>
          <TimeField id="postpone-time" v-model="time" name="timeOfDay" />
        </div>
        <button
          class="btn btn--primary"
          type="submit"
          :disabled="busy || !time"
        >
          Uhrzeit festlegen
        </button>
      </form>

      <div class="postpone-question__quiet">
        <button class="btn btn--quiet" type="button" @click="close">
          Einfach auf heute legen
        </button>
      </div>
    </div>

    <p v-if="error" class="form-error" role="alert">{{ error }}</p>
  </ModalDialog>
</template>

<style scoped>
.postpone-question {
  display: grid;
  gap: var(--space-4);
}

.postpone-question p {
  margin: 0;
}

.postpone-question__lead {
  color: var(--color-ink-muted);
  text-wrap: pretty;
}

.postpone-question__answers {
  display: grid;
  gap: var(--space-2);
}

.postpone-question__quiet {
  display: flex;
  flex-wrap: wrap;
  gap: var(--space-2);
}

.postpone-question__reasons {
  margin: 0;
  padding: 0;
  list-style: none;
}

/* The dialog tints every button alike; the chosen reason stands out by its
   outline, the way chips do elsewhere. */
.postpone-question__reasons .chip[aria-pressed="true"] {
  box-shadow: inset 0 0 0 2px var(--color-ink);
  background: var(--color-surface);
  color: var(--color-ink);
}

.postpone-question__quiet .btn--quiet:not(:disabled) {
  background: transparent;
}

.postpone-question__offer {
  display: grid;
  gap: var(--space-3);
  justify-items: start;
}

.postpone-question__offer > p {
  max-width: 60ch;
}

.postpone-question__offer > .field {
  justify-self: stretch;
}

.postpone-question__offer > .postpone-question__time {
  justify-self: start;
  width: 9rem;
}
</style>
