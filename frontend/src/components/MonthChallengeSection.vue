<script setup lang="ts">
import { computed, nextTick, onMounted, ref } from "vue";
import { useRoute } from "vue-router";
import {
  deleteMonthChallenge,
  endMonthChallenge,
  updateMonthChallenge,
} from "../api/month-challenges.api";
import ActionMenu from "./ActionMenu.vue";
import AdoptionQuestion from "./AdoptionQuestion.vue";
import KeepAsDailyButton from "./KeepAsDailyButton.vue";
import AppIcon from "./AppIcon.vue";
import { useParentSession } from "../composables/useViewSession";
import ModalDialog from "./ModalDialog.vue";
import MonthChallengeDialog from "./MonthChallengeDialog.vue";
import TimeField from "./TimeField.vue";
import { SECTION_QUERY, sectionId } from "../routes";
import type { HabitResponse } from "../types/habit";
import type { MonthChallenge, MonthChallenges } from "../types/month-challenge";
import { onCardClick } from "../utils/card-click";
import { isTimeValue } from "../utils/field-format";
import { latestOnly } from "../utils/latest-only";
import type { MenuEntry } from "../utils/row-actions";
import {
  barShare,
  barText,
  canPrepareNext,
  emptyLine,
  canKeepAgain,
  monthKeyOf,
  offerNextFirst,
  monthName,
  monthTitle,
  nextMonthKey,
  progressLine,
  questionOf,
  statusLine,
} from "../utils/month-challenge";

/**
 * Dailies › Monats-Challenge: one card per challenge, holding its Daily
 * (the Daily is not listed again below): a closed one still asking "in den
 * Alltag übernehmen?", this month's with its progress and reminder, and
 * next month's once set (from the 16th "Challenge für Dezember
 * festlegen"). A tap on a card opens its Daily's editor (`edit`). The
 * earlier ones are at the bottom of the Dailies (`PastChallenges`). Every
 * change goes to the server and the view reloads.
 */
const props = defineProps<{
  overview: MonthChallenges;
  /** All Dailies; the active ones can carry a challenge. */
  habits: HabitResponse[];
  busy: boolean;
}>();
const emit = defineEmits<{
  /** A challenge changed; the view reloaded and says `message` (if any). */
  changed: [message: string];
  /** The card was tapped: its Daily's editor. */
  edit: [habit: HabitResponse];
}>();

const section = ref<HTMLElement | null>(null);
const today = computed(() => props.overview.today);
const currentKey = computed(() => monthKeyOf(today.value));
const nextKey = computed(() => nextMonthKey(currentKey.value));
const current = computed(() => props.overview.current);
const next = computed(() => props.overview.next);
/* From the 16th, with no challenge this month, the next month comes first. */
const nextFirst = computed(() => offerNextFirst(today.value, !!next.value));
const activeHabits = computed(() =>
  props.habits.filter((habit) => habit.isActive),
);

/* The months a new challenge can take: this one and the next, if free. */
const freeMonths = computed(() => [
  ...(current.value ? [] : [currentKey.value]),
  ...(next.value ? [] : [nextKey.value]),
]);
/* Closed ones waiting for the answer first (oldest first), then this month's and the next. */
const cards = computed(() => [
  ...props.overview.past.filter((challenge) => challenge.needsAnswer).reverse(),
  ...[current.value, next.value].filter(
    (challenge): challenge is MonthChallenge => challenge !== null,
  ),
]);
const habitOf = (challenge: MonthChallenge) =>
  props.habits.find((habit) => habit.id === challenge.habitId) ?? null;
/* The card contract: a tap anywhere but its controls opens the Daily's editor. */
function openFromCard(event: MouseEvent, challenge: MonthChallenge): void {
  const habit = habitOf(challenge);
  if (habit && !props.busy) onCardClick(event, () => emit("edit", habit));
}

const creating = ref<string | null>(null);
const ending = ref<MonthChallenge | null>(null);
const deleting = ref<MonthChallenge | null>(null);
const errorMessage = ref<string | null>(null);
const savedId = ref<number | null>(null);
/* Its changes write for the view, which holds while they or a dialog run. */
const session = useParentSession();
const writes = session.childWrites(errorMessage);
const writing = writes.busy;
session.holdWhile(() => !!creating.value || !!ending.value || !!deleting.value);

