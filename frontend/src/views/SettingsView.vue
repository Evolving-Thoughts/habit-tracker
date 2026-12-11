<script setup lang="ts">
import { computed, nextTick, ref, watch, type Component } from "vue";
import { useRoute, useRouter } from "vue-router";
import AppIcon from "../components/AppIcon.vue";
import CalendarConnection from "../components/CalendarConnection.vue";
import CalendarDragSyncSetting from "../components/CalendarDragSyncSetting.vue";
import CategorySettings from "../components/CategorySettings.vue";
import CelebrationSettings from "../components/CelebrationSettings.vue";
import DataExportSettings from "../components/DataExportSettings.vue";
import DayBestSetting from "../components/DayBestSetting.vue";
import FocusBlockSettings from "../components/FocusBlockSettings.vue";
import HintSettings from "../components/HintSettings.vue";
import NativeNotificationSettings from "../components/NativeNotificationSettings.vue";
import NudgeSettings from "../components/NudgeSettings.vue";
import PostponeSetting from "../components/PostponeSetting.vue";
import PushSettings from "../components/PushSettings.vue";
import QuestTargetSetting from "../components/QuestTargetSetting.vue";
import ShortcutSettings from "../components/ShortcutSettings.vue";
import SoundEffectSettings from "../components/SoundEffectSettings.vue";
import ThemeSetting from "../components/ThemeSetting.vue";
import VoiceInputSettings from "../components/VoiceInputSettings.vue";
import WorkPlanSetting from "../components/WorkPlanSetting.vue";
import { provideHintScreen } from "../composables/useHints";
import { useMediaQuery } from "../composables/useMediaQuery";
import { provideSettingSummaries } from "../composables/useSettingSummary";
import { useKeyboardLikely } from "../composables/useShortcuts";
import { reminderNative } from "../native/reminder-plugin";
import { hrefOf, SECTION_QUERY, sectionId } from "../routes";
import {
  GROUP_QUERY,
  groupOf,
  groupOfSetting,
  matches,
  SETTING_GROUPS,
  settingOf,
  summaryParts,
  type GroupId,
  type SettingEntry,
  type SettingGroup,
  type SettingId,
} from "../utils/settings-groups";

const props = defineProps<{ email: string }>();
defineEmits<{ signOut: [] }>();
// A view is one hint screen (docs/hints.md); the work goal holds its place.
provideHintScreen();
const { partOf } = provideSettingSummaries();
// Only where a keyboard is likely; a phone has no keys to switch off.
const keyboardLikely = useKeyboardLikely();
// The Android app notifies on its own; a browser through Web Push.
const nativeReminders = reminderNative() !== null;
/** Where the app shows its bar on top: groups as a list beside their settings. */
const wide = useMediaQuery("(min-width: 56rem)");
/** After an import the server-backed settings read their values anew. */
const dataVersion = ref(0);

const COMPONENTS: Partial<Record<SettingId, Component>> = {
  arbeitszeit: WorkPlanSetting,
  wochenziel: QuestTargetSetting,
  verschieben: PostponeSetting,
  kategorien: CategorySettings,
  "fokus-sperre": FocusBlockSettings,
  ablenkung: NudgeSettings,
  benachrichtigungen: nativeReminders ? NativeNotificationSettings : PushSettings,
  "das-beste": DayBestSetting,
  feiern: CelebrationSettings,
  toene: SoundEffectSettings,
  hinweise: HintSettings,
  darstellung: ThemeSetting,
  spracheingabe: VoiceInputSettings,
  tastatur: ShortcutSettings,
  "google-kalender": CalendarConnection,
  "gezogene-quests": CalendarDragSyncSetting,
};
/** Read from the server: an import makes them load again. */
const FROM_SERVER = new Set<SettingId>([
  "gezogene-quests",
  "arbeitszeit",
  "wochenziel",
  "verschieben",
  "kategorien",
  "fokus-sperre",
  "ablenkung",
  "das-beste",
]);

