<script setup lang="ts">
import { useId } from "vue";
import type { TodoResponse } from "../types/todo";
import CampaignChip from "./CampaignChip.vue";

/**
 * Where an Unter-Quest stands, in place of the field "Kampagne": the quest
 * above it as a link to its editor and, read only, the campaign it takes
 * from there. "Lösen" (only where the quest exists already) puts it
 * directly into that campaign.
 */
defineProps<{
  parentTitle: string | null;
  campaign: TodoResponse["campaign"];
  /** Offers "Lösen"; leave out where the quest is still being created. */
  releasable?: boolean;
  /** Offers the quest above as a link to its editor. */
  linked?: boolean;
  disabled?: boolean;
}>();
const emit = defineEmits<{ open: []; release: [] }>();
const labelId = useId();
</script>

<template>
  <section class="subquest-of dialog-own" :aria-labelledby="labelId">
    <div class="subquest-of__body">
      <p :id="labelId" class="subquest-of__label">Unter-Quest von</p>
      <button
        v-if="linked && parentTitle"
        class="subquest-of__parent"
        type="button"
        data-test="open-parent"
        :disabled="disabled"
        @click="emit('open')"
      >
        {{ parentTitle }}
      </button>
      <p v-else class="subquest-of__parent subquest-of__parent--plain">
        {{ parentTitle ?? "Wird geladen …" }}
      </p>
      <CampaignChip
        v-if="campaign"
        class="subquest-of__campaign"
        :campaign="campaign"
      />
    </div>
    <button
      v-if="releasable"
      class="btn subquest-of__release"
      type="button"
      data-test="release-subquest"
      :disabled="disabled"
      @click="emit('release')"
    >
      Lösen
    </button>
  </section>
</template>

<style scoped>
.subquest-of {
  display: flex;
  gap: var(--space-3);
  align-items: center;
  padding: var(--space-3) var(--space-3) var(--space-3) var(--space-4);
  border: 1px solid var(--color-line);
  border-radius: var(--radius-control);
  background: var(--color-surface);
}

.subquest-of__body {
  display: grid;
  flex: 1;
  gap: var(--space-1);
  justify-items: start;
  min-width: 0;
}

.subquest-of__label {
  margin: 0;
  color: var(--color-ink-muted);
  font-size: 0.875rem;
  font-weight: 700;
}

/* The quest above is a way to its editor: a link in deep orange. */
.subquest-of .subquest-of__parent,
.subquest-of .subquest-of__parent:disabled {
  max-width: 100%;
  min-height: var(--tap);
  margin: calc(var(--space-2) * -1) 0;
  padding: 0;
  overflow: hidden;
  border: 0;
  background: transparent;
  color: var(--color-action-strong);
  font: inherit;
  font-size: 1rem;
  font-weight: 700;
  text-align: left;
  text-decoration: underline;
  text-decoration-color: var(--color-line);
  text-overflow: ellipsis;
  text-underline-offset: 0.2em;
  white-space: nowrap;
  cursor: pointer;
}

.subquest-of .subquest-of__parent:disabled {
  color: var(--color-ink-soft);
  cursor: progress;
}

.subquest-of .subquest-of__parent:hover:not(:disabled) {
  text-decoration-color: currentColor;
}

.subquest-of__parent--plain {
  display: flex;
  align-items: center;
  color: var(--color-ink);
  text-decoration: none;
  cursor: default;
}

.subquest-of__release {
  flex: none;
}
</style>
