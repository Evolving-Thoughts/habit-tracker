<script setup lang="ts">
import { computed, ref } from "vue";
import { useRoute, useRouter } from "vue-router";
import { getHabits } from "../api/day-planner.api";
import { getMonthChallenges } from "../api/month-challenges.api";
import { useCategoryLabels } from "../composables/useCategoryLabels";
import { useRowDialogs } from "../composables/useRowDialogs";
import HabitHistoryLegend from "../components/HabitHistoryLegend.vue";
import HabitHistoryStrip from "../components/HabitHistoryStrip.vue";
import ActionMenu from "../components/ActionMenu.vue";
import AppIcon from "../components/AppIcon.vue";
import CardMeta from "../components/CardMeta.vue";
import MonthChallengeSection from "../components/MonthChallengeSection.vue";
import PastChallenges from "../components/PastChallenges.vue";
import CheckRing from "../components/CheckRing.vue";
import ItemPlayButton from "../components/ItemPlayButton.vue";
import { useViewSession } from "../composables/useViewSession";
import { useTicks } from "../composables/useTicks";
import CreateButton from "../components/CreateButton.vue";
import CreateHabitForm from "../components/CreateHabitForm.vue";
import CreateItemDialog from "../components/CreateItemDialog.vue";
import ModalDialog from "../components/ModalDialog.vue";
import LevelSheet from "../components/LevelSheet.vue";
import { levelDrop, levelRowNote } from "../utils/level";
import RowDialogs from "../components/RowDialogs.vue";
import HintSpot from "../components/HintSpot.vue";
import { provideHintScreen } from "../composables/useHints";
import { dailyHintPlaces } from "../utils/hints";
import { getHistory } from "../api/history.api";
import { getAbsences } from "../api/absences.api";
import AbsenceSection from "../components/AbsenceSection.vue";
import type { Absence } from "../types/absence";
import {
  relaxedWeekLine,
  progressHistoryLine,
  levelBar,
  stripDays,
} from "../utils/daily-progress";
import type { HabitResponse } from "../types/habit";
import type { HistoryResponse } from "../types/history";
import type { MonthChallenges } from "../types/month-challenge";
import { dailyFacts, upcomingSchedule } from "../utils/card-facts";
import { onCardClick } from "../utils/card-click";
import {
  dailyRow,
  dailyRunRow,
  rowMenu,
  type MenuEntry,
} from "../utils/row-actions";
import { getCurrentDateInTimeZone } from "../utils/date";
import { dailyWeekStatus } from "../utils/habit";
import {
  WITHOUT,
  dailyCampaigns,
  dailyFilterFromQuery,
  dailyFilterQuery,
  dailyGroups,
  passesFilter,
  type DailyFilter,
} from "../utils/daily-groups";

const page = ref<HTMLElement | null>(null);
/* The Dailies are one screen: at most one hint on its cards (docs/hints.md). */
provideHintScreen();

const successMessage = ref<string | null>(null);
const creationOpen = ref(false);
/** Opened by a long press on Plus: a quest, its title dictated at once. */
const creationDictate = ref(false);
/** The empty list's starter idea the Daily form opens with, and whether it saves. */
const starter = ref<{ title: string; saving: boolean } | null>(null);
/** Ideas the empty list offers; each opens "Neues Daily" with its title. */
const STARTERS = ["Wasser trinken", "10 Min. lesen", "Spazieren gehen"];

/** Category names and marks for the meta line. */
const { load: loadCategories, labelOf, list: categories } = useCategoryLabels();
/*
 * The week as the calendar reads it, for each Daily's status this week; the
 * list stays usable without it. Read once with the list, so both agree.
 */
const week = ref<HistoryResponse | null>(null);
const today = ref(getCurrentDateInTimeZone());
async function loadWeek(): Promise<void> {
  today.value = getCurrentDateInTimeZone();
  try {
    week.value = await getHistory(today.value, "week", "habits");
  } catch {
    week.value = null;
  }
}
/*
 * The Monats-Challenges above the list; like the week, the list stays
 * usable without them.
 */
