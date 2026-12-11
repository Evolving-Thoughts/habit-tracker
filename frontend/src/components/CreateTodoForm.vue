<script setup lang="ts">
import { computed, nextTick, onMounted, ref, shallowRef, useId } from "vue";
import { setNotes, type NotesDocument } from "../api/todo-notes.api";
import { notifyDataChanged } from "../composables/data-sync";
import {
  fieldsFromText,
  newPlaces,
  useQuestFromText,
  type QuestTextFields,
} from "../composables/useQuestFromText";
import { useQuestParseContext } from "../composables/useQuestParseContext";
import type { CategoryResponse } from "../types/category";
import type {
  CampaignTargetKind,
  CreateTodoInput,
  TodoResponse,
} from "../types/todo";
import { targetInput } from "../utils/editor-changes";
import type { HierarchyTodo } from "../types/todo-hierarchy";
import { buildTodoInput } from "../utils/todo-input";
import type { CampaignColor, CampaignIcon } from "../types/campaign";
import { placeBrings } from "../utils/editor-form";
import { hoursToMinutes } from "../utils/quest-hours";
import type { ParentChoice } from "../utils/parent-choice";
import { parseQuest, type QuestParseKind } from "../utils/quest-parse";
import { whyBelow } from "../utils/why";
import CampaignFields from "./CampaignFields.vue";
import CategoryPicker from "./CategoryPicker.vue";
import ParentPicker from "./ParentPicker.vue";
import SubquestOfCard from "./SubquestOfCard.vue";
import PlanFields from "./PlanFields.vue";
import AppointmentFields from "./AppointmentFields.vue";
import FormDisclosure from "./FormDisclosure.vue";
import WhyField from "./WhyField.vue";
import HintSpot from "./HintSpot.vue";
import MicButton from "./MicButton.vue";
import QuestNotes from "./QuestNotes.vue";
import QuestParseChips from "./QuestParseChips.vue";

const props = defineProps<{
  /** Created from inside a campaign or quest: it starts below that one. */
  parent?: HierarchyTodo | null;
  /** A new campaign: colour, icon and weekly goal instead of day and duration. */
  campaign?: boolean;
  /** Opened by a long press on Plus: dictation of the title starts at once. */
  dictate?: boolean;
  /** A suggested title to start from (a starter of Heute's welcome). */
  initialTitle?: string;
  /** The day the form was opened from: the quest starts planned for it. */
  date?: string;
}>();

const emit = defineEmits<{
  /** The new quest, so a view can say where it now stands. */
  created: [todo: TodoResponse];
  busy: [value: boolean];
  cancel: [];
}>();

const title = ref(props.initialTitle ?? "");
const why = ref("");
/* `campaign-why`: a new campaign's moment is the first focus in its Warum. */
const whyFocused = ref(false);
const color = ref<CampaignColor | null>(null);
const icon = ref<CampaignIcon | null>(null);
const weeklyTarget = ref<string | number>("");
const targetDate = ref("");
const targetKind = ref<CampaignTargetKind>("event");

const isSubmitting = ref(false);
const errorMessage = ref<string | null>(null);

/*
 * Notes belong to an existing quest: typed here, they wait as a draft in
 * the notes editor and are stored right after the quest is created. If
 * that fails the quest stays created; the form keeps the notes, says so
 * and offers to store them again or to go on without them. A new key
 * gives the next quest an empty editor.
 */
const notes = shallowRef<NotesDocument | null>(null);
const notesKey = ref(0);
/** The quest just created whose notes are not stored yet. */
const unsaved = ref<TodoResponse | null>(null);

/*
 * Day and duration in a dictated title ("Steuererklärung morgen 30
 * Minuten") fill their fields while those are untouched, with the same chips
 * as the quick add. Only dictation is read: this form has its own fields for
 * day and duration, so a typed title stays exactly as typed ("Heute-Show
 * schauen"). A field set by hand keeps its value and leaves the words in the
 * title; a discarded chip does the same. Only on creating do the applied
 * words leave the title.
 *
 * A campaign or category named in it ("Kampagne Buch schreiben",
 * "Kategorie Sport") fills "Kampagne" and Kategorie the same way, from the
 * lists the two pickers load (shared with the quick add through
 * `useQuestParseContext`). A named campaign brings its category, as a
 * chosen place does, unless a category was named too. A form opened inside
 * a campaign already has its place: only the category is read there.
 *
 * Named with its keyword but matching none ("Kategorie Haushalt"), a
 * campaign or category shows in its picker as "Neue Kategorie: Haushalt"
 * and is created on saving, before the quest, as the quick add does. A
 * pending new category wins over a preset one the way a named one does.
 */
