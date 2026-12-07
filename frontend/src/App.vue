<script setup lang="ts">
import { nextTick, onMounted, onUnmounted, ref, watch } from "vue";
import { RouterView, useRoute, useRouter } from "vue-router";
import AppNavigation from "./components/AppNavigation.vue";
import AppShortcuts from "./components/AppShortcuts.vue";
import ConnectionNotice from "./components/ConnectionNotice.vue";
import DayOffQuestion from "./components/DayOffQuestion.vue";
import HeldSeriesQuestion from "./components/HeldSeriesQuestion.vue";
import PostponeQuestion from "./components/PostponeQuestion.vue";
import TicksProvider from "./components/TicksProvider.vue";
import CelebrationProvider from "./components/CelebrationProvider.vue";
import HintsProvider from "./components/HintsProvider.vue";
import TimerProvider from "./components/TimerProvider.vue";
import AuthView from "./views/AuthView.vue";
import { useBackButton } from "./composables/useBackButton";
import { startNativeReminders } from "./composables/native-reminders";
import { reminderNative } from "./native/reminder-plugin";
import { startNativeWidgets } from "./composables/native-widgets";
import { widgetNative } from "./native/widget-plugin";
import { startNativeWake } from "./composables/native-wake";
import { wakeNative } from "./native/wake-plugin";
import { registerWakeToken } from "./api/wake.api";
import { getMe, logout } from "./api/auth.api";
import type { User } from "./api/auth.api";
import type { AuthLink } from "./router";

const router = useRouter();
const route = useRoute();
// Android's Back: closes what is open, then goes back (docs/android-test.md).
useBackButton(router);
const user = ref<User | null>(null);
const loading = ref(true);
/** Boot failure: null detail means the server could not be reached at all. */
const error = ref<{ detail: string | null } | null>(null);
function bootError(
  cause: unknown,
  fallback: string,
): { detail: string | null } {
  // fetch() rejects with a TypeError ("Failed to fetch") when offline.
  if (cause instanceof TypeError) return { detail: null };
  return { detail: cause instanceof Error ? cause.message : fallback };
}
const authViewKey = ref(0);
const link = ref<AuthLink | undefined>();
// An email link lands on its own route; take the token and leave the route,
// so the token is gone from the address bar and the history.
watch(
  () => route.meta.authLink && String(route.params.token),
  (token) => {
    if (!token || !route.meta.authLink) return;
    authViewKey.value += 1;
    link.value = { kind: route.meta.authLink, token };
    void router.replace({ name: "today" });
  },
  { immediate: true },
);
/*
 * The phone's reminders (docs/native-notifications.md) follow the person
 * signed in. Signing out (or the session ending) makes the phone forget;
 * a boot without an answer from the server does not.
 */
const reminders = reminderNative();
let stopReminders: (() => void) | null = null;
watch(
  () => user.value?.id ?? null,
  (id, before) => {
    if (!reminders) return;
    stopReminders?.();
    stopReminders = null;
    if (id) stopReminders = startNativeReminders(reminders, id, router);
    else if (before) void reminders.configure(null).catch(() => {});
  },
);
/*
 * The home-screen widgets (docs/widgets.md) follow the person signed in the
 * same way: signing out empties their copy and their queue.
 */
const widgets = widgetNative();
let stopWidgets: (() => void) | null = null;
watch(
  () => user.value?.id ?? null,
  (id, before) => {
    if (!widgets) return;
    stopWidgets?.();
    stopWidgets = null;
    if (id) stopWidgets = startNativeWidgets(widgets, id, router);
    else if (before) void widgets.configure(null).catch(() => {});
  },
);
/*
 * Waking the phone when data changes elsewhere (docs/phone-wake.md): the
 * server learns this phone's token while someone is signed in; signing out
 * ends the session and the token with it.
 */
const wake = wakeNative();
let stopWake: (() => void) | null = null;
watch(
  () => user.value?.id ?? null,
  (id) => {
    if (!wake) return;
    stopWake?.();
    stopWake = id ? startNativeWake(wake, registerWakeToken) : null;
  },
);
function clearLink(): void {
  if (link.value) user.value = null;
  link.value = undefined;
}
async function load(): Promise<void> {
  loading.value = true;
  error.value = null;
  try {
    user.value = await getMe();
  } catch (cause) {
    error.value = bootError(cause, "Der Server antwortet gerade nicht.");
  } finally {
    loading.value = false;
  }
}
function expire(): void {
  user.value = null;
  void router.replace({ name: "today" });
}
async function signOut(): Promise<void> {
  try {
    await logout();
    expire();
  } catch (cause) {
    error.value = bootError(cause, "Abmelden hat nicht geklappt.");
  }
}
/** Google sends the browser back with ?calendar=…; that belongs to settings. */
function readCalendarReturn(): void {
  const url = new URL(window.location.href);
  if (!url.searchParams.has("calendar")) return;
  url.searchParams.delete("calendar");
  history.replaceState(history.state, "", url.pathname + url.search + url.hash);
  void router.replace({ name: "settings" });
}
readCalendarReturn();

