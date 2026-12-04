<script setup lang="ts">
import { computed, ref, useId } from "vue";
import { useHintsStore } from "../composables/useHints";
import type { HintId } from "../types/hints";
import { PLACED_HINTS } from "../utils/hints";
import AppIcon from "./AppIcon.vue";

/**
 * Einstellungen › Hinweise (docs/hints.md): the switch for all of them and
 * every hint to read again, with its reason and sources, whether it was
 * tapped away ("Gesehen") and the way to let one show again. Stored on the
 * server, so it holds on every device; each change saves at once.
 */
const store = useHintsStore();
const uid = useId();
const state = computed(
  () => store?.state.value ?? { kind: "loading" as const },
);
const ready = computed(() =>
  state.value.kind === "ready" ? state.value : null,
);

/** What went wrong with the last change, and where. */
type Failure = { at: "switch" | HintId; message: string } | null;
const failure = ref<Failure>(null);
const saved = ref("");
const switching = ref(false);

const message = (cause: unknown) =>
  cause instanceof Error
    ? cause.message
    : "Die Einstellung konnte nicht gespeichert werden.";

async function toggle(): Promise<void> {
  if (!store || !ready.value || switching.value) return;
  switching.value = true;
  failure.value = null;
  saved.value = "";
  try {
    await store.setEnabled(!ready.value.enabled);
    saved.value = "Gespeichert.";
  } catch (cause) {
    failure.value = { at: "switch", message: message(cause) };
  } finally {
    switching.value = false;
  }
}

async function allowAgain(id: HintId): Promise<void> {
  if (!store) return;
  failure.value = null;
  try {
    await store.allowAgain(id);
  } catch (cause) {
    failure.value = { at: id, message: message(cause) };
  }
}
</script>

<template>
  <div class="hint-settings">
    <p class="hint-settings__text">
      Ein Satz aus der Forschung, genau dort, wo du gerade entscheidest, und
      höchstens einer auf einmal. „Verstanden“ blendet ihn für immer aus, auf
      allen Geräten.
    </p>
    <div class="hint-settings__row">
      <span :id="`${uid}-label`" class="hint-settings__label">
        Hinweise zeigen
      </span>
      <button
        class="switch"
        type="button"
        role="switch"
        :aria-labelledby="`${uid}-label`"
        :aria-checked="ready?.enabled ?? true"
        :disabled="!ready || switching"
        @click="toggle"
      >
        <span class="switch__track" aria-hidden="true">
          <span class="switch__thumb" />
        </span>
      </button>
    </div>
    <p class="hint-settings__saved" role="status">{{ saved }}</p>
    <p v-if="failure?.at === 'switch'" class="form-error" role="alert">
      {{ failure.message }}
    </p>
    <template v-if="state.kind === 'unavailable'">
      <p class="form-error" role="alert">
        Die Hinweise konnten nicht geladen werden.
      </p>
      <button class="btn btn--quiet" type="button" @click="store?.load()">
        Erneut versuchen
      </button>
    </template>

    <h3 :id="`${uid}-all`" class="hint-settings__heading">Alle Hinweise</h3>
    <ul class="hint-settings__list" :aria-labelledby="`${uid}-all`">
      <li
        v-for="hint in PLACED_HINTS"
        :key="hint.id"
        class="hint-settings__item"
        :data-hint-setting="hint.id"
      >
        <p class="hint-settings__sentence">{{ hint.text }}</p>
        <p class="hint-settings__meta">
          {{ hint.place }} ·
          <strong>{{
            ready?.acknowledged.has(hint.id) ? "Gesehen" : "Noch nicht"
          }}</strong>
        </p>
        <details class="hint-settings__why">
          <summary class="btn btn--link">
            Warum?
            <AppIcon name="chevron-down" class="hint-settings__chevron" />
          </summary>
          <p>{{ hint.why }}</p>
          <p>
            Quelle:
            <template v-for="(source, index) in hint.sources" :key="source.url"
              ><template v-if="index">; </template
              ><a
                :href="source.url"
                target="_blank"
                rel="noopener noreferrer"
                >{{ source.label }}</a
              ></template
            >
          </p>
        </details>
        <button
          v-if="ready?.acknowledged.has(hint.id)"
          type="button"
          class="btn btn--ground hint-settings__again"
          :disabled="ready.writing.has(hint.id)"
          :aria-label="`„${hint.text}“ wieder zeigen`"
          @click="allowAgain(hint.id)"
        >
          Wieder zeigen
        </button>
        <p v-if="failure?.at === hint.id" class="form-error" role="alert">
          {{ failure.message }}
        </p>
      </li>
    </ul>
  </div>
</template>

<style scoped>
.hint-settings {
  display: grid;
  gap: var(--space-2);
}

.hint-settings p {
  margin: 0;
}

.hint-settings__text {
  max-width: 65ch;
  color: var(--color-ink-muted);
  text-wrap: pretty;
}

.hint-settings__row {
  display: flex;
  gap: var(--space-3);
  align-items: center;
  justify-content: space-between;
  min-height: var(--tap);
  margin-top: var(--space-2);
}

.hint-settings__label {
  font-weight: 700;
}

.hint-settings__saved {
  min-height: 1.25rem;
  color: var(--color-ink-muted);
  font-size: 0.875rem;
  font-weight: 700;
}

.hint-settings__heading {
  margin: var(--space-4) 0 0;
  font-size: 1rem;
  font-weight: 800;
}

.hint-settings__list {
  display: grid;
  margin: 0;
  padding: 0;
  list-style: none;
}

.hint-settings__item {
  display: grid;
  gap: var(--space-1);
  padding: var(--space-3) 0;
  border-top: 1px solid var(--color-line);
}

.hint-settings__sentence {
  max-width: 65ch;
  font-weight: 700;
  text-wrap: pretty;
}

.hint-settings__meta {
  color: var(--color-ink-muted);
  font-size: 0.875rem;
}

.hint-settings__meta strong {
  color: var(--color-ink);
  font-weight: 700;
}

.hint-settings__why {
  max-width: 65ch;
  color: var(--color-ink-muted);
  font-size: 0.875rem;
}

.hint-settings__why > p + p {
  margin-top: var(--space-1);
}

.hint-settings__why summary {
  justify-self: start;
  width: fit-content;
  margin-left: calc(-1 * var(--space-2));
  font-size: 0.875rem;
  list-style: none;
}

.hint-settings__why summary::-webkit-details-marker {
  display: none;
}

.hint-settings__chevron {
  width: 1rem;
  height: 1rem;
  transition: transform 240ms var(--ease-out);
}

.hint-settings__why[open] .hint-settings__chevron {
  transform: rotate(180deg);
}

.hint-settings__why a {
  color: var(--color-action-strong);
  text-decoration-color: var(--color-line-strong);
  text-underline-offset: 0.2em;
}

.hint-settings__again {
  justify-self: start;
  margin-top: var(--space-1);
}
</style>
