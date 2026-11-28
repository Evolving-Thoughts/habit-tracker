<script setup lang="ts">
import { computed } from "vue";
import ActionMenu from "./ActionMenu.vue";
import AppIcon from "./AppIcon.vue";
import CardMeta from "./CardMeta.vue";
import ItemPlayButton from "./ItemPlayButton.vue";
import { timerStateOf, useTimer } from "../composables/useTimer";
import { hrefOf } from "../routes";
import type { DayPlannerItem } from "../types/day-planner";
import { onCardClick } from "../utils/card-click";
import { focusCardFacts } from "../utils/card-facts";
import { plannerEntry } from "../utils/day-entry";
import { entryRow, measureOf, type MenuEntry } from "../utils/row-actions";

/**
 * The focus card (DESIGN.md › Fokuskarte): the one large, raised card at the
 * head of Heute's order. Its campaign's colour frames it; the title (and a
 * tap anywhere else on the card) opens the editor; an appointment names its
 * time range; then the Warum and the meta line, and the steps led by the
 * stopwatch: Starten as the primary button, Erledigt, the Fokus-Modus
 * (not for an appointment) and the row's menu. The view gives the order:
 * the card drags as a whole in it (`dragData` on the root).
 */
const props = defineProps<{
  item: DayPlannerItem;
  /** An appointment's turn: "10:00–10:45"; null for a flexible item. */
  timeRange: string | null;
  /** A write runs for it: its controls wait. */
  busy: boolean;
  /** "Aktionen für …", as the view builds it. */
  menu: MenuEntry[];
  /** Today's run of the Monats-Challenge says where the month stands. */
  challengeLine: string | null;
}>();

const emit = defineEmits<{ edit: []; toggle: [] }>();

const facts = computed(() => focusCardFacts(props.item, props.challengeLine));
const measure = computed(() => measureOf(entryRow(plannerEntry(props.item))));

/** The card says in words when its stopwatch runs. */
const controller = useTimer();
const timerState = computed(() => timerStateOf(controller, measure.value));

/** A tap anywhere on the card but its controls opens the editor. */
function openFromCard(event: MouseEvent): void {
  if (!props.busy) onCardClick(event, () => emit("edit"));
}
</script>

<template>
  <section
    class="focus card-target card-drag"
    :class="{ 'focus--campaign': facts.mark }"
    :style="facts.mark ? { '--campaign-mark': facts.mark } : undefined"
    aria-labelledby="focus-title"
    @click="openFromCard"
  >
    <div class="focus__head">
      <!-- The heading keeps the plain title; the button inside says "bearbeiten". -->
      <h2 id="focus-title" class="focus__title" :aria-label="item.title">
        <button
          class="focus__title-button"
          data-edit-button
          type="button"
          :disabled="busy"
          :aria-label="`${item.title} bearbeiten`"
          @click="emit('edit')"
        >
          {{ item.title }}
        </button>
      </h2>
    </div>
    <p v-if="timeRange" class="focus__slot">
      <AppIcon name="calendar" />
      <span>{{ timeRange }}</span>
    </p>
    <p v-if="facts.why" class="focus__why">
      {{ facts.why }}
    </p>
    <p v-if="facts.line.length || timerState" class="focus__meta">
      <span v-if="timerState" class="focus__running">
        <i aria-hidden="true" />{{
          timerState === "running" ? "läuft" : "pausiert"
        }}
      </span>
      <CardMeta :line="facts.line" />
    </p>
    <!-- The stopwatch is the primary step, Erledigt the secondary one. -->
    <div class="focus__actions">
      <ItemPlayButton
        class="focus__play"
        labelled
        :kind="measure.kind"
        :target-id="measure.targetId"
        :title="item.title"
        :eligible="measure.eligible"
        :disabled="busy"
      />
      <button
        class="btn focus__done"
        type="button"
        :disabled="busy"
        :aria-label="`${item.title} erledigen`"
        @click="emit('toggle')"
      >
        <AppIcon name="check" />
        <span>Erledigt</span>
      </button>
      <!-- The Fokus-Modus has no Später or Überspringen for an appointment. -->
      <a
        v-if="!timeRange"
        class="focus__mode"
        :href="hrefOf('focus')"
        aria-label="Fokus-Modus"
        title="Fokus-Modus"
      >
        <AppIcon name="focus" />
      </a>
      <ActionMenu
        v-if="menu.length"
        :title="item.title"
        :entries="menu"
        :disabled="busy"
      />
    </div>
  </section>
</template>

<style scoped>
/* Focus: the one large card on the page. */
.focus {
  padding: var(--space-5) var(--space-5) var(--space-4);
  border-radius: var(--radius-card);
  background: var(--color-surface-raised);
  box-shadow: var(--shadow-card);
}