let lastTrigger: HTMLElement | null = null;
function remember(): void {
  lastTrigger =
    document.activeElement instanceof HTMLElement
      ? document.activeElement
      : null;
}
const returnFocus = () =>
  lastTrigger?.isConnected
    ? lastTrigger
    : (section.value?.querySelector<HTMLElement>("h2") ?? null);

function openCreate(month: string): void {
  if (props.busy) return;
  errorMessage.value = null;
  remember();
  creating.value = month;
}
/* The dialog wrote on its own; the view reloads now. */
async function onCreated(title: string): Promise<void> {
  creating.value = null;
  emit("changed", `Monats-Challenge mit „${title}“ gestartet.`);
  await session.applied();
}

/** Changes still go where the challenge runs or is to come. */
const editable = (challenge: MonthChallenge) =>
  challenge.status === "running" || challenge.status === "upcoming";

function menu(challenge: MonthChallenge): MenuEntry[] {
  const entries: MenuEntry[] = [];
  if (challenge.status === "running")
    entries.push({
      id: "end",
      label: "Challenge beenden",
      icon: "stop",
      run: () => {
        remember();
        ending.value = challenge;
      },
    });
  entries.push({
    id: "delete",
    label: "Löschen",
    ariaLabel: `Challenge ${challenge.title} löschen`,
    icon: "trash",
    last: entries.length > 0,
    run: () => {
      remember();
      deleting.value = challenge;
    },
  });
  return entries;
}

/* A change says what it did before the view reloads. */
function write(step: () => Promise<unknown>, message: string): Promise<boolean> {
  if (writing.value) return Promise.resolve(false);
  return writes.write(
    async () => {
      await step();
      emit("changed", message);
    },
    { fallbackError: "Die Monats-Challenge konnte nicht geändert werden." },
  );
}

async function confirmEnd(): Promise<void> {
  const challenge = ending.value;
  if (!challenge) return;
  if (
    await write(
      () => endMonthChallenge(challenge.id),
      `Monats-Challenge „${challenge.title}“ beendet.`,
    )
  )
    ending.value = null;
}
async function confirmDelete(): Promise<void> {
  const challenge = deleting.value;
  if (!challenge) return;
  if (
    await write(
      () => deleteMonthChallenge(challenge.id),
      `Monats-Challenge „${challenge.title}“ gelöscht.`,
    )
  )
    deleting.value = null;
}

/* A reminder time as typed, shown until its save has been read back. */
const reminderDrafts = ref<Record<number, string>>({});
const shownReminder = (challenge: MonthChallenge): string =>
  reminderDrafts.value[challenge.id] ?? challenge.reminderTime ?? "";

/*
 * One reminder save per challenge at a time, the field open meanwhile: a
 * time settled while one saves waits, and only the latest goes out.
 */
const sendReminder = latestOnly(
  async ({ challenge, time }: { challenge: MonthChallenge; time: string | null }) => {
    savedId.value = null;
    const saved = await writes.write(
      async () => {
        await updateMonthChallenge(challenge.id, time);
        // Said beside the switch ("Gespeichert."), not again at the top.
        emit("changed", "");
      },
      {
        key: `reminder-${challenge.id}`,
        fallbackError: "Die Monats-Challenge konnte nicht geändert werden.",
      },
    );
    if (reminderDrafts.value[challenge.id] === time) {
      const { [challenge.id]: _done, ...rest } = reminderDrafts.value;
      reminderDrafts.value = rest;
    }
    if (saved) savedId.value = challenge.id;
  },
);
/* What was sent last per challenge: the shown one may not be read back yet. */
const lastSent = new Map<number, string | null>();
function saveReminder(challenge: MonthChallenge, time: string | null): void {
  lastSent.set(challenge.id, time);
  void sendReminder({ challenge, time }, String(challenge.id));
}
function onTime(challenge: MonthChallenge, value: string): void {
  const current = lastSent.has(challenge.id)
    ? lastSent.get(challenge.id)
    : challenge.reminderTime;
  // Only a settled whole time is saved; an emptied field waits.
  if (isTimeValue(value) && value !== current)
    void saveReminder(challenge, value);
}

