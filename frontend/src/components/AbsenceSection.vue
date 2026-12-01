<script setup lang="ts">
import { computed, ref, useId, watch } from "vue";
import AppIcon from "./AppIcon.vue";
import { useParentSession } from "../composables/useViewSession";
import DateField from "./DateField.vue";
import ModalDialog from "./ModalDialog.vue";
import {
  createAbsence,
  deleteAbsence,
  updateAbsence,
} from "../api/absences.api";
import type { Absence } from "../types/absence";
import type { HabitResponse } from "../types/habit";
import {
  absenceDailies,
  absenceInput,
  absenceRows,
  earliestStart,
} from "../utils/absence";
import { addDays } from "../utils/date";
import { PROGRESS_MARKS } from "../utils/streak";

/**
 * Auszeit in the Dailies view (docs/dranbleiben.md › 2): the running, coming
 * and recent ones with „Früher beenden“ and „Löschen“ where the server
 * allows them, and „Auszeit eintragen“: from–to, every active Daily ticked,
 * each can be unticked; Hardcore ones only from tomorrow, said beside them.
 */
const props = defineProps<{
  habits: HabitResponse[];
  absences: Absence[];
  today: string;
  disabled?: boolean;
}>();
const emit = defineEmits<{
  /** Written; the view reloaded and says `message`. */
  changed: [message: string];
}>();

const id = useId();
const rows = computed(() =>
  absenceRows(props.absences, props.habits, props.today),
);

/*
 * Every write goes through the view's session, which holds while it runs
 * or the form is open; each says what it did before the view reloads.
 */
const session = useParentSession();

/* A row's writes and the question before a delete. */
const busyRow = ref<number | null>(null);
const rowErrorId = ref<number | null>(null);
const rowErrorText = ref<string | null>(null);
const rowWrites = session.childWrites(rowErrorText);
const rowError = computed(() =>
  rowErrorText.value && rowErrorId.value !== null
    ? { id: rowErrorId.value, text: rowErrorText.value }
    : null,
);
const asking = ref<number | null>(null);

/* The form. */
const open = ref(false);
const from = ref(props.today);
const to = ref(props.today);
/** Unticked by hand; every other Daily that may join is ticked. */
const unticked = ref(new Set<number>());
const error = ref<string | null>(null);
const form = session.childWrites(error);
const saving = form.busy;
session.holdWhile(() => open.value);
const dailies = computed(() =>
  absenceDailies(props.habits, from.value, props.today),
);
const ticked = (daily: { id: number; blocked: boolean }) =>
  !daily.blocked && !unticked.value.has(daily.id);

function startForm(): void {
  if (props.disabled) return;
  from.value = props.today;
  to.value = props.today;
  unticked.value = new Set();
  error.value = null;
  open.value = true;
}
function close(): void {
  if (!saving.value) open.value = false;
}
function toggle(dailyId: number, checked: boolean): void {
  const next = new Set(unticked.value);
  if (checked) next.delete(dailyId);
  else next.add(dailyId);
  unticked.value = next;
}
/* The last day follows a first day moved past it. */
watch(from, (value) => {
  if (value && to.value < value) to.value = value;
});

async function submit(): Promise<void> {
  if (saving.value) return;
  error.value = null;
  let input: ReturnType<typeof absenceInput>;
  try {
    input = absenceInput(
      {
        from: from.value,
        to: to.value,
        habitIds: dailies.value.filter(ticked).map((daily) => daily.id),
      },
      dailies.value,
      props.today,
    );
  } catch (cause) {
    error.value =
      cause instanceof Error
        ? cause.message
        : "Die Auszeit konnte nicht eingetragen werden.";
    return;
  }
  await form.write(
    async () => {
      await createAbsence(input);
      open.value = false;
      emit("changed", "Auszeit eingetragen.");
    },
    { fallbackError: "Die Auszeit konnte nicht eingetragen werden." },
  );
}

async function rowWrite(
  absence: Absence,
  write: () => Promise<unknown>,
  message: string,
  fallback: string,
): Promise<void> {
  if (busyRow.value !== null) return;
  busyRow.value = absence.id;
  rowErrorId.value = absence.id;
  try {
    await rowWrites.write(
      async () => {
        await write();
        asking.value = null;
        emit("changed", message);
      },
      { fallbackError: fallback },
    );
  } finally {
    busyRow.value = null;
  }
}
function endEarly(absence: Absence): Promise<void> {
  return rowWrite(
    absence,
    () => updateAbsence(absence.id, { to: addDays(props.today, -1) }),
    "Auszeit beendet. Ab heute zählt wieder alles.",
    "Die Auszeit konnte nicht beendet werden.",
  );
}
function remove(absence: Absence): Promise<void> {
  return rowWrite(
    absence,
    () => deleteAbsence(absence.id),
    "Auszeit gelöscht.",
    "Die Auszeit konnte nicht gelöscht werden.",
  );
}
</script>