/*
 * The campaign's colour all around, where a row has its stripe on the left.
 * Drawn inside the card, so nothing moves when it comes or goes.
 */
.focus--campaign {
  box-shadow:
    inset 0 0 0 0.1875rem var(--campaign-mark),
    var(--shadow-card);
}

/* A step larger than a row's line; "Daily" takes a larger icon. */
.focus__meta {
  --card-meta-icon: 1rem;

  display: flex;
  flex-wrap: wrap;
  gap: 0 var(--space-3);
  margin: var(--space-3) 0 0;
  color: var(--color-ink-muted);
  font-size: 0.9375rem;
  font-weight: 700;
  font-variant-numeric: tabular-nums;
}

.focus__head {
  display: flex;
  gap: var(--space-2);
  align-items: flex-start;
}

.focus__title {
  flex: 1;
  min-width: 0;
  margin: 0;
  font-size: clamp(1.5rem, 6vw, 1.875rem);
  font-weight: 800;
  line-height: 1.15;
  letter-spacing: -0.015em;
  overflow-wrap: anywhere;
  text-wrap: balance;
}

/* The title opens the editor, like a row's title. */
.focus__title-button {
  display: inline;
  padding: 0;
  border: 0;
  background: none;
  color: inherit;
  font: inherit;
  letter-spacing: inherit;
  text-align: left;
  text-decoration: underline;
  text-decoration-color: transparent;
  text-underline-offset: 0.15em;
  cursor: pointer;
  transition: text-decoration-color 160ms var(--ease-out);
}

.focus__title-button:hover:not(:disabled) {
  text-decoration-color: var(--color-line);
}

.focus__title-button:disabled {
  cursor: progress;
}

/* "läuft" is a state: ink, never orange. */
.focus__running {
  display: inline-flex;
  gap: 0.375rem;
  align-items: center;
  color: var(--color-ink);
  font-weight: 800;
}

.focus__running i {
  width: 0.5rem;
  height: 0.5rem;
  border-radius: 50%;
  background: var(--color-ink);
  animation: focus-pulse 1.6s var(--ease-out) infinite alternate;
}

@keyframes focus-pulse {
  to {
    opacity: 0.5;
  }
}

@media (prefers-reduced-motion: reduce) {
  .focus__running i {
    animation: none;
  }
}

.focus__why {
  max-width: 60ch;
  margin: var(--space-2) 0 0;
  font-size: 1.0625rem;
}

/* An appointment's turn: its time range, in ink and large enough to read at a glance. */
.focus__slot {
  display: flex;
  gap: var(--space-2);
  align-items: center;
  margin: var(--space-2) 0 0;
  color: var(--color-ink);
  font-size: 1.125rem;
  font-weight: 800;
  font-variant-numeric: tabular-nums;
}

.focus__slot :deep(svg) {
  flex: none;
  width: 1.25rem;
  height: 1.25rem;
  color: var(--color-ink-muted);
}

/*
 * The stopwatch leads: Starten (Pausieren, Fortsetzen) is the primary button,
 * Erledigt a tinted pill with its word. On a phone the primary button takes
 * its own line, and Erledigt, Fokus-Modus and "…" follow on the left, clear
 * of the plus button resting on the right. From 40rem all share one line.
 */
.focus__actions {
  display: flex;
  flex-wrap: wrap;
  gap: var(--space-2);
  align-items: center;
  margin-top: var(--space-4);
}

.focus__play {
  flex: 1 1 100%;
}

.focus__done {
  flex: none;
  padding-inline: var(--space-4) var(--space-5);
}

.focus__done :deep(svg) {
  stroke-width: 2.6;
}

.focus__done:hover:not(:disabled) {
  background: var(--color-action-tint-hover);
}

@media (min-width: 40rem) {
  .focus__actions {
    flex-wrap: nowrap;
  }

  /* Wide screens keep the primary a button, not a bar across the card. */
  .focus__play {
    flex: 0 1 18rem;
  }
}

/* The Fokus-Modus is a round icon button beside the stopwatch; its name is the tooltip. */
.focus__mode {
  display: grid;
  flex: none;
  width: var(--tap);
  height: var(--tap);
  place-items: center;
  border-radius: 50%;
  background: var(--color-action-tint);
  color: var(--color-action-strong);
  transition: transform 420ms var(--spring);
}

.focus__mode:hover {
  background: var(--color-action-tint-hover);
}

.focus__mode:active {
  transform: scale(0.92);
}

.focus__mode :deep(svg) {
  width: 1.375rem;
  height: 1.375rem;
}

@media (max-width: 32rem) {
  .focus {
    padding: var(--space-4);
  }
}
</style>