const challenges = ref<MonthChallenges | null>(null);
async function loadChallenges(): Promise<void> {
  try {
    challenges.value = await getMonthChallenges();
  } catch {
    challenges.value = null;
  }
}
/*
 * The Auszeiten for their section and the strip's marks; like the week, the
 * list stays usable without them.
 */
const absences = ref<Absence[] | null>(null);
async function loadAbsences(): Promise<void> {
  try {
    absences.value = await getAbsences();
  } catch {
    absences.value = null;
  }
}
async function loadAll(): Promise<HabitResponse[]> {
  const [habits] = await Promise.all([
    getHabits(),
    loadCategories(),
    loadWeek(),
    loadChallenges(),
    loadAbsences(),
  ]);
  return habits;
}

/*
 * The challenge, Auszeit and "Doch als Daily behalten" cards write through
 * this session (`useParentSession`): their dialogs and writes hold it
 * themselves (`held`).
 */
const session = useViewSession({
  holding: () =>
    rows.holding() || creationOpen.value || starter.value !== null,
});
const {
  data: habits,
  isLoading,
  hasLoaded,
  errorMessage,
  reload: loadHabits,
} = session.resource(loadAll, {
  initial: [] as HabitResponse[],
  fallbackError: "Die Dailies konnten nicht geladen werden.",
});
const { applied, writeError } = session;

/**
 * Today's run of a Daily, where one is due or was done today: the open run
 * the stopwatch would measure, or the completed one the week lists. The
 * ring ticks it through the same occurrence path as Heute.
 */
function runToday(habit: HabitResponse): { id: number; done: boolean } | null {
  const day = week.value?.days.find((entry) => entry.date === today.value);
  const done = day?.items.find(
    (item) =>
      item.type === "habit" &&
      item.habitId === habit.id &&
      item.status === "completed",
  );
  if (done) return { id: done.id, done: true };
  if (habit.isActive && habit.timerOccurrenceId !== null)
    return { id: habit.timerOccurrenceId, done: false };
  return null;
}
/* Rings line up: a card without a run today keeps the ring's place. */
const anyRun = computed(() =>
  listed.value.some((habit) => runToday(habit) !== null),
);
const ticks = useTicks(session.write);
const runKey = (habit: HabitResponse) => `run-${habit.id}`;
/* The ring ticks today's run as every row ticks (`ticks.toggle`), its Level in the toast. */
async function toggleRun(habit: HabitResponse): Promise<void> {
  const run = runToday(habit);
  if (!run) return;
  await ticks.toggle(dailyRunRow(habit, run, today.value), {
    key: runKey(habit),
    fallbackError: "Das Daily konnte nicht aktualisiert werden.",
  });
}

const isBusy = computed(
  () => isLoading.value || rows.busy.value || session.held.value,
);

/* The filter lives in the address (#/dailies?kategorie=…&kampagne=…). */
const route = useRoute();
const router = useRouter();
const filter = computed(() => dailyFilterFromQuery(route.query));
function setFilter(change: Partial<DailyFilter>): void {
  void router.replace({
    query: dailyFilterQuery({ ...filter.value, ...change }),
  });
}
/** A select's value as a filter value: "" is all. */
function chosen(event: Event): number | typeof WITHOUT | null {
  const value = (event.target as HTMLSelectElement).value;
  if (value === WITHOUT) return WITHOUT;
  return value ? Number(value) : null;
}
const campaignOptions = computed(() => dailyCampaigns(habits.value));
/* The legend of the history strip stands only where a strip does. */
const anyHistory = computed(() =>
  groups.value.some((group) =>
    group.habits.some((habit) => habit.streak.recentDays),
  ),
);
/* Each strip with its Auszeit days told apart; the legend names them then. */
const strips = computed(
  () =>
    new Map(
      habits.value.map((habit) => [
        habit.id,
        habit.streak.recentDays
          ? stripDays(habit.id, habit.streak.recentDays, absences.value ?? [])
          : null,
      ]),
    ),
);
const anyAway = computed(() =>
  [...strips.value.values()].some((days) =>
    days?.some((day) => day.state === "away"),
  ),
);
/* A Daily a Monats-Challenge holds stands only in the challenge's card. */
const listed = computed(() =>
  habits.value.filter((habit) => !habit.inChallenge),
);
/* Grouped by category; the paused ones last. */
const groups = computed(() =>
  dailyGroups(
    listed.value.filter((habit) => passesFilter(habit, filter.value)),
    categories.value,
  ),
);
/* Which shown card a Dailies hint stands on, if any. */
const hintPlaces = computed(() =>
  dailyHintPlaces(
    groups.value.flatMap((group) => group.habits),
    today.value,
  ),
);