<template>
  <section class="absence" :aria-labelledby="`${id}-title`">
    <h2 :id="`${id}-title`" class="section-title">Auszeit</h2>
    <p class="absence__lead">
      Für Krankheit, Urlaub oder freie Tage. Läufe in der Auszeit zählen weder
      für noch gegen dich.
    </p>
    <ul v-if="rows.length" class="absence__list">
      <li
        v-for="row in rows"
        :key="row.absence.id"
        class="absence__row"
        :data-absence-id="row.absence.id"
      >
        <div class="absence__what">
          <strong class="absence__days">{{ row.days }}</strong>
          <span class="absence__state">{{ row.state }}</span>
          <span class="absence__dailies">{{ row.dailies }}</span>
        </div>
        <div
          v-if="asking === row.absence.id"
          class="absence__confirm"
          data-test="absence-delete-question"
        >
          <p>Auszeit löschen? Ihre Läufe zählen dann wieder.</p>
          <div class="absence__actions">
            <button
              class="btn btn--danger"
              type="button"
              :disabled="busyRow !== null"
              @click="remove(row.absence)"
            >
              Ja, löschen
            </button>
            <button
              class="btn"
              type="button"
              :disabled="busyRow !== null"
              @click="asking = null"
            >
              Behalten
            </button>
          </div>
        </div>
        <div
          v-else-if="row.canEndEarly || row.canDelete"
          class="absence__actions"
        >
          <button
            v-if="row.canEndEarly"
            class="btn btn--quiet"
            type="button"
            :disabled="disabled || busyRow !== null"
            @click="endEarly(row.absence)"
          >
            Früher beenden
          </button>
          <button
            v-if="row.canDelete"
            class="btn btn--quiet"
            type="button"
            :disabled="disabled || busyRow !== null"
            @click="asking = row.absence.id"
          >
            <AppIcon name="trash" />Löschen
          </button>
        </div>
        <p
          v-if="rowError?.id === row.absence.id"
          class="form-error"
          role="alert"
        >
          {{ rowError.text }}
        </p>
      </li>
    </ul>
    <button
      class="btn absence__start"
      type="button"
      :disabled="disabled"
      @click="startForm"
    >
      Auszeit eintragen
    </button>
  </section>

  <ModalDialog
    v-if="open"
    title="Auszeit eintragen"
    :busy="saving"
    focus-selector="input[name='absenceFrom']"
    @close="close"
  >
    <form class="absence-form" novalidate @submit.prevent="submit">
      <fieldset class="absence-form__group" :disabled="saving">
        <legend class="visually-hidden">Zeitraum</legend>
        <div class="absence-form__dates">
          <div class="field">
            <label :for="`${id}-from`">Von</label>
            <DateField
              :id="`${id}-from`"
              v-model="from"
              name="absenceFrom"
              :today="today"
              :min="earliestStart(today)"
              required
              :aria-describedby="`${id}-from-hint`"
            />
          </div>
          <div class="field">
            <label :for="`${id}-to`">Bis</label>
            <DateField
              :id="`${id}-to`"
              v-model="to"
              name="absenceTo"
              :today="today"
              :min="from || undefined"
              required
            />
          </div>
        </div>
        <small :id="`${id}-from-hint`" class="absence-form__hint"
          >Bis zu 7 Tage im Nachhinein möglich.</small
        >
      </fieldset>

      <fieldset class="absence-form__group" :disabled="saving">
        <legend>Für diese Dailies</legend>
        <p v-if="!dailies.length" class="absence-form__hint">
          Kein aktives Daily.
        </p>
        <label
          v-for="daily in dailies"
          :key="daily.id"
          class="absence-form__daily"
          :class="{ 'absence-form__daily--blocked': daily.blocked }"
          :data-daily-id="daily.id"
        >
          <input
            type="checkbox"
            name="absenceHabit"
            :value="daily.id"
            :checked="ticked(daily)"
            :disabled="daily.blocked"
            @change="
              toggle(daily.id, ($event.target as HTMLInputElement).checked)
            "
          />
          <span class="absence-form__title">{{ daily.title }}</span>
          <span
            v-if="daily.hardcore"
            class="absence-form__hardcore progress-mark--hardcore"
            ><AppIcon :name="PROGRESS_MARKS.hardcore.icon" />{{
              daily.blocked ? "Hardcore: Auszeit nur ab morgen" : "Hardcore"
            }}</span
          >
        </label>
      </fieldset>

      <div class="absence-form__footer sticky-actions">
        <p v-if="error" class="form-error" role="alert">{{ error }}</p>
        <div class="absence__actions">
          <button class="btn btn--primary" type="submit" :disabled="saving">
            {{ saving ? "Bitte warten …" : "Auszeit eintragen" }}
          </button>
          <button class="btn" type="button" :disabled="saving" @click="close">
            Abbrechen
          </button>
        </div>
      </div>
    </form>
  </ModalDialog>