const titleId = useId();
const mic = ref<InstanceType<typeof MicButton> | null>(null);
const untouched = (): Record<QuestParseKind, boolean> => ({
  date: false,
  time: false,
  duration: false,
  campaign: Boolean(props.parent),
  category: false,
});
const touched = ref(untouched());
const names = useQuestParseContext();
/** Which lists this form's pickers loaded and handed to the shared copy. */
const loadedHere = ref({ campaigns: false, categories: false });
/**
 * The names this form knows: only the lists its own pickers loaded. A list
 * not loaded (or failed) offers no names, nor new ones.
 */
const known = computed(() => ({
  campaigns: loadedHere.value.campaigns
    ? names.options.value.campaigns
    : undefined,
  categories: loadedHere.value.categories
    ? names.options.value.categories
    : undefined,
}));
const ignored = ref<QuestParseKind[]>([]);
/** Set once dictation has written into the title; reading starts then. */
const dictated = ref(false);
const parsed = computed(() =>
  props.campaign || !dictated.value
    ? null
    : parseQuest(title.value, {
        ignore: [
          ...ignored.value,
          ...(["date", "time", "duration", "campaign", "category"] as const).filter(
            (kind) => touched.value[kind],
          ),
        ],
        ...known.value,
        offerNew: true,
      }),
);

/**
 * The form's own values: set by hand, preset, or brought by a chosen place.
 * What it shows lays the text over them (`fieldsFromText`), so a discarded
 * chip gives back the value it replaced.
 */
const own = ref<QuestTextFields>({
  date: props.date ?? "",
  time: "",
  duration: "",
  parentId: props.parent?.id ?? null,
  inheritedWhy: props.parent ? whyBelow(props.parent) : null,
  categoryId: props.parent?.categoryId ?? null,
});
const shown = computed(() =>
  fieldsFromText(own.value, parsed.value, touched.value, names),
);
/** A field as shown; what is put into it becomes the form's own value. */
function field<K extends keyof QuestTextFields>(key: K) {
  return computed({
    get: () => shown.value[key],
    set: (value: QuestTextFields[K]) => {
      own.value[key] = value;
    },
  });
}
const date = field("date");
const time = field("time");
const durationMinutes = field("duration");
const parentId = field("parentId");
const categoryId = field("categoryId");
/** What the new quest inherits from the quest it goes below. */
const inheritedWhy = computed(() => shown.value.inheritedWhy);
/** The chosen category in words, for the closed disclosure. */
const categoryName = computed(() =>
  parsed.value?.newCategory
    ? `${parsed.value.newCategory} (neu)`
    : (known.value.categories?.find((entry) => entry.id === categoryId.value)
        ?.name ?? ""),
);

function setDate(value: string): void {
  touched.value.date = true;
  date.value = value;
}
function discard(kind: QuestParseKind): void {
  ignored.value = [...ignored.value, kind];
}

/** Dictated text joins what is typed, after a space. */
function onDictated(text: string): void {
  dictated.value = true;
  const typed = title.value.trimEnd();
  title.value = (typed ? `${typed} ${text}` : text).slice(0, 200);
}

onMounted(async () => {
  if (!props.dictate) return;
  await nextTick();
  void mic.value?.start();
});

/** A chosen place brings its reason (live, never copied) and its category. */
function choose(choice: ParentChoice | null): void {
  touched.value.campaign = true;
  const brought = placeBrings(choice, own.value.categoryId);
  own.value.inheritedWhy = brought.inheritedWhy;
  own.value.categoryId = brought.categoryId;
}
/** Created inside a campaign: the campaign's category if the parent has none. */
function preset(choices: ParentChoice[], todos: HierarchyTodo[]): void {
  names.supply({ todos });
  loadedHere.value.campaigns = true;
  const choice = choices.find((entry) => entry.todo.id === parentId.value);
  if (choice)
    own.value.categoryId = placeBrings(choice, own.value.categoryId).categoryId;
}
/** The category picker's list, loaded or grown. */
function categoriesLoaded(categories: CategoryResponse[]): void {
  names.supply({ categories });
  loadedHere.value.categories = true;
}
/** A category picked by hand stays, whatever the dictation names. */
function pickCategory(): void {
  touched.value.category = true;
}

function buildInput(): CreateTodoInput {
  return buildTodoInput({
    title: parsed.value?.title ?? title.value,
    date: props.campaign ? "" : date.value,
    time: props.campaign ? "" : time.value,
    duration: props.campaign ? "" : durationMinutes.value,
  });
}