/*
 * Only here, never on the cards elsewhere: an Entspannt week's
 * standing, the level's bar and the history of its modes and difficulties.
 */
const progressDetails = computed(
  () =>
    new Map(
      habits.value.map((habit) => [
        habit.id,
        {
          week: relaxedWeekLine(habit, week.value, today.value),
          level: levelBar(habit),
          drop: levelDrop(habit.streak),
          rowNote: levelRowNote(habit.streak),
          history: progressHistoryLine(habit.progressHistory),
        },
      ]),
    ),
);
/** The Daily whose Level sheet is open. */
const levelOf = ref<HabitResponse | null>(null);
const detailsOf = (habit: HabitResponse) =>
  progressDetails.value.get(habit.id)!;

/* What each card says about itself: its week, series, schedule, chip, Warum. */
const facts = computed(
  () =>
    new Map(
      habits.value.map((habit) => [
        habit.id,
        dailyFacts(habit, {
          category: labelOf(habit.categoryId),
          // A weekly goal on Entspannt says its week in the Entspannt line instead.
          status:
            detailsOf(habit).week &&
            habit.currentSchedule?.schedule.type === "weekly_target"
              ? null
              : dailyWeekStatus(habit, week.value, today.value),
          today: today.value,
        }),
      ]),
    ),
);
const factsOf = (habit: HabitResponse) => facts.value.get(habit.id)!;

/** A change already planned on top of the current schedule. */
const nextScheduleOf = (habit: HabitResponse) =>
  habit.currentSchedule ? upcomingSchedule(habit) : null;

/* A Daily's editor (with the notes of today's run) and its deletion. */
const rows = useRowDialogs({
  root: page,
  session,
  today: () => today.value,
  blocked: () => isLoading.value || session.held.value,
  opened: () => (successMessage.value = null),
  saved: (dialog) =>
    (successMessage.value =
      dialog.kind === "delete"
        ? "Daily gelöscht. Das Logbuch bleibt erhalten."
        : "Änderungen gespeichert."),
});

/* The card contract: a tap on the card opens the editor, as its title does. */
const canEdit = () => !isBusy.value && !rows.holding();
function openFromCard(event: MouseEvent, habit: HabitResponse): void {
  if (canEdit()) onCardClick(event, () => openEditing(habit));
}
const cardMenu = (habit: HabitResponse): MenuEntry[] =>
  rowMenu({
    row: dailyRow(habit),
    today: today.value,
    busy: !canEdit(),
    edit: () => openEditing(habit),
    remove: () => openDeleting(habit),
  });
function openDeleting(habit: HabitResponse): void {
  rows.remove(`habit-${habit.id}`, {
    kind: "habit",
    id: habit.id,
    title: habit.title,
  });
}

