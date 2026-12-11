<script setup lang="ts">
import { computed, ref } from "vue";
import { getWorkPlan, saveWorkPlan } from "../api/celebrations.api";
import { getQuestTarget } from "../api/quest-hours.api";
import { notifyViewsChanged, onDataChanged } from "../composables/data-sync";
import { useLoader } from "../composables/useLoader";
import { useSerialSave } from "../composables/useSerialSave";
import { reportSummary } from "../composables/useSettingSummary";
import type { WorkPlan } from "../types/celebrations";
import {
  copiedToWorkdays,
  goalsOf,
  hoursLabel,
  hoursOf,
  plannedMinutes,
  rowsOf,
  spansInOrder,
  type DayRow,
} from "../utils/day-plan";
import DayRangeRows from "./DayRangeRows.vue";
import HintSpot from "./HintSpot.vue";

/**
 * Einstellungen › Planen und Ziele (docs/celebrations.md): the Arbeitszeit
 * and the work goal per weekday in one row each. The goal follows the span
 * until it is typed; Arbeitszeit and goals are saved together, the goals
 * from today on.
 */
const rows = ref<DayRow[]>([]);
const saving = useSerialSave(
  (week: DayRow[]) =>
    saveWorkPlan({ workHours: hoursOf(week), workGoals: goalsOf(week) }),
  () => notifyViewsChanged(),
);
/** Rows on their way to the server, or not saved, are never loaded over. */
const settled = () =>
  saving.state.value.kind !== "saving" && saving.state.value.kind !== "failed";
const {
  isLoading,
  errorMessage: loadError,
  reload,
} = useLoader<WorkPlan | null>(
  async (signal) => {
    const plan = await getWorkPlan(signal);
    if (settled()) rows.value = rowsOf(plan.workHours, plan.workGoals);
    return plan;
  },
  {
    initial: null,
    fallbackError: "Die Arbeitszeit konnte nicht geladen werden.",
    refreshOnChange: settled,
  },
);
const loaded = computed(() => rows.value.length > 0);


function onCommit(week: DayRow[]): void {
  goalTouched.value = true;
  if (spansInOrder(week)) saving.save(week);
}

function copyMonday(): void {
  rows.value = copiedToWorkdays(rows.value);
  onCommit(rows.value);
}
const mondaySet = computed(
  () => rows.value.find((row) => row.weekday === "monday")?.span != null,
);

/* The weekly target of the campaign hours, for the sum line. */
const weeklyTarget = ref<number | null>(null);
async function readTarget(): Promise<void> {
  try {
    weeklyTarget.value = (await getQuestTarget()).weeklyTargetMinutes;
  } catch {
    // The sum line then names only the plan.
  }
}
void readTarget();
onDataChanged(() => void readTarget());

const planned = computed(() => plannedMinutes(rows.value));
const sumLine = computed(() => {
  const plan = `${hoursLabel(planned.value)} geplant`;
  return weeklyTarget.value
    ? `${plan}, Wochenziel ${hoursLabel(weeklyTarget.value)}`
    : plan;
});

reportSummary("work-goal", () =>
  loaded.value
    ? planned.value > 0
      ? `Arbeitsziel ${hoursLabel(planned.value)}`
      : "Kein Arbeitsziel"
    : null,
);

/** The moment of `effort-goal`: someone sets about their goals here. */
const goalTouched = ref(false);
</script>

<template>
  <div class="work-plan">
    <p class="work-plan__text">
      Das Ziel ergibt sich aus der Arbeitszeit und lässt sich senken, etwa für
      Pausen.
    </p>
    <div v-if="!loaded && isLoading" class="skeleton work-plan__skeleton" />
    <DayRangeRows
      v-if="loaded"
      v-model:rows="rows"
      label="Arbeitszeit und Arbeitsziel"
      with-goal
      @commit="onCommit"
      @focusin="goalTouched = true"
    />
    <div v-if="loaded" class="work-plan__foot">
      <button
        class="btn"
        type="button"
        data-test="copy-monday"
        :disabled="!mondaySet"
        @click="copyMonday"
      >
        Montag für alle Werktage übernehmen
      </button>
      <p class="work-plan__sum" data-test="work-plan-sum">{{ sumLine }}</p>
    </div>
    <HintSpot id="effort-goal" :when="goalTouched" />
    <p class="work-plan__saved" role="status">
      {{
        saving.state.value.kind === "saved"
          ? "Gespeichert."
          : saving.state.value.kind === "saving"
            ? "Speichert …"
            : ""
      }}
    </p>
    <template v-if="saving.state.value.kind === 'failed'">
      <p class="form-error" role="alert">
        {{ saving.state.value.message }} Was du eingegeben hast, bleibt hier
        stehen.
      </p>
      <button class="btn btn--quiet" type="button" @click="saving.retry()">
        Erneut speichern
      </button>
    </template>
    <template v-if="loadError && !loaded">
      <p class="form-error" role="alert">{{ loadError }}</p>
      <button
        v-if="!isLoading"
        class="btn btn--quiet"
        type="button"
        @click="reload()"
      >
        Erneut versuchen
      </button>
    </template>
  </div>
</template>

<style scoped>
.work-plan {
  display: grid;
  gap: var(--space-3);
}

.work-plan p {
  margin: 0;
}

.work-plan__text {
  max-width: 65ch;
  color: var(--color-ink-muted);
  text-wrap: pretty;
}

.work-plan__skeleton {
  height: 18rem;
}

.work-plan__foot {
  display: flex;
  flex-wrap: wrap;
  gap: var(--space-2) var(--space-4);
  align-items: center;
}

.work-plan__sum {
  color: var(--color-ink);
  font-weight: 700;
  font-variant-numeric: tabular-nums;
}

.work-plan__saved {
  min-height: 1.25rem;
  color: var(--color-ink-muted);
  font-size: 0.875rem;
  font-weight: 700;
}

.work-plan .btn--quiet {
  justify-self: start;
}
</style>