function resetForm(): void {
  // Place, reason and category stay as shown, for the next quest; so does
  // the day the form was opened from.
  own.value = {
    date: props.date ?? "",
    time: "",
    duration: "",
    parentId: shown.value.parentId,
    inheritedWhy: shown.value.inheritedWhy,
    categoryId: shown.value.categoryId,
  };
  title.value = "";
  dictated.value = false;
  why.value = "";
  color.value = null;
  icon.value = null;
  weeklyTarget.value = "";
  targetDate.value = "";
  targetKind.value = "event";
  touched.value = untouched();
  ignored.value = [];
  notes.value = null;
  notesKey.value += 1;
}

/** Done with this quest: the form is empty for the next one. */
function finish(todo: TodoResponse): void {
  unsaved.value = null;
  errorMessage.value = null;
  resetForm();
  emit("created", todo);
}

/** Stores the notes on the new quest; false when that failed (the quest stays). */
async function storeNotes(todo: TodoResponse): Promise<boolean> {
  try {
    await setNotes({ kind: "todo", id: todo.id }, notes.value);
    return true;
  } catch (cause) {
    // The quest exists: views show it even if the dialog is closed now.
    if (!unsaved.value) notifyDataChanged();
    unsaved.value = todo;
    errorMessage.value = `„${todo.title}“ ist erstellt, aber die Notizen konnten nicht gespeichert werden${
      cause instanceof TypeError ? " (keine Verbindung zum Server)" : ""
    }. Sie stehen noch hier.`;
    return false;
  }
}

/** "Notizen speichern" after a failed try: the quest exists, only its notes go. */
async function retryNotes(todo: TodoResponse): Promise<void> {
  errorMessage.value = null;
  isSubmitting.value = true;
  emit("busy", true);
  try {
    if (await storeNotes(todo)) finish(todo);
  } finally {
    isSubmitting.value = false;
    emit("busy", false);
  }
}

/** Creates what the dictation named new first, then the quest. */
const quest = useQuestFromText();

async function submit(): Promise<void> {
  if (isSubmitting.value) {
    return;
  }
  if (unsaved.value) return retryNotes(unsaved.value);

  errorMessage.value = null;

  try {
    const input = buildInput();
    isSubmitting.value = true;
    emit("busy", true);
    const todo = await quest.create({
      places: newPlaces(parsed.value),
      campaignCategoryId: categoryId.value,
      input: (places) => {
        input.parentId = props.campaign
          ? null
          : (places.campaign?.id ?? parentId.value);
        input.categoryId = places.category?.id ?? categoryId.value;
        if (why.value.trim()) input.why = why.value.trim();
        if (props.campaign) {
          const minutes = hoursToMinutes(weeklyTarget.value);
          if (minutes !== null) input.weeklyTargetMinutes = minutes;
          if (color.value) input.color = color.value;
          if (icon.value) input.icon = icon.value;
          if (targetDate.value)
            Object.assign(
              input,
              targetInput({
                targetDate: targetDate.value,
                targetKind: targetKind.value,
              }),
            );
        }
        return input;
      },
    });

    if (!notes.value || (await storeNotes(todo))) finish(todo);
  } catch (error: unknown) {
    errorMessage.value =
      error instanceof Error
        ? error.message
        : "Die Quest konnte nicht erstellt werden.";
  } finally {
    isSubmitting.value = false;
    emit("busy", false);
  }
}
</script>