function openCreation(dictate = false): void {
  if (isBusy.value || rows.holding()) return;
  successMessage.value = null;
  creationDictate.value = dictate;
  creationOpen.value = true;
}
function openEditing(habit: HabitResponse): void {
  rows.edit(`habit-${habit.id}`, {
    kind: "habit",
    id: habit.id,
    occurrenceId: runToday(habit)?.id ?? null,
  });
}
/* A card wrote through the session, which reloads; here it only speaks. */
function onCardChanged(message: string): void {
  successMessage.value = message || null;
}
async function onCreated(): Promise<void> {
  successMessage.value = "Daily erstellt.";
  await applied();
  creationOpen.value = false;
}
function openStarter(title: string): void {
  if (isBusy.value || rows.holding()) return;
  successMessage.value = null;
  starter.value = { title, saving: false };
}
function closeStarter(): void {
  if (!starter.value?.saving) starter.value = null;
}
async function onStarterCreated(): Promise<void> {
  successMessage.value = "Daily erstellt.";
  await applied();
  starter.value = null;
}
</script>

<template>
  <main ref="page" class="page habits-view">
    <header class="page-header">
      <h1 class="page-title">Dailies</h1>
      <p class="page-lead">Was du regelmäßig tun willst, und wie oft.</p>
    </header>

    <CreateItemDialog
      v-if="creationOpen"
      :dictate="creationDictate"
      kind="habit"
      @close="creationOpen = false"
      @created="onCreated"
    />
    <!-- A starter idea: the Daily form at once, its title filled in. -->
    <LevelSheet
      v-if="levelOf"
      :title="levelOf.title"
      :streak="levelOf.streak"
      :today="today"
      @close="levelOf = null"
    />
    <ModalDialog
      v-if="starter"
      title="Neues Daily"
      :busy="starter.saving"
      @close="closeStarter"
    >
      <CreateHabitForm
        :initial="{
          title: starter.title,
          why: '',
          categoryId: null,
          campaignId: null,
        }"
        @busy="starter && (starter.saving = $event)"
        @created="onStarterCreated"
        @cancel="closeStarter"
      />
    </ModalDialog>
    <RowDialogs :dialogs="rows" />

    <div v-if="errorMessage" class="alert habits-view__alert">
      <p role="alert">{{ errorMessage }}</p>
      <button
        class="btn btn--ground"
        type="button"
        :disabled="isLoading || rows.holding()"
        @click="loadHabits()"
      >
        Erneut versuchen
      </button>
    </div>
    <div v-if="writeError" class="alert habits-view__alert" role="alert">
      <p>{{ writeError }}</p>
    </div>
    <p v-if="successMessage" class="habits-view__status" role="status">
      {{ successMessage }}
    </p>
    <MonthChallengeSection
      v-if="hasLoaded && challenges"
      :overview="challenges"
      :habits="habits"
      :busy="isBusy || rows.holding()"
      @changed="onCardChanged"
      @edit="openEditing"
    />
    <div
      v-if="isLoading"
      class="skeleton"
      role="status"
      aria-label="Dailies werden geladen"
    >
      <span />
      <span />
      <span />
    </div>
    <section
      v-else-if="hasLoaded && habits.length === 0 && !errorMessage"
      class="empty-state habits-start"
      aria-labelledby="habits-start-title"
    >
      <h2 id="habits-start-title" class="habits-start__title">
        Dein erstes Daily
      </h2>
      <p class="habits-start__lead">
        Etwas, das du regelmäßig tun willst, in deinem Rhythmus. Heute zeigt dir
        jeden fälligen Lauf.
      </p>
      <div
        class="habits-start__ideas"
        role="group"
        aria-label="Ideen zum Anfangen"
      >
        <button
          v-for="idea in STARTERS"
          :key="idea"
          class="btn"
          type="button"
          :disabled="isBusy"
          @click="openStarter(idea)"
        >
          {{ idea }}
        </button>
      </div>
      <button
        class="btn btn--primary"
        type="button"
        :disabled="isBusy"
        @click="openCreation()"
      >
        <AppIcon name="plus" />Daily anlegen
      </button>
    </section>
    <template v-else-if="listed.length > 0">
      <!-- Narrows the list; the choice stays in the address. -->
      <div class="habit-filter" role="group" aria-label="Dailies filtern">
        <label class="habit-filter__field">
          <span>Kategorie</span>
          <select
            class="input habit-filter__select"
            name="filterCategory"
            :value="filter.category ?? ''"
            @change="setFilter({ category: chosen($event) })"
          >
            <option value="">Alle</option>
            <option
              v-for="category in categories"
              :key="category.id"
              :value="category.id"
            >
              {{ category.name }}
            </option>
            <option :value="WITHOUT">Ohne Kategorie</option>
          </select>
        </label>
        <label class="habit-filter__field">
          <span>Kampagne</span>
          <select
            class="input habit-filter__select"
            name="filterCampaign"
            :value="filter.campaign ?? ''"
            @change="setFilter({ campaign: chosen($event) })"
          >
            <option value="">Alle</option>
            <option
              v-for="campaign in campaignOptions"
              :key="campaign.id"
              :value="campaign.id"
            >
              {{ campaign.title }}
            </option>
            <option :value="WITHOUT">Ohne Kampagne</option>
          </select>
        </label>
      </div>
      <div v-if="!groups.length" class="empty-state">
        <strong>Keine Dailies für diesen Filter.</strong>
        <button
          type="button"
          class="btn"
          @click="setFilter({ category: null, campaign: null })"
        >
          Alle zeigen
        </button>
      </div>
      <template v-for="group in groups" :key="group.key">
        <section
          :data-group="group.key"
          class="habit-group"
          :aria-labelledby="`habit-group-${group.key}`"
        >
          <h2 :id="`habit-group-${group.key}`" class="section-title">
            <i
              v-if="group.mark"
              class="category-mark habit-group__mark"
              :style="{ background: group.mark }"
              aria-hidden="true"
            />{{ group.title }}
            <span class="count">{{ group.habits.length }}</span>
          </h2>
          <p v-if="group.key === 'paused'" class="habit-group__hint">
            Pausierte Dailies stehen nicht in Heute.
          </p>
          <!-- Once, above the first card: what the history marks mean. -->
          <HabitHistoryLegend
            v-if="group === groups[0] && anyHistory"
            :away="anyAway"
          />
          <ul class="habit-group__items">
            <li
              v-for="habit in group.habits"
              :key="habit.id"
              :data-habit-id="habit.id"
              :data-focus-key="`habit-${habit.id}`"
              class="habit-card card-target"
              :class="{
                'habit-card--paused': !habit.isActive,
                'habit-card--ring': anyRun && habit.isActive,
              }"
              @click="openFromCard($event, habit)"
            >
              <template v-if="anyRun && habit.isActive">
                <CheckRing
                  v-if="runToday(habit)"
                  class="habit-card__ring"
                  :checked="runToday(habit)!.done"
                  :label="
                    runToday(habit)!.done
                      ? `${habit.title} heute wieder öffnen`
                      : `${habit.title} heute erledigen`
                  "
                  :disabled="isBusy || session.isWriting(runKey(habit))"
                  :busy="session.isWriting(runKey(habit))"
                  @toggle="toggleRun(habit)"
                />
                <span v-else class="habit-card__ring" aria-hidden="true" />
              </template>
              <div class="habit-card__content">
                <!-- The heading keeps the plain title; the button says "bearbeiten". -->
                <h3 :aria-label="habit.title">
                  <button
                    class="habit-card__title"
                    data-edit-button
                    type="button"
                    :aria-label="`${habit.title} bearbeiten`"
                    :disabled="isBusy || rows.holding()"
                    @click="openEditing(habit)"
                  >
                    {{ habit.title }}
                  </button>
                </h3>
                <p v-if="factsOf(habit).why" class="card-why card-why--measure">
                  {{ factsOf(habit).why }}
                </p>
                <p class="habit-card__details">
                  <CardMeta :line="factsOf(habit).line" />
                </p>
                <button
                  v-if="detailsOf(habit).level !== null"
                  type="button"
                  class="habit-card__level"
                  data-test="level-button"
                  :aria-label="`Level von ${habit.title}: ${detailsOf(habit).level} von 100. Verlauf ansehen`"
                  :disabled="isBusy"
                  @click="levelOf = habit"
                >
                  <span class="habit-card__level-bar" aria-hidden="true">
                    <span
                      class="habit-card__level-bar-fill"
                      :style="{ width: `${detailsOf(habit).level}%` }"
                    />
                    <span
                      v-if="detailsOf(habit).drop"
                      class="habit-card__level-bar-lost"
                      :style="{
                        left: `${detailsOf(habit).level}%`,
                        width: `${detailsOf(habit).drop!.points}%`,
                      }"
                    />
                  </span>
                </button>
                <p
                  v-if="detailsOf(habit).rowNote"
                  class="habit-card__next"
                  data-test="level-row-note"
                >
                  {{ detailsOf(habit).rowNote }}
                </p>
                <p
                  v-if="detailsOf(habit).week"
                  class="habit-card__next habit-card__week"
                  data-test="relaxed-week"
                >
                  {{ detailsOf(habit).week }}
                </p>
                <p v-if="nextScheduleOf(habit)" class="habit-card__next">
                  {{ nextScheduleOf(habit) }}
                </p>
                <p
                  v-if="detailsOf(habit).history"
                  class="habit-card__next"
                  data-test="progress-history"
                >
                  {{ detailsOf(habit).history }}
                </p>
              </div>
              <div class="habit-card__end">
                <ItemPlayButton
                  kind="occurrence"
                  :target-id="habit.timerOccurrenceId"
                  :title="habit.title"
                  :eligible="habit.isActive && habit.timerOccurrenceId !== null"
                  :disabled="isBusy"
                />
                <ActionMenu
                  :title="habit.title"
                  :entries="cardMenu(habit)"
                  :disabled="isBusy"
                />
              </div>
              <HabitHistoryStrip
                v-if="strips.get(habit.id)"
                :days="strips.get(habit.id)!"
              />
              <HintSpot
                v-if="hintPlaces['obstacle-plan'] === habit.id"
                id="obstacle-plan"
                when
                class="habit-card__hint"
              />
              <HintSpot
                v-if="hintPlaces['missed-day'] === habit.id"
                id="missed-day"
                when
                class="habit-card__hint"
              />
            </li>
          </ul>
        </section>
      </template>
    </template>
    <AbsenceSection
      v-if="hasLoaded && habits.length > 0 && absences"
      :habits="habits"
      :absences="absences"
      :today="today"
      :disabled="isBusy || rows.holding()"
      @changed="onCardChanged"
    />
    <PastChallenges
      v-if="hasLoaded && challenges?.past.length"
      :past="challenges.past"
      :disabled="isBusy || rows.holding()"
      @changed="onCardChanged"
    />
    <!-- After the content in reading order; fixed in place, it looks the same. -->
    <CreateButton
      label="Daily erstellen"
      :disabled="isBusy || rows.holding()"
      @click="openCreation()"
      @dictate="openCreation(true)"
    />
  </main>
