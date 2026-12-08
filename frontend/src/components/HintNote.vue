<script setup lang="ts">
import { computed, ref, useId } from "vue";
import { useHintScreen } from "../composables/useHints";
import type { HintId } from "../types/hints";
import { HINTS } from "../utils/hints";
import AppIcon from "./AppIcon.vue";

/**
 * A hint from research where a decision is made (docs/hints.md, DESIGN.md ›
 * Hinweis): one sentence, "Warum?" opens the reason with its sources,
 * "Verstanden" puts it away for good, on every device. It stands inline
 * and never blocks the field it sits by. Render it only where the screen
 * shows this hint (`shown`).
 */
const props = withDefaults(
  defineProps<{
    id: HintId;
    /** On a white card or dialog it lies on the warm ground; on the page, quieter. */
    surface?: "card" | "page";
  }>(),
  { surface: "card" },
);

const screen = useHintScreen();
const hint = computed(() => HINTS[props.id]);
const uid = useId();
const open = ref(false);
const saving = computed(
  () =>
    screen.store?.state.value.kind === "ready" &&
    screen.store.state.value.writing.has(props.id),
);
const error = ref<string | null>(null);
const root = ref<HTMLElement | null>(null);

const FOCUSABLE =
  "a[href], button:not([disabled]), input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex='-1'])";

/**
 * Where the focus goes once the hint is gone: the control just before it.
 * Found while the hint still stands; once the answer is in, it is gone.
 */
function controlBefore(): HTMLElement | null {
  const note = root.value;
  if (!note) return null;
  const scope = note.closest("dialog, main") ?? document.body;
  const before = [...scope.querySelectorAll<HTMLElement>(FOCUSABLE)].filter(
    (element) =>
      !note.contains(element) &&
      note.compareDocumentPosition(element) & Node.DOCUMENT_POSITION_PRECEDING,
  );
  return before.at(-1) ?? null;
}

async function acknowledge(): Promise<void> {
  if (!screen.store || saving.value) return;
  error.value = null;
  const hadFocus = root.value?.contains(document.activeElement) ?? false;
  const before = hadFocus ? controlBefore() : null;
  try {
    await screen.store.acknowledge(props.id);
    before?.focus({ preventScroll: true });
    screen.spend();
  } catch {
    error.value =
      "Das ließ sich gerade nicht speichern. Versuch es gleich noch einmal.";
  }
}
</script>

<template>
  <aside
    ref="root"
    class="hint-note"
    :class="`hint-note--${surface}`"
    :aria-labelledby="`${uid}-text`"
    data-hint
    :data-hint-id="id"
  >
    <AppIcon name="book" class="hint-note__icon" aria-hidden="true" />
    <div class="hint-note__body">
      <p :id="`${uid}-text`" class="hint-note__text">{{ hint.text }}</p>
      <p v-if="error" class="hint-note__error" role="alert">{{ error }}</p>
      <div class="hint-note__actions">
        <button
          type="button"
          class="btn btn--link hint-note__toggle"
          :aria-expanded="open"
          :aria-controls="`${uid}-why`"
          @click="open = !open"
        >
          Warum?
          <AppIcon name="chevron-down" class="hint-note__chevron" />
        </button>
        <button
          type="button"
          class="btn hint-note__ok"
          :disabled="saving"
          :aria-busy="saving"
          :aria-describedby="`${uid}-text`"
          @click="acknowledge"
        >
          Verstanden
        </button>
      </div>
      <div v-if="open" :id="`${uid}-why`" class="hint-note__why">
        <p>{{ hint.why }}</p>
        <p class="hint-note__source">
          Quelle:
          <template v-for="(source, index) in hint.sources" :key="source.url"
            ><template v-if="index">; </template
            ><a :href="source.url" target="_blank" rel="noopener noreferrer">{{
              source.label
            }}</a></template
          >
        </p>
      </div>
    </div>
  </aside>
</template>

<style scoped>
.hint-note {
  display: grid;
  grid-template-columns: auto minmax(0, 1fr);
  gap: var(--space-2) var(--space-3);
  padding: var(--space-3) var(--space-3) var(--space-2);
  border-radius: var(--radius-control);
  background: var(--color-ground);
  color: var(--color-ink);
  font-size: 0.9375rem;
  font-weight: 400;
  line-height: 1.45;
  text-align: start;
}

.hint-note--page {
  border-radius: var(--radius-card);
  background: var(--color-surface-quiet);
}

@media (prefers-reduced-motion: no-preference) {
  .hint-note {
    animation: hint-note-in 240ms var(--ease-out);
  }
}

@media (prefers-reduced-motion: reduce) {
  .hint-note {
    animation: hint-note-fade 160ms var(--ease-out);
  }
}

@keyframes hint-note-in {
  from {
    opacity: 0;
    transform: translateY(0.25rem);
  }
}

@keyframes hint-note-fade {
  from {
    opacity: 0;
  }
}

.hint-note__icon {
  width: 1.125rem;
  height: 1.125rem;
  margin-top: 0.15rem;
  color: var(--color-ink-muted);
}

.hint-note__body {
  display: grid;
  gap: var(--space-2);
  min-width: 0;
}

.hint-note p {
  margin: 0;
}

.hint-note__text {
  max-width: 60ch;
  font-weight: 700;
  text-wrap: pretty;
}

.hint-note__why {
  display: grid;
  gap: var(--space-1);
  padding-bottom: var(--space-1);
  max-width: 60ch;
  color: var(--color-ink-muted);
  font-size: 0.875rem;
  text-wrap: pretty;
}

.hint-note__source a {
  white-space: nowrap;
  color: var(--color-action-strong);
  text-decoration-color: var(--color-line-strong);
  text-underline-offset: 0.2em;
}

.hint-note__error {
  color: var(--color-danger);
  font-size: 0.875rem;
  font-weight: 700;
}

.hint-note__actions {
  display: flex;
  flex-wrap: wrap;
  gap: var(--space-2);
  align-items: center;
  justify-content: space-between;
  max-width: calc(60ch + var(--space-2));
  margin: calc(-1 * var(--space-1)) 0 0 calc(-1 * var(--space-2));
}

/* Specific enough to hold inside dialogs, which tint every button. */
.hint-note .hint-note__actions .hint-note__toggle {
  padding: 0 var(--space-2);
  background: transparent;
  font-size: 0.875rem;
}

.hint-note__chevron {
  width: 1rem;
  height: 1rem;
  transition: transform 240ms var(--ease-out);
}

.hint-note__toggle[aria-expanded="true"] .hint-note__chevron {
  transform: rotate(180deg);
}

.hint-note .hint-note__actions .hint-note__ok {
  min-height: 2.25rem;
  padding: 0 var(--space-3);
  background: var(--color-surface);
  font-size: 0.875rem;
}

.hint-note--page .hint-note__actions .hint-note__ok {
  background: var(--color-action-tint);
}

@media (pointer: coarse) {
  .hint-note .hint-note__actions .hint-note__ok {
    min-height: var(--tap);
  }
}
</style>
