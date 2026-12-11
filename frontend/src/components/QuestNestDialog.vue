<script setup lang="ts">
import { computed, inject, onMounted, ref, watch } from "vue";
import { updateTodo } from "../api/day-planner.api";
import { getTodoHierarchy } from "../api/todo-hierarchy.api";
import { TICKS, useTicks } from "../composables/useTicks";
import type { HierarchyTodo } from "../types/todo-hierarchy";
import { isCampaignIcon } from "../utils/campaign-style";
import { campaignMark } from "../utils/category-mark";
import { nestChoices, nestedLabel } from "../utils/subquests";
import ComboBox, { type ComboOption } from "./ComboBox.vue";
import ModalDialog from "./ModalDialog.vue";
import { goBack, readReturn } from "../api/quest-return";
import type { QuestReturn } from "../utils/subquests";

/**
 * "Unter eine Quest legen …" from a card's menu: the quest becomes an
 * Unter-Quest of the one chosen (a searchable list of open quests that are
 * no campaign, never itself or what lies below it), with everything below
 * it, and the toast offers the way back. The way for keys and touch to
 * what dragging onto a quest does in the Questlog.
 */
const props = defineProps<{
  todoId: number;
  title: string;
  returnFocus: () => HTMLElement | null;
}>();
const emit = defineEmits<{
  close: [];
  moved: [];
  busy: [value: boolean];
}>();

const tree = ref<HierarchyTodo[] | null>(null);
const chosen = ref("");
const busy = ref(false);
const errorMessage = ref<string | null>(null);
watch(busy, (value) => emit("busy", value));
const ticks = inject(TICKS, null)
  ? useTicks(async (action) => {
      await action();
      return true;
    })
  : null;

onMounted(async () => {
  try {
    tree.value = await getTodoHierarchy();
  } catch (error) {
    errorMessage.value =
      error instanceof Error
        ? error.message
        : "Die Quests konnten nicht geladen werden.";
  }
});

const self = computed(
  () => tree.value?.find((todo) => todo.id === props.todoId) ?? null,
);
const choices = computed(() =>
  tree.value ? nestChoices(tree.value, props.todoId) : [],
);
const options = computed<ComboOption[]>(() =>
  choices.value.map(({ todo, lead, campaign }) => ({
    value: String(todo.id),
    label: todo.title,
    lead: lead.length ? `${lead.join(" › ")} ›` : undefined,
    mark: campaign ? (campaignMark(campaign) ?? undefined) : undefined,
    icon: campaign
      ? isCampaignIcon(campaign.icon)
        ? campaign.icon
        : "campaigns"
      : undefined,
  })),
);

async function nest(): Promise<void> {
  if (busy.value || !self.value) return;
  const target = choices.value.find(
    (choice) => String(choice.todo.id) === chosen.value,
  );
  if (!target) {
    errorMessage.value = "Bitte wähle eine Quest.";
    return;
  }
  if (target.todo.id === self.value.parentId) {
    emit("close");
    return;
  }
  let place: QuestReturn = { parentId: self.value.parentId, siblings: [] };
  busy.value = true;
  errorMessage.value = null;
  try {
    place = await readReturn(props.todoId).catch(() => place);
    await updateTodo(props.todoId, { parentId: target.todo.id });
    ticks?.offerStep(nestedLabel(props.title, target.todo.title), () =>
      goBack(props.todoId, place),
    );
    emit("moved");
  } catch (error) {
    errorMessage.value =
      error instanceof Error
        ? error.message
        : "Die Quest konnte nicht verschoben werden.";
  } finally {
    busy.value = false;
  }
}

function close(): void {
  if (!busy.value) emit("close");
}
</script>

<template>
  <ModalDialog
    title="Unter eine Quest legen"
    :busy="busy"
    :return-focus="returnFocus"
    focus-selector='[role="combobox"]:not(:disabled)'
    @close="close"
  >
    <form class="quest-nest" novalidate @submit.prevent="nest">
      <p class="quest-nest__title">{{ title }}</p>
      <div v-if="tree" class="field">
        <label for="quest-nest-parent">Unter-Quest von</label>
        <ComboBox
          id="quest-nest-parent"
          v-model="chosen"
          :options="options"
          :disabled="busy"
          placeholder="Quest suchen"
        />
      </div>
      <p v-if="tree && !options.length" class="quest-nest__none">
        Es gibt keine offene Quest, unter die sie passt.
      </p>
      <p v-else-if="!tree && !errorMessage" role="status">Wird geladen …</p>
      <p v-if="errorMessage" class="form-error" role="alert">
        {{ errorMessage }}
      </p>
      <div class="quest-nest__actions">
        <button type="submit" :disabled="!tree || busy">Darunter legen</button>
        <button type="button" @click="close">Abbrechen</button>
      </div>
    </form>
  </ModalDialog>
</template>

<style scoped>
.quest-nest {
  display: grid;
  gap: var(--space-4);
}

.quest-nest p {
  margin: 0;
}

.quest-nest__title {
  font-weight: 700;
}

.quest-nest__none {
  color: var(--color-ink-muted);
}

.quest-nest__actions {
  display: flex;
  flex-wrap: wrap;
  gap: var(--space-3);
}
</style>
