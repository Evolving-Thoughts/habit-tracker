<script setup lang="ts">
import { nextTick, ref, watch } from "vue";
import { topDialog } from "../composables/open-dialogs";

/**
 * The ink pill that confirms a tick and offers to take it back. The live
 * region stays mounted, so screen readers hear each new message. While a
 * dialog is open (an Unter-Quest ticked in the editor) it moves into that
 * dialog, as a popover above it: outside it would be inert and hidden.
 */
defineProps<{
  label: string | null;
  /** No tab bar, stopwatch bar or plus button below (the Fokus-Modus). */
  bare?: boolean;
}>();
const emit = defineEmits<{ undo: [] }>();

const root = ref<HTMLElement | null>(null);
watch(
  topDialog,
  async (dialog) => {
    if (!dialog) return;
    await nextTick();
    const toast = root.value;
    if (typeof toast?.showPopover !== "function" || !toast.isConnected) return;
    if (!toast.matches(":popover-open")) toast.showPopover();
  },
  { flush: "post" },
);
</script>

<template>
  <Teleport :to="topDialog ?? 'body'" :disabled="!topDialog">
  <div
    ref="root"
    :popover="topDialog ? 'manual' : undefined"
    class="undo-toast"
    :class="{ 'undo-toast--bare': bare }"
    role="status"
    aria-live="polite"
  >
    <div v-if="label" class="undo-toast__body">
      <span>{{ label }}</span>
      <button type="button" @click="emit('undo')">Rückgängig</button>
    </div>
  </div>
  </Teleport>
</template>

<style scoped>
.undo-toast {
  position: fixed;
  right: 0;
  /* Above the tab bar, a docked stopwatch bar and the plus button. */
  bottom: calc(
    var(--tab-bar-height) + var(--timer-bar-height, 0px) + 5.25rem +
      env(safe-area-inset-bottom, 0px)
  );
  left: 0;
  z-index: 40;
  display: flex;
  justify-content: center;
  pointer-events: none;
}

/* In the top layer above a dialog: none of a popover's own frame. */
.undo-toast[popover] {
  top: auto;
  width: auto;
  height: auto;
  margin: 0;
  padding: 0;
  overflow: visible;
  border: 0;
  background: none;
  color: inherit;
}

.undo-toast__body {
  display: flex;
  gap: var(--space-3);
  align-items: center;
  max-width: min(100% - 2rem, 28rem);
  padding: var(--space-2) var(--space-2) var(--space-2) var(--space-4);
  border-radius: var(--radius-pill);
  background: var(--color-ink);
  color: var(--color-surface);
  font-weight: 600;
  box-shadow: var(--shadow-toast);
  pointer-events: auto;
  animation: undo-toast-in 240ms var(--ease-out);
}

.undo-toast__body span {
  min-width: 0;
  overflow-wrap: anywhere;
}

.undo-toast__body button {
  flex: none;
  min-height: var(--tap);
  padding: 0 var(--space-4);
  border: 0;
  border-radius: var(--radius-pill);
  background: var(--color-surface);
  color: var(--color-action-strong);
  font-weight: 800;
  cursor: pointer;
  transition: transform 420ms var(--spring);
}

.undo-toast__body button:active {
  transform: var(--press);
  transition-duration: 90ms;
}

@keyframes undo-toast-in {
  from {
    transform: translateY(0.75rem);
    opacity: 0;
  }
}

.undo-toast--bare {
  bottom: calc(1.5rem + env(safe-area-inset-bottom, 0px));
}

@media (min-width: 56rem), (hover: hover) and (pointer: fine) {
  .undo-toast {
    bottom: calc(1.5rem + env(safe-area-inset-bottom, 0px));
  }
}
</style>