/* Opened from Heute's card (?abschnitt=challenge): start at the title. */
const route = useRoute();
onMounted(async () => {
  if (route.query[SECTION_QUERY] !== "challenge") return;
  await nextTick();
  const title = section.value?.querySelector<HTMLElement>("h2");
  if (!title) return;
  title.tabIndex = -1;
  title.focus({ preventScroll: true });
});
</script>

<template>
  <section
    :id="sectionId('challenge')"
    ref="section"
    class="challenge-section"
    aria-labelledby="challenge-section-title"
  >
    <h2
      id="challenge-section-title"
      class="section-title challenge-section__title"
    >
      <AppIcon name="challenge" />Monats-Challenge
    </h2>

    <p
      v-if="errorMessage"
      class="form-error challenge-section__error"
      role="alert"
    >
      {{ errorMessage }}
    </p>

    <template v-for="challenge in cards" :key="challenge.id">
      <article
        class="challenge-item card"
        :class="{ 'card-target': habitOf(challenge) }"
        :data-challenge-month="challenge.month"
        :aria-labelledby="`challenge-${challenge.id}`"
        @click="openFromCard($event, challenge)"
      >
        <div class="challenge-item__head">
          <div class="challenge-item__names">
            <p class="challenge-item__month">
              {{ monthTitle(challenge.month) }}
            </p>
            <!-- The heading keeps the plain title; the button says "bearbeiten". -->
            <h3
              :id="`challenge-${challenge.id}`"
              class="challenge-item__title"
              :aria-label="challenge.title"
            >
              <button
                v-if="habitOf(challenge)"
                class="challenge-item__edit"
                type="button"
                data-edit-button
                :aria-label="`${challenge.title} bearbeiten`"
                :disabled="busy"
                @click="emit('edit', habitOf(challenge)!)"
              >
                {{ challenge.title }}
              </button>
              <template v-else>{{ challenge.title }}</template>
            </h3>
          </div>
          <ActionMenu
            :title="challenge.title"
            :entries="menu(challenge)"
            :disabled="busy"
          />
        </div>
        <p class="challenge-item__status">
          <AppIcon
            v-if="challenge.status === 'succeeded'"
            name="check"
            class="challenge-item__check"
          />{{ statusLine(challenge) }}
        </p>
        <span
          v-if="challenge.status !== 'upcoming' && challenge.total > 0"
          class="challenge-item__bar"
          role="progressbar"
          :aria-label="`Monats-Challenge ${challenge.title}`"
          :aria-valuenow="challenge.done"
          aria-valuemin="0"
          :aria-valuemax="challenge.total"
          :aria-valuetext="barText(challenge)"
        >
          <span :style="{ width: `${barShare(challenge)}%` }" />
        </span>
        <p v-if="challenge.habitId === null" class="challenge-item__hint">
          Das Daily wurde gelöscht; das Ergebnis bleibt, wie es war.
        </p>
        <!-- The reminder: a switch and the time, each saved at once. -->
        <div v-if="editable(challenge)" class="challenge-item__reminder">
          <span
            :id="`challenge-${challenge.id}-reminder`"
            class="challenge-item__label"
            >Täglich erinnern</span
          >
          <TimeField
            v-if="challenge.reminderTime"
            class="challenge-item__time"
            :name="`challengeReminder-${challenge.id}`"
            :aria-label="`Erinnerung an ${challenge.title} um`"
            :model-value="shownReminder(challenge)"
            :disabled="busy"
            @update:model-value="reminderDrafts[challenge.id] = $event"
            @commit="onTime(challenge, $event)"
          />
          <button
            class="switch"
            type="button"
            role="switch"
            :aria-labelledby="`challenge-${challenge.id}-reminder`"
            :aria-checked="challenge.reminderTime !== null"
            :disabled="busy || writing"
            @click="
              saveReminder(challenge, challenge.reminderTime ? null : '19:00')
            "
          >
            <span class="switch__track" aria-hidden="true">
              <span class="switch__thumb" />
            </span>
          </button>
        </div>
        <p
          v-if="editable(challenge)"
          class="challenge-item__saved"
          role="status"
        >
          {{ savedId === challenge.id ? "Gespeichert." : "" }}
        </p>
        <AdoptionQuestion
          v-if="challenge.needsAnswer"
          class="challenge-item__question"
          :question="questionOf(challenge)"
          :disabled="busy || writing"
          @answered="emit('changed', $event)"
        />
        <KeepAsDailyButton
          v-else-if="canKeepAgain(challenge)"
          class="challenge-item__question"
          :challenge="challenge"
          :disabled="busy || writing"
          @changed="emit('changed', $event)"
        />
      </article>
    </template>

    <div v-if="!current" class="challenge-section__empty">
      <p>{{ emptyLine(today, nextFirst) }}</p>
      <template v-if="nextFirst">
        <button
          class="btn btn--primary"
          type="button"
          :disabled="busy"
          @click="openCreate(nextKey)"
        >
          <AppIcon name="challenge" />Challenge für {{ monthName(nextKey) }}
          festlegen
        </button>
        <button
          class="btn"
          type="button"
          data-this-month
          :disabled="busy"
          @click="openCreate(currentKey)"
        >
          Doch noch für {{ monthName(currentKey) }}
        </button>
      </template>
      <button
        v-else
        class="btn btn--primary"
        type="button"
        :disabled="busy"
        @click="openCreate(currentKey)"
      >
        <AppIcon name="challenge" />Challenge starten
      </button>
    </div>
    <button
      v-if="current && !next && canPrepareNext(today)"
      class="btn challenge-section__prepare"
      type="button"
      :disabled="busy"
      @click="openCreate(nextKey)"
    >
      <AppIcon name="plus" />Challenge für {{ monthName(nextKey) }} festlegen
    </button>

    <MonthChallengeDialog
      v-if="creating"
      :habits="activeHabits"
      :months="freeMonths"
      :initial-month="creating"
      :today="today"
      :return-focus="returnFocus"
      @close="creating = null"
      @created="onCreated"
    />

    <ModalDialog
      v-if="ending"
      title="Challenge beenden"
      :busy="writing"
      :return-focus="returnFocus"
      focus-selector="[data-keep-challenge]"
      @close="ending = null"
    >
      <div class="challenge-confirm">
        <p>
          „{{ ending.title }}“ endet heute und bleibt mit dem Stand bis heute
          bei den Challenges<template v-if="progressLine(ending)">
            ({{ progressLine(ending) }})</template
          >. Ein heute noch offener Lauf zählt dann nicht mehr.
        </p>
        <p v-if="errorMessage" class="form-error" role="alert">
          {{ errorMessage }}
        </p>
        <div class="challenge-confirm__actions">
          <button
            class="btn btn--primary"
            type="button"
            data-primary
            :disabled="writing"
            @click="confirmEnd"
          >
            Ja, beenden
          </button>
          <button
            class="btn"
            type="button"
            data-keep-challenge
            :disabled="writing"
            @click="ending = null"
          >
            Weiterlaufen lassen
          </button>
        </div>
      </div>
    </ModalDialog>

    <ModalDialog
      v-if="deleting"
      title="Challenge löschen"
      :busy="writing"
      :return-focus="returnFocus"
      focus-selector="[data-cancel-delete]"
      @close="deleting = null"
    >
      <div class="challenge-confirm">
        <p>
          „{{ deleting.title }}“ ({{ monthTitle(deleting.month) }}) wirklich
          löschen? Die Challenge verschwindet; das Daily und seine Läufe
          bleiben.
        </p>
        <p v-if="errorMessage" class="form-error" role="alert">
          {{ errorMessage }}
        </p>
        <div class="challenge-confirm__actions">
          <button
            class="btn btn--danger"
            type="button"
            data-test="confirm-delete"
            :disabled="writing"
            @click="confirmDelete"
          >
            Ja, löschen
          </button>
          <button
            class="btn"
            type="button"
            data-cancel-delete
            :disabled="writing"
            @click="deleting = null"
          >
            Nicht löschen
          </button>
        </div>
      </div>
    </ModalDialog>
  </section>