</template>

<style scoped>
.absence {
  display: grid;
  gap: var(--space-3);
  justify-items: start;
  margin-top: var(--space-6);
}

.absence .section-title,
.absence__lead {
  margin: 0;
}

.absence__lead {
  max-width: 60ch;
  color: var(--color-ink-muted);
  font-size: 0.9375rem;
}

.absence__list {
  display: grid;
  gap: var(--space-2);
  justify-self: stretch;
  margin: 0;
  padding: 0;
  list-style: none;
}

.absence__row {
  display: flex;
  flex-wrap: wrap;
  gap: var(--space-2) var(--space-4);
  align-items: center;
  justify-content: space-between;
  padding: var(--space-3) var(--space-4);
  border-radius: var(--radius-card);
  background: var(--color-surface);
}

.absence__what {
  display: flex;
  flex-wrap: wrap;
  gap: 0 var(--space-3);
  align-items: baseline;
  min-width: 0;
}

.absence__days {
  color: var(--color-ink);
  font-weight: 800;
  font-variant-numeric: tabular-nums;
}

.absence__state,
.absence__dailies {
  color: var(--color-ink-muted);
  font-size: 0.875rem;
  font-weight: 700;
}

.absence__dailies {
  flex-basis: 100%;
  font-weight: 600;
  overflow-wrap: anywhere;
}

.absence__actions {
  display: flex;
  flex-wrap: wrap;
  gap: var(--space-2);
  align-items: center;
}

.absence__confirm {
  display: grid;
  gap: var(--space-2);
  flex-basis: 100%;
}

.absence__confirm p {
  margin: 0;
}

.absence__row .form-error {
  flex-basis: 100%;
  margin: 0;
}

/* The tinted list buttons stay quiet ink; only „Ja, löschen“ is red. */
.absence button.btn--quiet:not(:disabled) {
  background: transparent;
  color: var(--color-ink-muted);
}

.absence button.btn--quiet:hover:not(:disabled) {
  background: var(--color-action-tint);
  color: var(--color-action-strong);
}

.absence-form {
  display: grid;
  gap: var(--space-4);
}

.absence-form .absence-form__group {
  display: grid;
  gap: var(--space-2);
  min-width: 0;
  margin: 0;
  padding: 0;
  border: 0;
}

.absence-form legend {
  margin-bottom: var(--space-1);
  padding: 0;
  color: var(--color-ink-muted);
  font-size: 0.875rem;
  font-weight: 700;
}

.absence-form__dates {
  display: grid;
  grid-template-columns: 1fr 1fr;
  gap: var(--space-3);
}

.absence-form__hint {
  margin: 0;
  color: var(--color-ink-muted);
  font-size: 0.875rem;
  font-weight: 400;
}

.absence-form__daily {
  display: flex;
  flex-wrap: wrap;
  gap: 0 var(--space-3);
  align-items: center;
  min-height: var(--tap);
  font-weight: 700;
  cursor: pointer;
}

.absence-form__daily input {
  flex: none;
  width: 1.25rem;
  height: 1.25rem;
}

.absence-form__daily--blocked {
  color: var(--color-ink-muted);
  cursor: not-allowed;
}

.absence-form__hardcore {
  display: inline-flex;
  gap: 0.25rem;
  align-items: center;
  color: var(--color-ink-muted);
  font-size: 0.875rem;
  font-weight: 600;
}

.absence-form__hardcore svg.app-icon {
  width: 1rem;
  height: 1rem;
}

.absence-form__footer {
  display: grid;
  gap: var(--space-3);
}

@media (max-width: 22rem) {
  .absence-form__dates {
    grid-template-columns: 1fr;
  }
}
</style>
