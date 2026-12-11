<script setup lang="ts">
import { computed, onMounted, onUnmounted, ref } from "vue";
import { getNudgeSettings, saveNudgeSettings } from "../api/nudges.api";
import { useLoader } from "../composables/useLoader";
import {
  reminderNative,
  type ReminderNativeStatus,
} from "../native/reminder-plugin";
import { hrefOf, SECTION_QUERY } from "../routes";
import type { NudgeSettings } from "../types/nudges";
import { reportSummary } from "../composables/useSettingSummary";

/**
 * Einstellungen › Benachrichtigungen in the Android app
 * (docs/native-notifications.md): whether the phone lets the app notify,
 * the way to allow it (Android's question, or its settings once blocked),
 * „Wecker und Erinnerungen“ for a Soll on the minute, what comes and where
 * each kind is switched, and the switch of the work-start reminder. The
 * browser keeps Web Push (`PushSettings`).
 */
const native = reminderNative();

type Permission =
  | { kind: "checking" }
  | { kind: "known"; status: ReminderNativeStatus }
  /** Android's question is open. */
  | { kind: "asking"; status: ReminderNativeStatus }
  | { kind: "unknown" };

const permission = ref<Permission>({ kind: "checking" });
const status = computed(() =>
  permission.value.kind === "known" || permission.value.kind === "asking"
    ? permission.value.status
    : null,
);
reportSummary("notifications", () =>
  status.value === null
    ? null
    : status.value.notifications === "granted"
      ? "An"
      : "Aus",
);

async function readStatus(): Promise<void> {
  if (!native || permission.value.kind === "asking") return;
  try {
    permission.value = { kind: "known", status: await native.getStatus() };
  } catch {
    permission.value = { kind: "unknown" };
  }
}

async function allow(): Promise<void> {
  if (!native || permission.value.kind !== "known") return;
  permission.value = { kind: "asking", status: permission.value.status };
  try {
    permission.value = {
      kind: "known",
      status: await native.requestNotificationPermission(),
    };
  } catch {
    permission.value = { kind: "checking" };
    await readStatus();
  }
}

/* Coming back from Android's settings: read again. */
function onVisibility(): void {
  if (document.visibilityState === "visible") void readStatus();
}
onMounted(() => {
  void readStatus();
  document.addEventListener("visibilitychange", onVisibility);
});
onUnmounted(() =>
  document.removeEventListener("visibilitychange", onVisibility),
);

/* The work-start reminder: its switch, stored with the work hours. */
const {
  data: settings,
  errorMessage: loadError,
  isLoading,
  reload,
} = useLoader<NudgeSettings | null>((signal) => getNudgeSettings(signal), {
  initial: null,
  fallbackError: "Die Einstellung konnte nicht geladen werden.",
});
const hasHours = computed(() => (settings.value?.workHours.length ?? 0) > 0);
const saving = ref(false);
const saveError = ref("");
async function toggleWorkStart(): Promise<void> {
  if (!settings.value || saving.value) return;
  saving.value = true;
  saveError.value = "";
  try {
    settings.value = await saveNudgeSettings({
      workStartReminder: !settings.value.workStartReminder,
    });
    void native?.refresh().catch(() => {});
  } catch (cause) {
    saveError.value =
      cause instanceof Error
        ? cause.message
        : "Die Einstellung konnte nicht gespeichert werden.";
  } finally {
    saving.value = false;
  }
}

const settingsHref = (section: string) =>
  `${hrefOf("settings")}?${SECTION_QUERY}=${section}`;
const challengeHref = `${hrefOf("dailies")}?${SECTION_QUERY}=challenge`;
</script>

