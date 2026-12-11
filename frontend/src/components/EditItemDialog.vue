<script setup lang="ts">
import { computed, ref, watch } from "vue";
import ModalDialog from "./ModalDialog.vue";
import PlannerItemEditor from "./PlannerItemEditor.vue";
const props = defineProps<{
  kind: "todo" | "habit";
  entityId: number;
  /** A daily opened from one of its runs: that run's notes are shown. */
  occurrenceId?: number | null;
  returnFocus: () => HTMLElement | null;
  /** Where the focus starts; the title unless a view asks for its day. */
  focus?: string;
  /** Known to be a campaign before the editor has loaded it. */
  campaign?: boolean;
}>();
const emit = defineEmits<{ close: []; changed: []; busy: [value: boolean] }>();
// The editor reports only its writes; while it loads, Escape still closes.
const editorBusy = ref(false);
const refreshing = ref(false);
const busy = computed(() => editorBusy.value || refreshing.value);
watch(busy, (value) => emit("busy", value), { immediate: true });
/** A quest's editor switched to "Daily": the dialog says so. */
const mode = ref<"todo" | "habit">(props.kind);
const switched = ref(false);
function onMode(next: "todo" | "habit"): void {
  switched.value = true;
  mode.value = next;
}
/** The quest is a campaign (known once the editor has loaded it). */
const campaign = ref<boolean | undefined>(props.campaign);
/**
 * The quest shown: the one opened, or another one reached from its editor
 * (the quest above an Unter-Quest, or "›" on one below). Its editor starts
 * afresh, with the focus on its title.
 */
const shownId = ref(props.entityId);
const moved = ref(false);
function openOther(id: number): void {
  if (busy.value || id === shownId.value) return;
  shownId.value = id;
  moved.value = true;
  campaign.value = undefined;
  mode.value = "todo";
  switched.value = false;
}
const title = computed(() =>
  props.kind === "habit"
    ? "Daily bearbeiten"
    : mode.value === "habit"
      ? "Quest als Daily speichern"
      : campaign.value
        ? "Kampagne bearbeiten"
        : "Quest bearbeiten",
);
// Once the switch was used the focus stays on it, not on the new title field.
const focusSelector = computed(() =>
  switched.value
    ? ".kind-switch input:checked"
    : (props.focus ?? 'input[name="title"]'),
);
function close(): void {
  if (!busy.value) emit("close");
}
function changed(): void {
  refreshing.value = true;
  emit("changed");
}
</script>
<template>
  <ModalDialog
    class="edit-dialog"
    :title="title"
    :busy="busy"
    :return-focus="returnFocus"
    :focus-selector="focusSelector"
    @close="close"
  >
    <PlannerItemEditor
      :key="shownId"
      :kind="kind"
      :entity-id="shownId"
      :focus-title="moved"
      :occurrence-id="occurrenceId"
      embedded
      @busy="editorBusy = $event"
      @changed="changed"
      @close="close"
      @mode="onMode"
      @campaign="campaign = $event"
      @open="openOther"
    />
  </ModalDialog>
</template>
