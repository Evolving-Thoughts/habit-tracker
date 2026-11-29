<script setup lang="ts">
import { computed, onMounted, ref } from "vue";
import { getNudgeSettings, saveNudgeSettings } from "../api/nudges.api";
import { useFocusBlock } from "../composables/useFocusBlock";
import { useLoader } from "../composables/useLoader";
import { nudgeNative } from "../native/nudge-plugin";
import type { Weekday } from "../types/habit";
import type { NudgeSettings, WorkHoursRange } from "../types/nudges";
import { WEEKDAY_OPTIONS } from "../utils/habit";

/**
 * Einstellungen › Erinnerungen bei Ablenkung (docs/nudges.md): the
 * Arbeitszeiten, one range per weekday, and the switch. Setting work hours
 * switches the nudges on. Stored on the server; only the Android app with
 * the Fokus-Sperre set up nudges, so in the app the section also says what
 * the phone still lacks.
 */
const {
  data: settings,
  isLoading,
  errorMessage: loadError,
  reload,
} = useLoader<NudgeSettings | null>((signal) => getNudgeSettings(signal), {
  initial: null,
  fallbackError: "Die Arbeitszeiten konnten nicht geladen werden.",
});

const DEFAULT_RANGE = { from: "09:00", to: "17:00" };
const SHORT: Record<Weekday, string> = {
  monday: "Mo",
  tuesday: "Di",
  wednesday: "Mi",
  thursday: "Do",
  friday: "Fr",
  saturday: "Sa",
  sunday: "So",
};

/** What the fields show: the stored hours, or what was typed since. */
const draft = ref<Partial<Record<Weekday, { from: string; to: string }>>>({});
const rangeOf = (day: Weekday) =>
  draft.value[day] ??
  settings.value?.workHours.find((range) => range.weekday === day) ??
  null;
const checked = (day: Weekday) =>
  settings.value?.workHours.some((range) => range.weekday === day) ?? false;
const wrongOrder = (day: Weekday) => {
  const range = rangeOf(day);
  return !!range && checked(day) && range.from >= range.to;
};
const hasHours = computed(() => (settings.value?.workHours.length ?? 0) > 0);

const busy = ref(false);
const saved = ref("");
const saveError = ref("");
let revision = 0;
async function save(
  change: Partial<Pick<NudgeSettings, "workHours" | "enabled">>,
): Promise<void> {
  const current = ++revision;
  busy.value = true;
  saved.value = "";
  saveError.value = "";
  try {
    const result = await saveNudgeSettings(change);
    if (current !== revision) return;
    settings.value = result;
    // A field shows the stored range again, unless it differs (typed since).
    draft.value = Object.fromEntries(
      Object.entries(draft.value).filter(([day, range]) => {
        const stored = result.workHours.find((item) => item.weekday === day);
        return stored && (stored.from !== range.from || stored.to !== range.to);
      }),
    );
    saved.value = "Gespeichert.";
  } catch (cause) {
    if (current !== revision) return;
    saveError.value =
      cause instanceof Error
        ? cause.message
        : "Die Einstellung konnte nicht gespeichert werden.";
  } finally {
    if (current === revision) busy.value = false;
  }
}

/** The stored days with `day` set to `range`; null when it ends before it starts. */
function hoursWith(
  day: Weekday,
  range: { from: string; to: string } | null,
): WorkHoursRange[] | null {
  const result: WorkHoursRange[] = [];
  for (const option of WEEKDAY_OPTIONS) {
    const shown =
      option.value === day
        ? range
        : (settings.value?.workHours.find(
            (stored) => stored.weekday === option.value,
          ) ?? null);
    if (!shown) continue;
    if (shown.from >= shown.to) return null;
    result.push({ weekday: option.value, ...shown });
  }
  return result;
}

function toggle(day: Weekday): void {
  if (checked(day)) {
    // The other days as stored: a half-typed range elsewhere waits.
    void save({
      workHours: (settings.value?.workHours ?? []).filter(
        (range) => range.weekday !== day,
      ),
    });
    return;
  }
  // A new day starts with the hours of the day before it, else 09:00–17:00.
  const earlier = [...(settings.value?.workHours ?? [])]
    .reverse()
    .find(
      (range) =>
        WEEKDAY_OPTIONS.findIndex((option) => option.value === range.weekday) <
        WEEKDAY_OPTIONS.findIndex((option) => option.value === day),
    );
  const first = settings.value?.workHours[0];
  const source = earlier ?? first ?? DEFAULT_RANGE;
  void save({
    workHours: [
      ...(settings.value?.workHours ?? []),
      { weekday: day, from: source.from, to: source.to },
    ],
  });
}