</template>

<style scoped>
.challenge-section {
  display: grid;
  gap: var(--space-3);
  margin-bottom: var(--space-5);
  scroll-margin-top: var(--space-5);
}

.challenge-section p {
  margin: 0;
}

.challenge-section__title {
  display: flex;
  gap: var(--space-2);
  align-items: center;
  margin: 0;
}

.challenge-section__title :deep(svg) {
  color: var(--color-ink-muted);
}

.challenge-item {
  display: grid;
  gap: var(--space-1);
}

.challenge-item__head {
  display: flex;
  gap: var(--space-2);
  align-items: start;
  justify-content: space-between;
}

.challenge-item__names {
  min-width: 0;
}

.challenge-item__month {
  color: var(--color-ink-muted);
  font-size: 0.875rem;
  font-weight: 700;
}

.challenge-item__title {
  margin: 0;
  color: var(--color-ink);
  font-size: 1.0625rem;
  font-weight: 800;
  line-height: 1.3;
  overflow-wrap: anywhere;
}

.challenge-item__status {
  display: flex;
  gap: 0.375rem;
  align-items: center;
  color: var(--color-ink);
  font-size: 0.9375rem;
  font-weight: 700;
  font-variant-numeric: tabular-nums;
}

.challenge-item__check {
  width: 1.125rem;
  height: 1.125rem;
}

