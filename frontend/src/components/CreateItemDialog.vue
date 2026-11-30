<script setup lang="ts">
import { computed, ref } from "vue";
import CreateHabitForm from "./CreateHabitForm.vue";
import CreateTodoForm from "./CreateTodoForm.vue";
import KindSwitch from "./KindSwitch.vue";
import ModalDialog from "./ModalDialog.vue";
import type { TodoResponse } from "../types/todo";

/**
 * The plus button's dialog: "Quest | Daily" on top, the form below. The
 * switch only swaps the form; each keeps what was typed while the other is
 * shown, and nothing is saved before "… erstellen".
 */
const props = withDefaults(
  defineProps<{
    kind?: "todo" | "habit";
    /** A long press on Plus: the quest form with its title being dictated. */
    dictate?: boolean;
    /** A suggested title both forms start from. */
    title?: string;
    /**
     * The day the dialog was opened from (Heute's shown day): a new quest
     * starts planned for it. Without one (the Questlog) it has no day.
     */
    date?: string;
  }>(),
  { kind: "todo", dictate: false, title: "", date: undefined },
);
const emit = defineEmits<{
  close: [];
  /** What was created; a quest comes along, so the view can say where it stands. */
  created: [kind: "todo" | "habit", todo?: TodoResponse];
}>();
const current = ref<"todo" | "habit">(props.dictate ? "todo" : props.kind);
const formBusy = ref(false);
const refreshing = ref(false);
const busy = computed(() => formBusy.value || refreshing.value);
/*
 * The dialog moves the focus into new content; once the switch was used it
 * stays on the switch, so arrowing between Quest and Daily keeps working.
 */
const switched = ref(false);
const focusSelector = computed(() =>
  switched.value ? '.kind-switch input:checked' : 'input[name="title"]',
);
function switchTo(kind: "todo" | "habit"): void {
  switched.value = true;
  current.value = kind;
}
const heading = computed(() =>
  current.value === "todo" ? "Neue Quest" : "Neues Daily",
);
function close(): void {
  if (!busy.value) emit("close");
}
function created(kind: "todo" | "habit", todo?: TodoResponse): void {
  refreshing.value = true;
  emit("created", kind, todo);
}
</script>

<template>
  <ModalDialog
    class="create-dialog"
    :title="heading"
    :busy="busy"
    :focus-selector="focusSelector"
    @close="close"
  >
    <div class="create-dialog__body">
      <KindSwitch :model-value="current" @update:model-value="switchTo" />
      <KeepAlive>
        <CreateTodoForm
          v-if="current === 'todo'"
          :dictate="dictate"
          :initial-title="title"
          :date="date"
          @busy="formBusy = $event"
          @created="(todo) => created('todo', todo)"
          @cancel="close"
        />
        <CreateHabitForm
          v-else
          :initial="title ? { title, why: '', categoryId: null, campaignId: null } : undefined"
          @busy="formBusy = $event"
          @created="created('habit')"
          @cancel="close"
        />
      </KeepAlive>
    </div>
  </ModalDialog>
</template>

<style scoped>
.create-dialog__body {
  display: grid;
  gap: var(--space-4);
}
</style>