</template>

<style scoped>
/* The empty list: what a Daily is, a few ideas to tap, one main action. */
.habits-start__title {
  margin: 0;
  color: var(--color-ink);
  font-size: 1.125rem;
  font-weight: 800;
}

.habits-start__lead {
  max-width: 32rem;
  margin: 0;
}

.habits-start__ideas {
  display: flex;
  flex-wrap: wrap;
  gap: var(--space-2);
  justify-content: center;
  margin-block: var(--space-2);
}

.habits-view__alert,
.habits-view__status {
  margin: 0 0 var(--space-4);
}

.habits-view__status {
  color: var(--color-ink-muted);
  font-weight: 600;
}

/* Two compact selects on one line; under each other only when too narrow. */
.habit-filter {
  display: flex;
  flex-wrap: wrap;
  gap: var(--space-2) var(--space-3);
  margin: 0 0 var(--space-4);
}

.habit-filter__field {
  display: flex;
  flex: 1 1 12rem;
  gap: var(--space-2);
  align-items: center;
  min-width: 0;
  color: var(--color-ink-muted);
  font-size: 0.875rem;
  font-weight: 700;
}

.habit-filter__select {
  flex: 1 1 auto;
  min-width: 0;
}

.habit-group + .habit-group {
  margin-top: var(--space-5);
}

