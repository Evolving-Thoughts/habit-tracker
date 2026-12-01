<script setup lang="ts">
import { computed, nextTick, ref, useId, watch } from "vue";
import { usePopover } from "../composables/usePopover";
import AppIcon from "./AppIcon.vue";
import { getCurrentTimeInTimeZone } from "../utils/date";
import {
  FIELD_FORMAT,
  formatTime,
  isWholeTime,
  nearestStep,
  parseTime,
  timeSteps,
} from "../utils/field-format";

/**
 * A time of day in 24 hours (DESIGN.md › Uhrzeitfeld): typed as "13:30"
 * (also "1330", "9" for 09:00, "9.30") or picked from the quarter hours in
 * a list under the field (WAI-ARIA combobox with a listbox). The value is
 * "HH:MM" or "". A whole time is taken while typing; the rest when the
 * field is left or Enter is pressed. Something unreadable stays as typed,
 * says why, and leaves the value as it was. A setting that saves on its own
 * listens to `commit` instead: it comes only when the time is settled
 * (left, Enter, picked), never for a half-typed one such as "1:00" on the
 * way to "19:00".
 */
const props = defineProps<{
  id?: string;
  name?: string;
  disabled?: boolean;
  required?: boolean;
  placeholder?: string;
  ariaLabel?: string;
  ariaDescribedby?: string;
  ariaInvalid?: boolean;
  /** Without the clock icon, for rows of narrow fields; a tap opens the list. */
  compact?: boolean;
}>();
const model = defineModel<string>({ required: true });
const emit = defineEmits<{ commit: [value: string] }>();

const listId = useId();
const errorId = useId();
const root = ref<HTMLElement | null>(null);
const list = ref<HTMLElement | null>(null);
/* The list goes on Escape, on leaving the field and on a press outside it. */
const { open, above, shift, show, close, listeners } = usePopover(root, list);
const steps = timeSteps();
const active = ref(0);
const optionId = (index: number) => `${listId}-${index}`;

const text = ref(formatTime(model.value));
const error = ref<string | null>(null);
/* A value from outside (a reset, another device's save) shows as it is. */
watch(model, (value) => {
  if (parseTime(text.value) === value) return;
  text.value = formatTime(value);
  error.value = null;
});

const describedBy = computed(
  () =>
    [props.ariaDescribedby, error.value ? errorId : null]
      .filter(Boolean)
      .join(" ") || undefined,
);

function take(value: string): void {
  if (value !== model.value) model.value = value;
}

/** Takes the value; if the form does not keep it, shows what is kept. */
async function settle(value: string): Promise<void> {
  take(value);
  emit("commit", value);
  text.value = formatTime(value);
  await nextTick();
  if (model.value !== value) text.value = formatTime(model.value);
}

/** The step the list starts on: the typed time, the value, or now. */
function startStep(): number {
  const typed = parseTime(text.value);
  return nearestStep(typed || model.value || getCurrentTimeInTimeZone());
}

async function scrollActive(): Promise<void> {
  await nextTick();
  document
    .getElementById(optionId(active.value))
    ?.scrollIntoView?.({ block: "nearest" });
}

async function openList(): Promise<void> {
  if (props.disabled) return;
  if (!open.value) active.value = startStep();
  await show();
  await scrollActive();
}

function onInput(event: Event): void {
  text.value = (event.target as HTMLInputElement).value;
  error.value = null;
  const value = parseTime(text.value);
  if (value && open.value) {
    active.value = nearestStep(value);
    void scrollActive();
  }
  if (value && isWholeTime(text.value)) take(value);
}

/** The field is left or Enter pressed: what is typed counts now. */
function commit(): void {
  const value = parseTime(text.value);
  if (value === null) {
    error.value = FIELD_FORMAT.timeError;
    return;
  }
  error.value = null;
  void settle(value);
}

function pick(index: number): void {
  const value = steps[index];
  if (!value) return;
  void settle(value);
  error.value = null;
  close();
}

function move(step: number): void {
  if (!open.value) {
    void openList();
    return;
  }
  active.value = Math.min(steps.length - 1, Math.max(0, active.value + step));
  void scrollActive();
}

function onKeydown(event: KeyboardEvent): void {
  const moves: Record<string, number> = {
    ArrowDown: 1,
    ArrowUp: -1,
    PageDown: 4,
    PageUp: -4,
  };
  const step = moves[event.key];
  if (step !== undefined && (open.value || Math.abs(step) === 1)) {
    event.preventDefault();
    move(step);
  } else if (event.key === "Enter") {
    if (open.value) {
      // Enter picks in the list; with the list closed it goes to the form.
      event.preventDefault();
      pick(active.value);
      return;
    }
    commit();
    if (error.value) event.preventDefault();
  }
}

function toggle(): void {
  if (open.value) close();
  else void openList();
}

</script>

<template>
  <div
    ref="root"
    class="picker"
    :class="{ 'picker--compact': compact }"
    v-on="listeners"
  >
    <input
      :id="id"
      class="input picker__input"
      type="text"
      role="combobox"
      inputmode="decimal"
      autocomplete="off"
      aria-autocomplete="none"
      :aria-expanded="open"
      :aria-controls="listId"
      :aria-activedescendant="open ? optionId(active) : undefined"
      :aria-label="ariaLabel"
      :aria-describedby="describedBy"
      :aria-invalid="ariaInvalid || !!error || undefined"
      :name="name"
      :value="text"
      :placeholder="placeholder ?? FIELD_FORMAT.timePattern"
      :disabled="disabled"
      :required="required"
      @input="onInput"
      @change="commit"
      @click="openList"
      @keydown="onKeydown"
    />
    <!-- A pointer's way to the list; keys use the arrows instead. -->
    <button
      v-if="!compact"
      class="picker__toggle"
      type="button"
      tabindex="-1"
      :aria-label="open ? 'Uhrzeiten schließen' : 'Uhrzeiten öffnen'"
      :disabled="disabled"
      @mousedown.prevent
      @click="toggle"
    >
      <AppIcon name="clock" />
    </button>
    <ul
      v-show="open"
      :id="listId"
      ref="list"
      class="picker__popover picker__list"
      :class="{ 'picker__popover--above': above }"
      :style="{ '--shift': `${shift}px` }"
      role="listbox"
      aria-label="Uhrzeiten"
      @mousedown.prevent
    >
      <template v-if="open">
        <li
          v-for="(step, index) in steps"
          :id="optionId(index)"
          :key="step"
          class="picker__option"
          :class="{ 'picker__option--active': index === active }"
          role="option"
          :aria-selected="step === model"
          @click="pick(index)"
          @mousemove="active = index"
        >
          {{ formatTime(step) }}
          <AppIcon v-if="step === model" name="check" />
        </li>
      </template>
    </ul>
    <p v-if="error" :id="errorId" class="picker__error" role="alert">
      {{ error }}
    </p>
  </div>
</template>

<style src="./picker.css" scoped></style>
