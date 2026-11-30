<script setup lang="ts">
import { computed, ref, useId, watch } from "vue";
import { rescheduleOccurrence, rescheduleTodo } from "../api/day-planner.api";
import { askBeforePostpone } from "../composables/usePostponeQuestion";
import type { Postponed } from "../types/postpone";
import { addDays, formatDateForGermanDisplay, weekStart } from "../utils/date";
import DateField from "./DateField.vue";
import ModalDialog from "./ModalDialog.vue";

/** What moving needs to know; planner and calendar items both provide it. */
export type MoveTarget =
  | {
      type: "todo";
      todoId: number;
      title: string;
      timeOfDay: string | null;
      /** Its day and how often it was put off: a later day may ask first. */
      date?: string | null;
      postponed?: Postponed | null;
    }
  | {
      type: "habit";
      occurrenceId: number;
      title: string;
      moveUntil: string | null;
    };

const props = defineProps<{
  item: MoveTarget;
  today: string;
  /**
   * Only asks the day and hands it back (`chosen`); the caller writes. The
   * campaign board plans this way, after its own questions.
   */
  choose?: boolean;
  /** The dialog's title when it asks for more than one item ("3 Quests einplanen"). */
  heading?: string;
  /** Items from earlier days may come back to today in one tap. */
  offerToday?: boolean;
  returnFocus: () => HTMLElement | null;
}>();
const emit = defineEmits<{
  close: [];
  moved: [];
  chosen: [date: string];
  busy: [value: boolean];
}>();

const id = useId();
const busy = ref(false);
const errorMessage = ref<string | null>(null);
const chosenDate = ref("");
const confirmFixed = ref(false);
watch(busy, (value) => emit("busy", value));

const lastDate = computed(() =>
  props.item.type === "habit" ? props.item.moveUntil : null,
);
const isFixed = computed(
  () => props.item.type === "todo" && props.item.timeOfDay !== null,
);
const blockedByFixed = computed(() => isFixed.value && !confirmFixed.value);

function allowed(date: string): boolean {
  return (
    date >= props.today && (lastDate.value === null || date <= lastDate.value)
  );
}

const shortcuts = computed(() =>
  [
    ...(props.offerToday ? [{ label: "Heute", date: props.today }] : []),
    { label: "Morgen", date: addDays(props.today, 1) },
    { label: "Nächster Montag", date: addDays(weekStart(props.today), 7) },
  ].filter((shortcut) => allowed(shortcut.date)),
);

async function move(date: string): Promise<void> {
  if (busy.value || blockedByFixed.value || !allowed(date)) return;
  if (props.choose) {
    emit("chosen", date);
    return;
  }
  busy.value = true;
  errorMessage.value = null;
  try {
    if (props.item.type === "todo") {
      const { todoId, title, postponed } = props.item;
      const target = { kind: "todo" as const, targetId: todoId, title };
      const go = await askBeforePostpone(
        { ...target, date: props.item.date ?? null, postponed },
        date,
      );
      // Kept by the answer: the question did what was chosen.
      if (!go) {
        busy.value = false;
        emit("close");
        return;
      }
      await rescheduleTodo(todoId, date, confirmFixed.value);
    } else {
      await rescheduleOccurrence(props.item.occurrenceId, date);
    }
    emit("moved");
  } catch (error: unknown) {
    errorMessage.value =
      error instanceof Error
        ? error.message
        : "Der Eintrag konnte nicht verschoben werden.";
  } finally {
    busy.value = false;
  }
}

function close(): void {
  if (!busy.value) emit("close");
}
</script>

<template>
  <ModalDialog
    :title="heading ?? (choose ? 'Einplanen' : 'Verschieben')"
    :busy="busy"
    :return-focus="returnFocus"
    focus-selector="input[name='moveDate']"
    @close="close"
  >
    <form class="move-dialog" @submit.prevent="move(chosenDate)">
      <p class="move-dialog__title">{{ item.title }}</p>
      <p v-if="lastDate" class="move-dialog__hint">
        Möglich bis {{ formatDateForGermanDisplay(lastDate) }}.
      </p>

      <label v-if="isFixed" class="move-dialog__confirm">
        <input v-model="confirmFixed" type="checkbox" data-test="move-confirm" />
        Termin wirklich verschieben
      </label>

      <div v-if="shortcuts.length" class="move-dialog__shortcuts">
        <button
          v-for="shortcut in shortcuts"
          :key="shortcut.label"
          type="button"
          :disabled="busy || blockedByFixed"
          @click="move(shortcut.date)"
        >
          {{ shortcut.label }}
        </button>
      </div>

      <div class="field">
        <label :for="`${id}-date`">Tag wählen</label>
        <DateField
          :id="`${id}-date`"
          v-model="chosenDate"
          name="moveDate"
          :today="today"
          :min="today"
          :max="lastDate ?? undefined"
        />
      </div>

      <p v-if="errorMessage" class="move-dialog__error" role="alert">
        {{ errorMessage }}
      </p>

      <div class="move-dialog__actions">
        <button type="button" :disabled="busy" @click="close">Abbrechen</button>
        <button
          type="submit"
          :disabled="busy || blockedByFixed || !allowed(chosenDate)"
        >
          {{ choose ? "Einplanen" : "Verschieben" }}
        </button>
      </div>
    </form>
  </ModalDialog>
</template>

<style scoped>
.move-dialog {
  display: grid;
  gap: 0.875rem;
}

.move-dialog p {
  margin: 0;
}

.move-dialog__title {
  font-weight: 700;
}

.move-dialog__hint {
  color: var(--color-ink-muted);
  font-size: 0.875rem;
}

.move-dialog__confirm {
  display: flex;
  gap: 0.5rem;
  align-items: center;
}

.move-dialog__shortcuts,
.move-dialog__actions {
  display: flex;
  flex-wrap: wrap;
  gap: 0.5rem;
}

.move-dialog__actions {
  justify-content: flex-end;
}

.move-dialog__error {
  color: var(--color-danger);
}
</style>