.habit-group .section-title {
  display: flex;
  gap: var(--space-2);
  align-items: center;
}

.habit-group__hint {
  margin: calc(var(--space-2) * -1) 0 var(--space-3);
  color: var(--color-ink-muted);
  font-size: 0.9375rem;
}

.habit-group__items {
  display: grid;
  gap: var(--space-2);
  margin: 0;
  padding: 0;
  list-style: none;
}

.habit-card {
  display: grid;
  grid-template-columns: minmax(0, 1fr) auto;
  gap: var(--space-3);
  align-items: start;
  padding: var(--space-3) var(--space-3) var(--space-3) var(--space-4);
  border-radius: var(--radius-card);
  background: var(--color-surface);
}

/* The ring column sits before the title, as in every other row. */
.habit-card--ring {
  grid-template-columns: var(--tap) minmax(0, 1fr) auto;
  gap: var(--space-2);
  padding-left: var(--space-2);
}

.habit-card__ring {
  width: var(--tap);
  height: var(--tap);
}

.habit-card__end {
  display: flex;
  align-items: center;
}

.habit-card__content {
  min-width: 0;
  padding: 0.35rem 0 0.15rem;
}

.habit-card h3 {
  margin: 0;
  color: var(--color-ink);
  font-size: 1.0625rem;
  font-weight: 700;
  line-height: 1.35;
  overflow-wrap: anywhere;
}