function onTime(day: Weekday, edge: "from" | "to", event: Event): void {
  const value = (event.target as HTMLInputElement).value;
  const current = rangeOf(day);
  if (!current) return;
  const next = { ...current, [edge]: value };
  draft.value = { ...draft.value, [day]: next };
  // An emptied or half-typed field waits; only whole times in order are saved.
  if (!/^\d{2}:\d{2}$/.test(next.from) || !/^\d{2}:\d{2}$/.test(next.to))
    return;
  const hours = hoursWith(day, next);
  if (hours) void save({ workHours: hours });
}

/* The phone: what it still needs before a nudge can come. */
const focus = useFocusBlock();
const nudges = nudgeNative();
const accessibilityOff = computed(
  () => !!focus?.native && focus.device.value?.accessibilityEnabled === false,
);
const notificationsGranted = ref<boolean | null>(null);
async function readNotifications(): Promise<void> {
  if (!nudges) return;
  try {
    notificationsGranted.value = (
      await nudges.getStatus()
    ).notificationsGranted;
  } catch {
    notificationsGranted.value = null;
  }
}
async function allowNotifications(): Promise<void> {
  if (!nudges) return;
  try {
    notificationsGranted.value = (
      await nudges.requestNotificationPermission()
    ).granted;
  } catch {
    await readNotifications();
  }
}
onMounted(readNotifications);
</script>

<template>
  <div class="nudge-settings">
    <p class="nudge-settings__text">
      Bist du während deiner Arbeitszeit eine Weile in ablenkenden Apps,
      erinnert dich das Handy an deine Fokus-Quest: zuerst freundlich, dann mit
      „Nur 5 Minuten?“ und der Fokus-Sperre. Wie lange vorher Pause ist, hängt
      davon ab, wie viel du heute schon gearbeitet hast.
    </p>

    <fieldset class="nudge-settings__days" :disabled="!settings">
      <legend class="nudge-settings__legend">Arbeitszeiten</legend>
      <ul class="nudge-settings__list">
        <li
          v-for="option in WEEKDAY_OPTIONS"
          :key="option.value"
          class="nudge-settings__day"
        >
          <label class="nudge-settings__toggle">
            <input
              type="checkbox"
              :name="`workday-${option.value}`"
              :checked="checked(option.value)"
              :disabled="busy"
              @change="toggle(option.value)"
            />
            <span aria-hidden="true">{{ SHORT[option.value] }}</span>
            <span class="visually-hidden">{{ option.label }}</span>
          </label>
          <span v-if="checked(option.value)" class="nudge-settings__range">
            <input
              type="time"
              step="60"
              required
              :name="`workday-${option.value}-from`"
              :aria-label="`${option.label} ab`"
              :value="rangeOf(option.value)?.from"
              @change="onTime(option.value, 'from', $event)"
            />
            <span aria-hidden="true">–</span>
            <input
              type="time"
              step="60"
              required
              :name="`workday-${option.value}-to`"
              :aria-label="`${option.label} bis`"
              :aria-invalid="wrongOrder(option.value) || undefined"
              :value="rangeOf(option.value)?.to"
              @change="onTime(option.value, 'to', $event)"
            />
          </span>
          <span v-else class="nudge-settings__free">frei</span>
          <p
            v-if="wrongOrder(option.value)"
            class="form-error nudge-settings__order"
            role="alert"
          >
            Das Ende liegt vor dem Beginn.
          </p>
        </li>
      </ul>
    </fieldset>

    <div v-if="hasHours" class="nudge-settings__row">
      <span id="nudge-enabled-label" class="nudge-settings__label">
        Erinnerungen bei Ablenkung
      </span>
      <button
        class="switch"
        type="button"
        role="switch"
        aria-labelledby="nudge-enabled-label"
        aria-describedby="nudge-enabled-text"
        :aria-checked="settings?.enabled ?? true"
        :disabled="!settings || busy"
        @click="save({ enabled: !settings?.enabled })"
      >
        <span class="switch__track" aria-hidden="true">
          <span class="switch__thumb" />
        </span>
      </button>
    </div>
    <p id="nudge-enabled-text" class="nudge-settings__text">
      {{
        hasHours
          ? "Nur innerhalb der Arbeitszeiten."
          : "Sobald du Arbeitszeiten einträgst, sind die Erinnerungen an."
      }}
      Das klappt auf dem Android-Handy, wenn dort die Fokus-Sperre eingerichtet
      ist, und zählt nur Apps, keine Websites. Welche Apps du nutzt, bleibt auf
      dem Handy.
    </p>

    <div
      v-if="accessibilityOff || notificationsGranted === false"
      class="nudge-settings__device"
      data-test="nudge-device"
    >
      <p v-if="accessibilityOff" class="nudge-settings__text">
        Die Bedienungshilfe der Fokus-Sperre ist auf diesem Handy noch aus.
      </p>
      <button
        v-if="accessibilityOff"
        class="btn btn--ground"
        type="button"
        @click="focus?.openAccessibilitySettings()"
      >
        Bedienungshilfe einschalten
      </button>
      <p v-if="notificationsGranted === false" class="nudge-settings__text">
        Benachrichtigungen sind für die App noch nicht erlaubt.
      </p>
      <button
        v-if="notificationsGranted === false"
        class="btn btn--ground"
        type="button"
        @click="allowNotifications"
      >
        Benachrichtigungen erlauben
      </button>
    </div>

    <p class="nudge-settings__saved" role="status">{{ saved }}</p>
    <p v-if="saveError || loadError" class="form-error" role="alert">
      {{ saveError || loadError }}
    </p>
    <button
      v-if="loadError && !isLoading"
      class="btn btn--quiet"
      type="button"
      @click="reload()"
    >
      Erneut versuchen
    </button>
  </div>