const groups = computed(() =>
  SETTING_GROUPS.map((group) => ({
    ...group,
    entries: group.entries.filter(
      (entry) => entry.id !== "tastatur" || keyboardLikely.value,
    ),
  })),
);

/* The search: matching settings only, their groups open (or chosen). */
const query = ref("");
const searching = computed(() => query.value.trim() !== "");
const shown = (entry: SettingEntry) => matches(entry, query.value);
const hits = (group: SettingGroup) => group.entries.filter(shown);
const foundGroups = computed(() =>
  groups.value.filter((group) => hits(group).length > 0),
);
const visibleGroups = computed(() =>
  searching.value ? foundGroups.value : groups.value,
);

function summaryOf(group: SettingGroup): string[] {
  if (group.id === "konto") return [props.email];
  return summaryParts(group, partOf);
}

/* Which group is open (phone) or chosen (wide); the address names it. */
const route = useRoute();
const router = useRouter();
/*
 * The groups open on the phone belong to this entry of the history: Back
 * from another view finds them open again, and the page its old height.
 */
const OPENED_STATE = "settingsOpened";
const opened = ref(
  new Set<GroupId>(
    (history.state?.[OPENED_STATE] as GroupId[] | undefined) ?? [],
  ),
);
watch(opened, (groups) =>
  history.replaceState(
    { ...history.state, [OPENED_STATE]: [...groups] },
    "",
  ),
);
const addressed = computed<GroupId | null>(() => {
  const group = groupOf(route.query[GROUP_QUERY]);
  if (group) return group.id;
  const setting = settingOf(route.query[SECTION_QUERY]);
  return setting ? groupOfSetting(setting).id : null;
});
const chosen = computed<GroupId>(() => {
  const wanted = addressed.value ?? "planen";
  if (!searching.value) return wanted;
  return foundGroups.value.some((group) => group.id === wanted)
    ? wanted
    : (foundGroups.value[0]?.id ?? wanted);
});
const chosenGroup = computed(
  () => groups.value.find((group) => group.id === chosen.value)!,
);

function isOpen(group: SettingGroup): boolean {
  if (wide.value) return group.id === chosen.value;
  return searching.value || opened.value.has(group.id);
}

function toggle(group: SettingGroup): void {
  const next = new Set(opened.value);
  if (next.has(group.id)) next.delete(group.id);
  else next.add(group.id);
  opened.value = next;
}

const groupHref = (id: GroupId) =>
  `${hrefOf("settings")}?${GROUP_QUERY}=${id}`;
function choose(group: SettingGroup): void {
  void router.replace({ name: "settings", query: { [GROUP_QUERY]: group.id } });
}

/*
 * Opened by address (?gruppe=…, or ?abschnitt=… from a link elsewhere in
 * the app): the group opens, a named setting scrolls into view and its
 * title takes the focus.
 */
function focusSetting(id: SettingId): void {
  const card = document.getElementById(sectionId(id));
  const title = card?.querySelector<HTMLElement>("h3");
  if (!card || !title) return;
  card.scrollIntoView?.({ block: "start" });
  title.tabIndex = -1;
  title.focus({ preventScroll: true });
}
watch(
  () => [route.query[GROUP_QUERY], route.query[SECTION_QUERY]],
  async () => {
    const group = addressed.value;
    if (!group) return;
    if (!opened.value.has(group))
      opened.value = new Set([...opened.value, group]);
    const setting = settingOf(route.query[SECTION_QUERY]);
    if (!setting) return;
    await nextTick();
    focusSetting(setting);
  },
  { immediate: true },
);
</script>