.habit-card--paused h3 {
  color: var(--color-ink-muted);
}

.habit-card__title {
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

.habit-card__title:hover:not(:disabled) {
  text-decoration-color: var(--color-line);
}

.habit-card__title:disabled {
  cursor: progress;
}

/*
 * A finger's target: the title button reaches a tap high around its line,
 * invisibly (the whole card opens the editor too; this is the button's own).
 */
@media (pointer: coarse) {
  .habit-card__title {
    position: relative;
  }

  .habit-card__title::after {
    position: absolute;
    inset: calc((var(--tap) - 1lh) / -2) 0;
    content: "";
  }
}

.habit-card__details,
.habit-card__hint {
  grid-column: 1 / -1;
}

.habit-card__next {
  margin: 0.15rem 0 0;
  color: var(--color-ink-muted);
  font-size: 0.875rem;
  font-weight: 700;
  font-variant-numeric: tabular-nums;
}

.habit-card__details {
  display: flex;
  flex-wrap: wrap;
  gap: 0 var(--space-3);
}

.habit-card__next {
  font-weight: 600;
}

/* The level as the shared progress bar: flat ink on deep apricot. */
.habit-card__level {
  display: flex;
  align-items: center;
  width: min(100%, 12rem);
  min-height: 2.75rem;
  margin-block: calc(-1 * var(--space-2)) calc(-1 * var(--space-3));
  padding: 0;
  border: 0;
  border-radius: var(--radius-control);
  background: transparent;
  cursor: pointer;
}

.habit-card__level:disabled {
  cursor: default;
}

.habit-card__level-bar {
  position: relative;
  display: block;
  width: 100%;
  height: 0.375rem;
  overflow: hidden;
  border-radius: var(--radius-pill);
  background: var(--color-ground-deep);
}

.habit-card__level-bar-fill {
  position: absolute;
  inset-block: 0;
  left: 0;
  border-radius: inherit;
  background: var(--color-ink);
}

/* What the current row of misses took: still there, hatched. */
.habit-card__level-bar-lost {
  position: absolute;
  inset-block: 0;
  background: repeating-linear-gradient(
    135deg,
    var(--color-line-strong) 0 2px,
    transparent 2px 5px
  );
}
</style>