/* The title is the card's button for keys; the whole card opens it too. */
.challenge-item__edit {
  display: inline;
  padding: 0;
  border: 0;
  background: none;
  color: inherit;
  font: inherit;
  text-align: left;
  text-decoration: underline;
  text-decoration-color: transparent;
  text-underline-offset: 0.2em;
  cursor: pointer;
  transition: text-decoration-color 160ms var(--ease-out);
}

.challenge-item__edit:hover:not(:disabled) {
  text-decoration-color: var(--color-line);
}

.challenge-item__edit:disabled {
  cursor: progress;
}

.challenge-item__question {
  margin-top: var(--space-2);
  padding-top: var(--space-3);
  border-top: 1px solid var(--color-line);
}

/* A share in ink, the same thin bar as on Heute; never a warning colour. */
.challenge-item__bar {
  display: block;
  width: min(100%, 20rem);
  height: 0.375rem;
  margin-top: var(--space-1);
  overflow: hidden;
  border-radius: var(--radius-pill);
  background: var(--color-ground-deep);
}

.challenge-item__bar > span {
  display: block;
  height: 100%;
  border-radius: inherit;
  background: var(--color-ink);
}

.challenge-item__hint {
  color: var(--color-ink-muted);
  font-size: 0.875rem;
}

.challenge-item__reminder {
  display: flex;
  flex-wrap: wrap;
  gap: var(--space-2) var(--space-3);
  align-items: center;
  min-height: var(--tap);
  margin-top: var(--space-2);
}

.challenge-item__label {
  margin-right: auto;
  font-weight: 700;
}

.challenge-item__time {
  width: 8.5rem;
}

.challenge-item__saved {
  min-height: 1.25rem;
  color: var(--color-ink-muted);
  font-size: 0.875rem;
  font-weight: 700;
}

.challenge-section__empty {
  display: grid;
  gap: var(--space-3);
  justify-items: start;
  padding: var(--space-4);
  border-radius: var(--radius-card);
  background: var(--color-surface);
  color: var(--color-ink-muted);
}

.challenge-section__prepare {
  justify-self: start;
}

.challenge-confirm {
  display: grid;
  gap: var(--space-3);
}

.challenge-confirm p {
  margin: 0;
}

.challenge-confirm__actions {
  display: flex;
  flex-wrap: wrap;
  gap: var(--space-3);
}

/* ModalDialog tints every button; the last step keeps the danger tint. */
.challenge-confirm button.btn--danger:not(:disabled) {
  background: var(--color-danger-tint);
  color: var(--color-danger);
}
</style>