<template>
  <main class="page settings-view" :class="{ 'settings-view--wide': wide }">
    <div class="settings-view__side">
      <header class="page-header settings-view__header">
        <h1 class="page-title">Einstellungen</h1>
      </header>
      <div class="settings-view__search" role="search">
        <AppIcon name="search" class="settings-view__search-icon" />
        <input
          v-model="query"
          class="input settings-view__search-field"
          type="search"
          name="settings-search"
          autocomplete="off"
          enterkeyhint="search"
          spellcheck="false"
          placeholder="Einstellung suchen"
          aria-label="Einstellung suchen"
        />
      </div>
      <nav
        v-if="wide && visibleGroups.length"
        class="settings-view__nav"
        aria-label="Gruppen der Einstellungen"
      >
        <ul>
          <li v-for="group in visibleGroups" :key="group.id">
            <a
              class="settings-view__nav-item"
              :href="groupHref(group.id)"
              :aria-current="group.id === chosen ? 'true' : undefined"
              @click.prevent="choose(group)"
            >
              <span class="settings-view__nav-title">{{ group.title }}</span>
              <span class="settings-view__summary">
                <template
                  v-for="(part, index) in summaryOf(group)"
                  :key="part"
                  ><span v-if="index > 0" class="settings-view__dot">
                    · </span
                  ><span
                    class="settings-view__part"
                    :class="{ 'settings-view__part--loose': group.id === 'konto' }"
                    >{{ part }}</span
                  ></template
                >
              </span>
            </a>
          </li>
        </ul>
      </nav>
    </div>

    <div class="settings-view__groups">
      <p
        v-if="searching && !foundGroups.length"
        class="settings-view__empty"
        role="status"
      >
        Keine Einstellung zu „{{ query.trim() }}“
      </p>
      <h2 v-if="wide && foundGroups.length" class="settings-view__chosen">
        {{ chosenGroup.title }}
      </h2>
      <section
        v-for="group in groups"
        v-show="wide ? group.id === chosen : visibleGroups.includes(group)"
        :key="group.id"
        class="settings-group"
        :data-group="group.id"
        :aria-labelledby="`settings-group-${group.id}`"
      >
        <h2 v-if="!wide" class="settings-group__heading">
          <button
            :id="`settings-group-${group.id}`"
            class="settings-group__toggle"
            type="button"
            :aria-expanded="isOpen(group)"
            :aria-controls="`settings-group-${group.id}-body`"
            @click="toggle(group)"
          >
            <span class="settings-group__text">
              <span class="settings-group__title">{{ group.title }}</span>
              <span class="settings-view__summary">
                <template
                  v-for="(part, index) in summaryOf(group)"
                  :key="part"
                  ><span v-if="index > 0" class="settings-view__dot">
                    · </span
                  ><span
                    class="settings-view__part"
                    :class="{ 'settings-view__part--loose': group.id === 'konto' }"
                    >{{ part }}</span
                  ></template
                >
              </span>
            </span>
            <span class="settings-group__chevron" aria-hidden="true">
              <AppIcon name="chevron-down" />
            </span>
          </button>
        </h2>
        <span v-else :id="`settings-group-${group.id}`" hidden>{{
          group.title
        }}</span>
        <div
          :id="`settings-group-${group.id}-body`"
          class="settings-group__body"
          :hidden="!isOpen(group)"
        >
          <template v-for="entry in group.entries" :key="entry.id">
            <p
              v-if="entry.note"
              v-show="shown(entry)"
              :id="sectionId(entry.id)"
              class="settings-item__note"
            >
              {{ entry.note }}
            </p>
            <section
              v-else
              v-show="shown(entry)"
              :id="sectionId(entry.id)"
              class="settings-item"
              :aria-labelledby="`settings-${entry.id}`"
            >
              <h3 :id="`settings-${entry.id}`" class="settings-item__title">
                {{ entry.title }}
              </h3>
              <DataExportSettings
                v-if="entry.id === 'meine-daten'"
                @imported="dataVersion++"
              />
              <div v-else-if="entry.id === 'konto'" class="settings-view__account">
                <p class="settings-view__email">
                  Angemeldet als <strong>{{ email }}</strong>
                </p>
                <button
                  class="btn btn--quiet"
                  type="button"
                  @click="$emit('signOut')"
                >
                  <AppIcon name="logout" />
                  Abmelden
                </button>
              </div>
              <component
                :is="COMPONENTS[entry.id]"
                v-else
                :key="FROM_SERVER.has(entry.id) ? dataVersion : 0"
              />
            </section>
          </template>
        </div>
      </section>
    </div>
  </main>