</template>

<style scoped>
.nudge-settings {
  display: grid;
  gap: var(--space-2);
}

.nudge-settings p {
  margin: 0;
}

.nudge-settings__text {
  max-width: 65ch;
  color: var(--color-ink-muted);
  text-wrap: pretty;
}

.nudge-settings__days {
  min-width: 0;
  margin: var(--space-2) 0 0;
  padding: 0;
  border: 0;
}

.nudge-settings__legend {
  margin-bottom: var(--space-2);
  padding: 0;
  color: var(--color-ink-muted);
  font-size: 0.875rem;
  font-weight: 700;
}

.nudge-settings__list {
  display: grid;
  margin: 0;
  padding: 0;
  list-style: none;
}

.nudge-settings__day {
  display: flex;
  flex-wrap: wrap;
  gap: var(--space-1) var(--space-3);
  align-items: center;
  min-height: calc(var(--tap) + var(--space-2));
  border-bottom: 1px solid var(--color-line);
}

.nudge-settings__day:last-child {
  border-bottom: 0;
}

/* The weekday as a chip that holds its checkbox, like a Daily's weekdays. */
.nudge-settings__toggle {
  display: inline-flex;
  flex: none;
  gap: var(--space-2);
  align-items: center;
  min-width: 4.75rem;
  min-height: var(--tap);
  padding: 0 var(--space-3);
  border: 1.5px solid var(--color-line);
  border-radius: var(--radius-pill);
  color: var(--color-ink-muted);
  font-weight: 700;
  cursor: pointer;
}

.nudge-settings__toggle:has(input:checked) {
  border-color: var(--color-ink);
  color: var(--color-ink);
}

.nudge-settings__toggle input {
  width: 1.125rem;
  height: 1.125rem;
  margin: 0;
}

.nudge-settings__range {
  display: inline-flex;
  gap: var(--space-2);
  align-items: center;
  color: var(--color-ink-muted);
}

.nudge-settings__range input {
  width: 6.5rem;
  min-height: var(--tap);
  padding: 0 var(--space-2);
  border: 1.5px solid var(--color-line-strong);
  border-radius: var(--radius-control);
  background: var(--color-surface);
  color: var(--color-ink);
  font: inherit;
  font-variant-numeric: tabular-nums;
}

.nudge-settings__range input[aria-invalid="true"] {
  border-color: var(--color-danger);
}

.nudge-settings__free {
  color: var(--color-ink-muted);
}

.nudge-settings__order {
  flex-basis: 100%;
  padding-bottom: var(--space-2);
}

.nudge-settings__row {
  display: flex;
  gap: var(--space-3);
  align-items: center;
  justify-content: space-between;
  min-height: var(--tap);
  margin-top: var(--space-2);
}

.nudge-settings__label {
  font-weight: 700;
}

.nudge-settings__device {
  display: grid;
  justify-items: start;
  gap: var(--space-2);
  margin-top: var(--space-2);
}

.nudge-settings__saved {
  min-height: 1.25rem;
  color: var(--color-ink-muted);
  font-size: 0.875rem;
  font-weight: 700;
}
</style>