<template>
  <div class="native-notifications">
    <div class="native-notifications__row">
      <span class="native-notifications__label">Auf diesem Handy</span>
      <span
        v-if="status?.notifications === 'granted'"
        class="native-notifications__state"
        data-test="native-granted"
        >Erlaubt</span
      >
      <button
        v-else-if="status?.notifications === 'prompt'"
        class="btn"
        type="button"
        data-test="native-allow"
        aria-label="Benachrichtigungen erlauben"
        :disabled="permission.kind === 'asking'"
        @click="allow"
      >
        Erlauben
      </button>
      <span
        v-else-if="status?.notifications === 'denied'"
        class="native-notifications__state"
        >Blockiert</span
      >
    </div>
    <p
      v-if="permission.kind === 'checking'"
      class="native-notifications__text"
      role="status"
    >
      Wird geprüft …
    </p>
    <p
      v-else-if="permission.kind === 'unknown'"
      class="native-notifications__text"
    >
      Das Handy hat gerade nicht geantwortet.
    </p>
    <p
      v-else-if="status?.notifications === 'prompt'"
      class="native-notifications__text"
    >
      Noch nicht erlaubt. Android fragt gleich selbst nach.
    </p>

    <div
      v-if="status?.notifications === 'denied'"
      class="native-notifications__hint"
      data-test="native-blocked"
    >
      <p>
        Android blockiert Benachrichtigungen für diese App. So erlaubst du sie
        wieder: das App-Symbol lange drücken, „App-Info“ › „Benachrichtigungen“
        einschalten.
      </p>
      <button
        class="btn btn--ground"
        type="button"
        @click="native?.openNotificationSettings()"
      >
        Android-Einstellungen öffnen
      </button>
    </div>

    <div
      v-if="status?.notifications === 'granted' && !status.exactAlarms"
      class="native-notifications__hint"
      data-test="native-exact"
    >
      <p>
        Damit die Meldung zum Soll auf die Minute kommt, braucht die App „Wecker
        und Erinnerungen“. Ohne kommt sie oft ein paar Minuten später.
      </p>
      <button
        class="btn btn--ground"
        type="button"
        @click="native?.openExactAlarmSettings()"
      >
        Wecker und Erinnerungen erlauben
      </button>
    </div>

    <h3 class="native-notifications__heading">Was kommt</h3>
    <ul class="native-notifications__kinds">
      <li>
        <strong>Soll erreicht.</strong>
        Sobald die laufende Stoppuhr ihr Soll erreicht; sie läuft weiter.
      </li>
      <li>
        <strong>Das Beste des Tages.</strong>
        Eine Stunde nach seiner Kartenzeit, solange der Tag keine Zeile hat.
        <a :href="settingsHref('das-beste')">Unter „Das Beste“ abschaltbar.</a>
      </li>
      <li>
        <strong>Monats-Challenge.</strong>
        Zu ihrer Erinnerungszeit, solange der Lauf von heute offen ist.
        <a :href="challengeHref">Die Zeit stellst du in den Dailies ein.</a>
      </li>
      <li>
        <strong>Arbeitsziel erreicht.</strong>
        Sobald die gemessene Zeit des Tages dein Arbeitsziel erreicht, höchstens
        einmal am Tag.
        <a :href="settingsHref('feiern')">Unter „Feiern“ abschaltbar.</a>
      </li>
    </ul>

    <div class="native-notifications__row">
      <span id="work-start-label" class="native-notifications__label">
        Arbeitsbeginn ohne Stoppuhr
      </span>
      <button
        class="switch"
        type="button"
        role="switch"
        data-test="work-start-toggle"
        aria-labelledby="work-start-label"
        aria-describedby="work-start-text"
        :aria-checked="settings?.workStartReminder ?? true"
        :disabled="!settings || saving"
        @click="toggleWorkStart"
      >
        <span class="switch__track" aria-hidden="true">
          <span class="switch__thumb" />
        </span>
      </button>
    </div>
    <p id="work-start-text" class="native-notifications__text">
      15 Minuten nach Beginn deiner Arbeitszeit, wenn noch nichts gemessen ist:
      Schon dran und nur die Stoppuhr vergessen? Höchstens einmal am Tag, nicht
      an freien Tagen.
      <a v-if="settings && !hasHours" :href="settingsHref('arbeitszeit')"
        >Braucht eine Arbeitszeit, die legst du unter „Planen und Ziele“
        fest.</a
      >
    </p>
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
.native-notifications {
  display: grid;
  gap: var(--space-2);
  justify-items: start;
}

.native-notifications p {
  margin: 0;
}

.native-notifications__row {
  display: flex;
  gap: var(--space-3);
  align-items: center;
  justify-content: space-between;
  justify-self: stretch;
  min-height: var(--tap);
}

.native-notifications__label {
  font-weight: 700;
}

.native-notifications__state {
  color: var(--color-ink-muted);
  font-weight: 700;
}

.native-notifications__text,
.native-notifications__kinds {
  max-width: 65ch;
  color: var(--color-ink-muted);
  text-wrap: pretty;
}

.native-notifications__hint {
  display: grid;
  gap: var(--space-2);
  justify-items: start;
  padding: var(--space-3) var(--space-4);
  border-radius: var(--radius-control);
  background: var(--color-ground);
}

.native-notifications__heading {
  margin: var(--space-3) 0 0;
  font-size: 1rem;
  font-weight: 800;
}

.native-notifications__kinds {
  display: grid;
  gap: var(--space-2);
  margin: 0;
  padding-left: 1.25rem;
}

.native-notifications__kinds strong {
  color: var(--color-ink);
}
</style>