/*
 * Heute stays alive while another view is shown, so coming back (from the
 * Fokus-Modus, or a tab) puts it back at once instead of building it again.
 * Only Heute: every other view, the Fokus-Modus above all (its sound stops
 * on leaving), unmounts as before. See docs/day-order.md › Frontend.
 */
const KEPT_ALIVE = ["TodayView"];

// A new view starts at its top, with the keyboard and screen reader in it.
// (A section asked for by address takes the focus right after; see
// SettingsView.) Something in the view that already has the focus keeps
// it: N on another view puts it into Heute's quick add, and Heute, kept
// alive, is back before this runs.
watch(
  () => route.name,
  async () => {
    await nextTick();
    const main = document.querySelector<HTMLElement>("main");
    if (!main) return;
    main.tabIndex = -1;
    const active = document.activeElement;
    if (active && active !== main && main.contains(active)) return;
    main.focus({ preventScroll: true });
  },
);
onMounted(() => {
  void load();
  window.addEventListener("auth-expired", expire);
});
onUnmounted(() => {
  stopReminders?.();
  stopWidgets?.();
  stopWake?.();
  window.removeEventListener("auth-expired", expire);
});
</script>

<template>
  <main v-if="loading" class="app-navigation" role="status">
    Anmeldung wird geprüft …
  </main>
  <main v-else-if="error" class="boot-error">
    <section class="boot-error__card card" role="alert">
      <template v-if="error.detail">
        <h1 class="boot-error__title">Der Server hat ein Problem</h1>
        <p class="boot-error__detail">{{ error.detail }}</p>
      </template>
      <template v-else>
        <h1 class="boot-error__title">Keine Verbindung zum Server</h1>
        <p class="boot-error__line">
          Deine Daten sind sicher. Prüfe die Verbindung und versuch es noch
          einmal.
        </p>
      </template>
      <button type="button" class="btn btn--primary" @click="load">
        Erneut versuchen
      </button>
    </section>
  </main>
  <AuthView
    v-else-if="!user || link"
    :key="authViewKey"
    :link="link"
    @authenticated="
      user = $event;
      router.replace({ name: 'today' });
    "
    @link-cleared="clearLink"
  />
  <TicksProvider v-else :key="user.id" :immersive="route.meta.immersive">
    <CelebrationProvider>
      <HintsProvider>
        <TimerProvider :hide-bar="route.meta.immersive">
          <AppNavigation v-if="!route.meta.immersive" />
          <ConnectionNotice />
          <AppShortcuts />
          <PostponeQuestion />
          <!-- „Heute frei“ on a nudge on the phone (docs/nudges.md). -->
          <DayOffQuestion />
          <!-- A series that would end: asked each time Heute opens. -->
          <HeldSeriesQuestion :active="route.name === 'today'" />

          <RouterView v-slot="{ Component }">
            <KeepAlive :include="KEPT_ALIVE">
              <component
                :is="Component"
                v-bind="
                  route.name === 'settings'
                    ? { email: user.email, onSignOut: signOut }
                    : {}
                "
              />
            </KeepAlive>
          </RouterView>
        </TimerProvider>
      </HintsProvider>
    </CelebrationProvider>
  </TicksProvider>
</template>

<style scoped>
.app-navigation {
  width: min(100% - 2rem, var(--page-width));
  margin: 0 auto;
  padding-top: var(--space-4);
}

.boot-error {
  display: grid;
  min-height: 100vh;
  place-items: center;
  padding: var(--space-4);
}

.boot-error__card {
  display: grid;
  gap: var(--space-3);
  justify-items: center;
  width: min(100%, 26rem);
  padding: var(--space-6) var(--space-5);
  background: var(--color-surface-raised);
  box-shadow: var(--shadow-card);
  text-align: center;
}

.boot-error__title {
  margin: 0;
  font-size: 1.375rem;
  font-weight: 800;
  line-height: 1.2;
  text-wrap: balance;
}

.boot-error__detail,
.boot-error__line {
  margin: 0;
  max-width: 34ch;
  color: var(--color-ink-muted);
}

.boot-error .btn--primary {
  margin-top: var(--space-2);
}
</style>
