import { computed, shallowRef } from "vue";

/**
 * The modal dialogs open now, in the order they opened. A modal dialog makes
 * the rest of the page inert, so what must stay in reach above it (the undo
 * toast) goes into the top one.
 */
const open = shallowRef<HTMLDialogElement[]>([]);

/** Notes a dialog as open; the returned function takes it off again. */
export function trackOpenDialog(dialog: HTMLDialogElement): () => void {
  open.value = [...open.value, dialog];
  return () => {
    open.value = open.value.filter((entry) => entry !== dialog);
  };
}

export const topDialog = computed(() => open.value.at(-1) ?? null);
