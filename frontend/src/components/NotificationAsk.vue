<script lang="ts">
/** Set once the question was answered on this phone. */
export const ASKED_KEY = "notification-ask-answered";
</script>

<script setup lang="ts">
import { onMounted, ref } from "vue";
import { reminderNative } from "../native/reminder-plugin";

/**
 * The question on Heute when the Android app starts for the first time
 * (docs/native-notifications.md): may the app send notifications? Asked
 * once per phone. „Erlauben“ hands over to Android's own question; „Nicht
 * jetzt“ is respected, and Einstellungen › Benachrichtigungen offers it
 * again. Nothing shows in a browser, once it is allowed, or once answered.
 */

type Ask =
  /** Not on Android, already allowed, answered before, or not known yet. */
  | { kind: "hidden" }
  | { kind: "offered" }
  /** Android's own question is open. */
  | { kind: "asking" };

const native = reminderNative();
const ask = ref<Ask>({ kind: "hidden" });

function answered(): boolean {
  try {
    return localStorage.getItem(ASKED_KEY) === "1";
  } catch {
    return false;
  }
}

function remember(): void {
  try {
    localStorage.setItem(ASKED_KEY, "1");
  } catch {
    // Without storage it asks again next time; nothing else depends on it.
  }
}

onMounted(async () => {
  if (!native || answered()) return;
  try {
    const status = await native.getStatus();
    if (status.notifications === "prompt") ask.value = { kind: "offered" };
  } catch {
    // The phone did not answer: ask another time.
  }
});

async function allow(): Promise<void> {
  if (!native || ask.value.kind !== "offered") return;
  ask.value = { kind: "asking" };
  remember();
  try {
    await native.requestNotificationPermission();
  } catch {
    // Einstellungen offer it again.
  }
  ask.value = { kind: "hidden" };
}

function later(): void {
  remember();
  ask.value = { kind: "hidden" };
}
</script>

<template>
  <section
    v-if="ask.kind !== 'hidden'"
    class="notification-ask card"
    aria-labelledby="notification-ask-title"
    data-test="notification-ask"
  >
    <h2 id="notification-ask-title" class="notification-ask__title">
      Darf die App dich erinnern?
    </h2>
    <p class="notification-ask__text">
      Wenn die Stoppuhr ihr Soll erreicht, abends ans Beste des Tages, an deine
      Monats-Challenge und kurz nach Beginn deiner Arbeitszeit, falls noch
      nichts läuft. Jede Art kannst du in den Einstellungen abschalten.
    </p>
    <div class="notification-ask__actions">
      <button
        class="btn"
        type="button"
        :disabled="ask.kind === 'asking'"
        @click="allow"
      >
        Erlauben
      </button>
      <button
        class="btn btn--quiet"
        type="button"
        :disabled="ask.kind === 'asking'"
        @click="later"
      >
        Nicht jetzt
      </button>
    </div>
  </section>
</template>

<style scoped>
.notification-ask {
  display: grid;
  gap: var(--space-2);
  margin-bottom: var(--space-4);
  padding: var(--space-4) var(--space-5);
}

.notification-ask__title {
  margin: 0;
  font-size: 1.0625rem;
  font-weight: 800;
  line-height: 1.3;
  text-wrap: balance;
}

.notification-ask__text {
  max-width: 60ch;
  margin: 0;
  color: var(--color-ink-muted);
  text-wrap: pretty;
}

.notification-ask__actions {
  display: flex;
  flex-wrap: wrap;
  gap: var(--space-2);
  margin-top: var(--space-1);
}
</style>
