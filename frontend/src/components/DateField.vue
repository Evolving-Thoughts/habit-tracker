<script setup lang="ts">
import { computed, nextTick, ref, useId, watch } from "vue";
import { usePopover } from "../composables/usePopover";
import AppIcon from "./AppIcon.vue";
import DateCalendar from "./DateCalendar.vue";
import { getCurrentDateInTimeZone } from "../utils/date";
import {
  FIELD_FORMAT,
  dateRefusal,
  formatDate,
  isWholeDate,
  parseDate,
} from "../utils/field-format";

/**
 * A date in the app's language (DESIGN.md › Datumsfeld): typed as
 * "TT.MM.JJJJ" (also "1.12.", "1.12.26", "heute", "morgen") or picked from
 * a month under the field. The value is "YYYY-MM-DD" or "". A whole date is
 * taken while typing; the rest when the field is left or Enter is pressed.
 * Something unreadable stays as typed, says why, and leaves the value as it
 * was. The month offers only days within `min` and `max`. Arrow down opens
 * the month with the focus on the day.
 */
const props = withDefaults(
  defineProps<{
    id?: string;
    name?: string;
    min?: string;
    max?: string;
    disabled?: boolean;
    required?: boolean;
    placeholder?: string;
    ariaLabel?: string;
    ariaDescribedby?: string;
    ariaInvalid?: boolean;
    /** Today in Berlin, unless a view knows it from the server. */
    today?: string;
  }>(),
  { today: () => getCurrentDateInTimeZone() },
);
const model = defineModel<string>({ required: true });

const popoverId = useId();
const errorId = useId();
const root = ref<HTMLElement | null>(null);
const input = ref<HTMLInputElement | null>(null);
const popover = ref<HTMLElement | null>(null);
const calendar = ref<InstanceType<typeof DateCalendar> | null>(null);
/* A day picked by touch leaves the focus off the field: no keyboard pops up. */
let refocus = true;
const { open, above, shift, show, close } = usePopover(root, popover, () => {
  if (refocus) input.value?.focus();
  refocus = true;
});

const shown = (value: string) => (value ? formatDate(value) : "");
const text = ref(shown(model.value));
const error = ref<string | null>(null);
/* A value from outside (a chip, a reset) shows as it is. */
watch(model, (value) => {
  if (parseDate(text.value, props.today) === value) return;
  text.value = shown(value);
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
  text.value = shown(value);
  await nextTick();
  if (model.value !== value) text.value = shown(model.value);
}

function onInput(event: Event): void {
  text.value = (event.target as HTMLInputElement).value;
  error.value = null;
  if (!isWholeDate(text.value)) return;
  const value = parseDate(text.value, props.today);
  if (value) take(value);
}

/**
 * The field is left or Enter pressed: what is typed counts now. A day
 * outside `min`/`max` is taken (the form decides, as with any field) and
 * the field says the limit.
 */
function commit(): void {
  const value = parseDate(text.value, props.today);
  error.value = dateRefusal(value, props.min, props.max);
  if (value === null) return;
  void settle(value);
}

function pick(date: string, byTouch = false): void {
  void settle(date);
  error.value = null;
  refocus = !byTouch;
  close();
}

async function openCalendar(focusDay: boolean): Promise<void> {
  if (props.disabled) return;
  await show();
  if (focusDay) calendar.value?.focusDay();
}

function toggle(): void {
  if (open.value) close();
  else void openCalendar(false);
}

function onKeydown(event: KeyboardEvent): void {
  if (event.key === "ArrowDown") {
    event.preventDefault();
    commit();
    void openCalendar(true);
  } else if (event.key === "Enter") {
    // Enter takes the typed date; with nothing to correct the form goes on.
    commit();
    if (error.value) event.preventDefault();
  } else if (event.key === "Escape" && open.value) {
    event.preventDefault();
    event.stopPropagation();
    close();
  }
}

function onPopoverKeydown(event: KeyboardEvent): void {
  if (event.key !== "Escape") return;
  // The month closes first; only a second Escape closes the dialog.
  event.preventDefault();
  event.stopPropagation();
  close();
}

/* Leaving the field and its month (Tab, a tap elsewhere) closes the month. */
function onFocusOut(event: FocusEvent): void {
  const next = event.relatedTarget;
  if (next instanceof Node && root.value?.contains(next)) return;
  open.value = false;
}
</script>

<template>
  <div ref="root" class="picker" @focusout="onFocusOut">
    <input
      :id="id"
      ref="input"
      class="input picker__input"
      type="text"
      role="combobox"
      autocomplete="off"
      aria-haspopup="dialog"
      :aria-expanded="open"
      :aria-controls="popoverId"
      :aria-label="ariaLabel"
      :aria-describedby="describedBy"
      :aria-invalid="ariaInvalid || !!error || undefined"
      :name="name"
      :value="text"
      :placeholder="placeholder ?? FIELD_FORMAT.datePattern"
      :disabled="disabled"
      :required="required"
      @input="onInput"
      @change="commit"
      @click="openCalendar(false)"
      @keydown="onKeydown"
    />
    <!-- A pointer's way to the month; keys open it with arrow down. -->
    <button
      class="picker__toggle"
      type="button"
      tabindex="-1"
      :aria-label="open ? 'Kalender schließen' : 'Kalender öffnen'"
      :disabled="disabled"
      @mousedown.prevent
      @click="toggle"
    >
      <AppIcon name="calendar" />
    </button>
    <div
      v-if="open"
      :id="popoverId"
      ref="popover"
      class="picker__popover"
      :class="{ 'picker__popover--above': above }"
      :style="{ '--shift': `${shift}px` }"
      role="dialog"
      aria-label="Datum wählen"
      @mousedown.prevent
      @keydown="onPopoverKeydown"
    >
      <DateCalendar
        ref="calendar"
        :model-value="model"
        :today="today"
        :min="min"
        :max="max"
        @pick="pick"
      />
    </div>
    <p v-if="error" :id="errorId" class="picker__error" role="alert">
      {{ error }}
    </p>
  </div>
</template>

<style src="./picker.css" scoped></style>