</template>

<style scoped>
.settings-view__header {
  margin-bottom: var(--space-4);
}

/* The search: a field with a quiet magnifier, as wide as the column. */
.settings-view__search {
  position: relative;
  margin-bottom: var(--space-4);
}

.settings-view__search-icon {
  position: absolute;
  top: 50%;
  left: var(--space-3);
  width: 1.25rem;
  height: 1.25rem;
  color: var(--color-ink-muted);
  transform: translateY(-50%);
  pointer-events: none;
}

.settings-view__search-field {
  padding-left: calc(var(--space-3) + 1.25rem + var(--space-2));
}

.settings-view__search-field::-webkit-search-cancel-button {
  cursor: pointer;
}

.settings-view__groups {
  display: grid;
  gap: var(--space-2);
  align-content: start;
}

.settings-view__empty {
  margin: 0;
  padding: var(--space-5) var(--space-4);
  border-radius: var(--radius-card);
  background: var(--color-surface);
  color: var(--color-ink);
  font-weight: 700;
  text-align: center;
}

/*
 * A summary never ends in „…“: each part keeps its words together, a
 * line breaks only between parts.
 */
.settings-view__summary {
  display: block;
  color: var(--color-ink-muted);
  font-size: 0.9375rem;
  font-weight: 400;
  line-height: 1.35;
}

.settings-view__part {
  white-space: nowrap;
}

/* The mail address is the one part long enough to need its own breaks. */
.settings-view__part--loose {
  white-space: normal;
  overflow-wrap: anywhere;
}

/* Phone: one white card per group, its head a button that opens it. */
.settings-group {
  border-radius: var(--radius-card);
  background: var(--color-surface);
  scroll-margin-top: calc(env(safe-area-inset-top, 0px) + var(--space-4));
}

.settings-group__heading {
  margin: 0;
  font: inherit;
}

.settings-group__toggle {
  display: flex;
  gap: var(--space-3);
  align-items: center;
  width: 100%;
  min-height: calc(var(--tap) + var(--space-4));
  padding: var(--space-3) var(--space-4);
  border: 0;
  border-radius: var(--radius-card);
  background: transparent;
  color: var(--color-ink);
  font: inherit;
  text-align: left;
  cursor: pointer;
}

.settings-group__toggle:focus-visible {
  outline: 3px solid var(--color-action-strong);
  outline-offset: 2px;
}

.settings-group__text {
  display: grid;
  flex: 1;
  gap: 0.125rem;
  min-width: 0;
}

.settings-group__title {
  font-size: 1.0625rem;
  font-weight: 800;
  line-height: 1.3;
}

.settings-group__chevron {
  display: grid;
  flex: none;
  place-items: center;
  width: 2.25rem;
  height: 2.25rem;
  border-radius: 50%;
  background: var(--color-action-tint);
  color: var(--color-action-strong);
  transition: transform 420ms var(--spring);
}

.settings-group__chevron svg {
  width: 1.125rem;
  height: 1.125rem;
  transition: rotate 240ms var(--ease-out);
}

.settings-group__toggle[aria-expanded="true"] .settings-group__chevron svg {
  rotate: 180deg;
}

.settings-group__toggle:active .settings-group__chevron {
  transform: var(--press);
  transition-duration: 90ms;
}

@media (prefers-reduced-motion: reduce) {
  .settings-group__chevron svg {
    transition: none;
  }
}

.settings-group__body {
  display: grid;
  padding: 0 var(--space-4) var(--space-4);
}

.settings-group__body[hidden] {
  display: none;
}