<template>
  <section class="create-todo">
    <form novalidate @submit.prevent="submit">
      <fieldset :disabled="isSubmitting || !!unsaved">
        <div class="field">
          <label :for="titleId">Titel</label>
          <div class="mic-field">
            <input
              :id="titleId"
              v-model="title"
              name="title"
              type="text"
              maxlength="200"
              required
              :placeholder="
                campaign
                  ? 'Welches längere Ziel nimmst du dir vor?'
                  : 'Was möchtest du erledigen?'
              "
            />
            <MicButton
              ref="mic"
              placement="field"
              label="Titel diktieren"
              @result="onDictated"
            />
          </div>
          <QuestParseChips
            v-if="parsed"
            :matches="parsed.matches"
            @remove="discard"
          />
        </div>

        <p v-if="campaign" class="create-todo__hint">
          Eine oberste Quest wird zur Kampagne, sobald sie Unter-Quests hat oder
          eine Farbe, ein Symbol oder ein Wochenziel bekommt.
        </p>

        <!-- Created below a quest: it takes that quest's campaign. -->
        <SubquestOfCard
          v-else-if="parent && parent.parentId !== null"
          :parent-title="parent.title"
          :campaign="parent.campaign"
        />

        <div v-else class="field">
          <label for="todo-parent">Kampagne · optional</label>
          <ParentPicker
            id="todo-parent"
            v-model="parentId"
            campaigns-only
            :pending="parsed?.newCampaign ?? null"
            @chosen="choose"
            @ready="preset"
          />
        </div>

        <template v-if="!campaign">
          <PlanFields :date="date" id-prefix="todo" @update:date="setDate" />

          <div class="create-todo__row">
            <label class="field">
              Dauer in Minuten · optional
              <input
                v-model="durationMinutes"
                name="duration"
                type="number"
                min="1"
                step="1"
                placeholder="z. B. 30"
                @input="touched.duration = true"
              />
            </label>
          </div>
        </template>

        <div
          v-if="campaign"
          class="create-todo__why"
          @focusin="whyFocused = true"
        >
          <WhyField id="todo-why" v-model="why" :inherited="inheritedWhy" />
          <HintSpot id="campaign-why" :when="whyFocused" />
        </div>
        <WhyField
          v-else
          id="todo-why"
          v-model="why"
          :inherited="inheritedWhy"
        />

        <!-- A new campaign is made for these, so they stand open. -->
        <template v-if="campaign">
          <div class="field">
            <label for="todo-category">Kategorie · optional</label>
            <CategoryPicker
              id="todo-category"
              v-model="categoryId"
              @update:model-value="pickCategory"
              @loaded="categoriesLoaded"
            />
          </div>
          <CampaignFields
            v-model:color="color"
            v-model:icon="icon"
            v-model:target="weeklyTarget"
            v-model:target-date="targetDate"
            v-model:target-kind="targetKind"
            id-prefix="todo-campaign"
            :title="title"
          />
        </template>

        <div v-else class="create-todo__more">
          <AppointmentFields
            v-model:time="time"
            @update:time="touched.time = true"
            :date="date"
            id-prefix="todo"
          />

          <FormDisclosure
            label="Kategorie"
            :summary="categoryName"
            :start-open="categoryId !== null"
          >
            <div class="field">
              <label for="todo-category">Kategorie</label>
              <CategoryPicker
                id="todo-category"
                v-model="categoryId"
                :pending="parsed?.newCategory ?? null"
                @update:model-value="pickCategory"
                @chosen="pickCategory"
                @loaded="categoriesLoaded"
              />
            </div>
          </FormDisclosure>
        </div>
      </fieldset>

      <!-- The editor's notes, kept as a draft until the quest exists. -->
      <QuestNotes :key="notesKey" v-model:draft="notes" />

      <!-- It sticks to the dialog's bottom edge, like the editor's actions. -->
      <div
        class="create-todo__footer sticky-actions"
        data-test="editor-actions"
      >
        <p v-if="errorMessage" class="form-error" role="alert">
          {{ errorMessage }}
        </p>

        <div class="create-todo__actions">
          <button
            class="btn btn--primary"
            type="submit"
            :disabled="isSubmitting"
          >
            {{
              isSubmitting
                ? "Wird gespeichert …"
                : unsaved
                  ? "Notizen speichern"
                  : campaign
                    ? "Kampagne erstellen"
                    : "Quest erstellen"
            }}
          </button>
          <button
            v-if="unsaved"
            class="btn"
            type="button"
            :disabled="isSubmitting"
            @click="finish(unsaved)"
          >
            Ohne Notizen weiter
          </button>
          <button
            v-else
            class="btn"
            type="button"
            :disabled="isSubmitting"
            @click="emit('cancel')"
          >
            Abbrechen
          </button>
        </div>
      </div>
    </form>
  </section>
</template>

<style scoped>
.create-todo__why {
  display: grid;
  gap: var(--space-2);
}

.create-todo form,
.create-todo fieldset {
  display: grid;
  gap: var(--space-4);
  min-width: 0;
  margin: 0;
  padding: 0;
  border: 0;
}

.create-todo__row {
  display: grid;
  grid-template-columns: 1fr 1fr;
  gap: var(--space-4);
}

.create-todo__hint {
  margin: 0;
  color: var(--color-ink-muted);
  font-size: 0.875rem;
}

/* The optional groups read as one list between hairlines. */
.create-todo__more {
  display: grid;
  border-bottom: 1px solid var(--color-line);
}

.create-todo__footer {
  display: grid;
  gap: var(--space-3);
}

.create-todo__actions {
  display: flex;
  flex-wrap: wrap;
  gap: var(--space-3);
  align-items: center;
}

@media (max-width: 32rem) {
  .create-todo__row {
    grid-template-columns: 1fr;
  }
}
</style>