.settings-item {
  padding-block: var(--space-4);
  border-top: 1px solid var(--color-line);
  scroll-margin-top: calc(env(safe-area-inset-top, 0px) + var(--space-4));
  scroll-margin-bottom: calc(
    var(--tab-bar-height) + var(--timer-bar-height) + var(--space-4)
  );
}

.settings-item__title {
  margin: 0 0 var(--space-3);
  font-size: 1rem;
  font-weight: 800;
}

.settings-item__title:focus {
  outline: none;
}

.settings-item__note {
  margin: 0;
  padding-block: var(--space-3) var(--space-1);
  border-top: 1px solid var(--color-line);
  color: var(--color-ink-muted);
  max-width: 65ch;
  text-wrap: pretty;
}

/* A group with one setting needs no second title under its own. */
.settings-group__body > .settings-item:only-child > .settings-item__title {
  position: absolute;
  width: 1px;
  height: 1px;
  overflow: hidden;
  clip-path: inset(50%);
  white-space: nowrap;
}

.settings-group__body > .settings-item:first-child,
.settings-group__body > .settings-item__note:first-child {
  border-top: 0;
  padding-top: var(--space-2);
}

.settings-view__account {
  display: flex;
  flex-wrap: wrap;
  gap: var(--space-2) var(--space-4);
  align-items: center;
  justify-content: space-between;
}

.settings-view__email {
  margin: 0;
  min-width: 0;
  color: var(--color-ink-muted);
  overflow-wrap: anywhere;
}

.settings-view__email strong {
  color: var(--color-ink);
  font-weight: 700;
}

.settings-view__account .btn {
  margin-inline-end: calc(var(--space-2) * -1);
}

@media (max-width: 32rem) {
  .settings-group__toggle {
    padding-inline: var(--space-4);
  }
}

/*
 * Wide: the groups as a list on the left, the chosen group's settings as
 * white cards on the right, in one centred area.
 */
.settings-view--wide {
  display: grid;
  grid-template-columns: minmax(15rem, 19rem) minmax(0, 1fr);
  gap: var(--space-6);
  align-items: start;
  width: min(100% - 4rem, 72rem);
}

.settings-view--wide .settings-view__side {
  position: sticky;
  top: calc(3.5rem + env(safe-area-inset-top, 0px) + var(--space-5));
}

.settings-view__nav ul {
  display: grid;
  gap: var(--space-1);
  margin: 0;
  padding: 0;
  list-style: none;
}

.settings-view__nav-item {
  display: grid;
  gap: 0.125rem;
  min-height: var(--tap);
  padding: var(--space-2) var(--space-3);
  border-radius: var(--radius-control);
  color: var(--color-ink);
  text-decoration: none;
  transition: background-color 160ms var(--ease-out);
}

.settings-view__nav-item:hover {
  background: var(--color-surface-quiet);
}

.settings-view__nav-item[aria-current="true"] {
  background: var(--color-surface);
}

.settings-view__nav-item:focus-visible {
  outline: 3px solid var(--color-action-strong);
  outline-offset: 2px;
}

.settings-view__nav-title {
  font-weight: 800;
}

.settings-view__nav .settings-view__summary {
  font-size: 0.875rem;
}

.settings-view__chosen {
  margin: var(--space-2) 0 var(--space-2);
  font-size: 1.5rem;
  font-weight: 800;
  line-height: 1.2;
}

.settings-view--wide .settings-group {
  background: transparent;
}

.settings-view--wide .settings-group__body {
  gap: var(--space-2);
  padding: 0;
}

.settings-view--wide .settings-item,
.settings-view--wide .settings-item__note {
  padding: var(--space-5);
  border-top: 0;
  border-radius: var(--radius-card);
  background: var(--color-surface);
  scroll-margin-top: calc(
    3.5rem + env(safe-area-inset-top, 0px) + var(--space-4)
  );
}

.settings-view--wide .settings-item__note {
  background: transparent;
  padding-block: var(--space-2);
}

</style>
