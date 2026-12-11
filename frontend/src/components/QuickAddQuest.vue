<script setup lang="ts">
import {
  computed,
  nextTick,
  onBeforeUnmount,
  onMounted,
  ref,
  watch,
} from "vue";
import { sendOrderWrites } from "../composables/useOrderChanges";
import { useInsertPlace } from "../composables/useInsertPlace";
import {
  newPlaces,
  placeFromText,
  questDay,
  useQuestFromText,
} from "../composables/useQuestFromText";
import { useQuestParseContext } from "../composables/useQuestParseContext";
import { contentWidth, firstThatFits } from "../utils/fit-text";
import { insertedOnTop } from "../utils/day-move";
import type { OrderRef } from "../utils/day-order";
import { parseQuest, type QuestParseKind } from "../utils/quest-parse";
import InsertPlaceToggle from "./InsertPlaceToggle.vue";
import MicButton from "./MicButton.vue";
import QuestParseChips from "./QuestParseChips.vue";
import TagSuggestList from "./TagSuggestList.vue";
import { useTagSuggest } from "../composables/useTagSuggest";

type OrderedItem = OrderRef;

/**
 * One line to put a quest on a day, or into the Questlog: type a title,
 * press Enter. It joins the end of the day's order (or of the Questlog's),
 * or its head while ↑ ("Oben einfügen") is chosen; the choice beside the
 * field holds for every quick add on the device. A view that shows the
 * choice once for all its fields (the Plan, in its head) hides it here.
 *
 * Typed or dictated (the microphone in the field), a day and a duration in
 * the text ("Steuererklärung morgen 30 Minuten") show as chips under the
 * field and are taken on adding: the day wins over the row's, so "morgen"
 * in Heute plans it for tomorrow, and a day typed into the Questlog plans
 * it out of there. A tap on a chip leaves its words in the title instead.
 *
 * A campaign or category named with its keyword ("Kampagne Buch
 * schreiben", "Kategorie Sport", or a campaign after "für") becomes a chip
 * too: the quest goes below that campaign, and without a named category it
 * takes the campaign's, as the editor suggests. A quest below a campaign
 * still stands in the Questlog (and on its day), so that chip moves nothing.
 *
 * Named with its keyword but matching none ("Kategorie Haushalt"), a
 * campaign or category shows as "Neue Kategorie: Haushalt" and is created
 * on adding, before the quest: the category first, so a new campaign takes
 * the category named. If that fails, no quest is created and the text
 * stays; what was created already is known from then on.
 *
 * A "#" tags a campaign or category by name ("Bugfixen #Arbeit"): while it
 * is typed, a list under the field suggests the person's categories and
 * campaigns, and a new one to create (useTagSuggest).
 */
const props = withDefaults(
  defineProps<{
    /** The day the quest is planned for, YYYY-MM-DD; null for the Questlog. */
    date: string | null;
    /** The day's current order; a quest added on top goes in front of it. */
    order?: OrderedItem[];
    /** Names the field when a view shows one per day. */
    label?: string;
    /** Shows ↑ / ↓ beside the field; false where the view shows them once. */
    placeToggle?: boolean;
    /**
     * The quest goes below this campaign (the campaign board), taking its
     * Warum and, as the editor suggests, its category. A campaign named in
     * the text still wins.
     */
    parent?: { id: number; categoryId: number | null } | null;
    /**
     * In a board column (the Plan, a campaign's board): a translucent field
     * without a frame over the column's width, no margin below.
     */
    column?: boolean;
  }>(),
  {
    order: () => [],
    label: "Quest für heute hinzufügen",
    placeToggle: true,
    parent: null,
    column: false,
  },
);
const emit = defineEmits<{ created: [] }>();

const MAX_TITLE = 200;
const title = ref("");
const { place } = useInsertPlace();
const busy = ref(false);
const errorMessage = ref<string | null>(null);
/** Where the last quest went when that is not this list ("Für morgen …"). */
const notice = ref<string | null>(null);

/** Chips discarded for the text being typed; a fresh title starts clean. */
const ignored = ref<QuestParseKind[]>([]);
const names = useQuestParseContext();
const field = ref<HTMLInputElement | null>(null);
const tags = useTagSuggest({
  text: title,
  field,
  names: names.options,
  maxLength: MAX_TITLE,
});
const parsed = computed(() =>
  parseQuest(title.value, {
    ignore: ignored.value,
    ...names.options.value,
    offerNew: true,
    newTags: tags.newTags.value,
  }),
);
watch(title, (text) => {
  if (text.trim()) notice.value = null;
  else {
    ignored.value = [];
    tags.reset();
  }
  void names.need(text);
});
function discard(kind: QuestParseKind): void {
  ignored.value = [...ignored.value, kind];
  field.value?.focus();
}

/** Dictated text joins what is typed, after a space. */
async function onDictated(text: string): Promise<void> {
  const typed = title.value.trimEnd();
  title.value = (typed ? `${typed} ${text}` : text).slice(0, MAX_TITLE);
  await nextTick();
  field.value?.focus();
}

/*
 * The placeholder says as much as its field holds: a narrow day column of the
 * Plan gets a short form instead of one cut off in the middle of a word; with
 * the microphone in the field the narrowest columns need the shortest.
 */
const PLACEHOLDERS = ["Quest hinzufügen …", "Hinzufügen …", "Neu …"];
const placeholder = ref(PLACEHOLDERS[0]!);

/** Puts a suggested title in the field and the focus on it; nothing is added yet. */
function fill(text: string): void {
  title.value = text;
  field.value?.focus();
}
defineExpose({ fill });
let observer: ResizeObserver | null = null;
let context: CanvasRenderingContext2D | null = null;
function fitPlaceholder(): void {
  const input = field.value;
  if (!input) return;
  context ??= document.createElement("canvas").getContext("2d");
  if (!context) return;
  const style = getComputedStyle(input);
  context.font = `${style.fontWeight} ${style.fontSize} ${style.fontFamily}`;
  placeholder.value = firstThatFits(
    PLACEHOLDERS,
    contentWidth(input),
    (text) => context!.measureText(text).width,
  );
}
onMounted(() => {
  // Browsers only: without layout (tests) the full placeholder stays.
  if (typeof ResizeObserver === "undefined" || !field.value) return;
  observer = new ResizeObserver(fitPlaceholder);
  observer.observe(field.value);
  // The web font changes the widths once it has arrived.
  void document.fonts?.ready.then(fitPlaceholder);
});
onBeforeUnmount(() => observer?.disconnect());

/* What it creates becomes known to the next quest at once (`remember`). */
const quest = useQuestFromText({ learn: names.remember });

/*
 * The field stays open while a quest is created: Enter empties it at once
 * for the next one, and quests typed meanwhile follow one after another.
 * A failed one comes back into the field, unless something new is there.
 */
let queue: Promise<void> = Promise.resolve();

function add(): Promise<void> {
  const text = title.value.trim();
  if (!text) return queue;
  if (text.length > MAX_TITLE) {
    errorMessage.value = "Der Titel darf höchstens 200 Zeichen enthalten.";
    return queue;
  }
  const typed = {
    text: title.value,
    ignored: ignored.value,
    newTags: tags.newTags.value,
  };
  const result = parsed.value;
  title.value = "";
  ignored.value = [];
  tags.reset();
  errorMessage.value = null;
  queue = queue.then(() => create(typed, result));
  return queue;
}

async function create(
  typed: {
    text: string;
    ignored: QuestParseKind[];
    newTags: typeof tags.newTags.value;
  },
  result: typeof parsed.value,
): Promise<void> {
  const date = questDay(result, props.date);
  const dateMatch = result.matches.find((match) => match.kind === "date");
  busy.value = true;
  let made = false;
  try {
    const created = await quest.create({
      places: newPlaces(result),
      campaignCategoryId: result.categoryId ?? null,
      input: (places) => {
        // The field's campaign lends its category like a named one.
        const { parentId, categoryId } = placeFromText(
          result,
          {
            parentId: props.parent?.id,
            categoryId: props.parent?.categoryId ?? undefined,
          },
          names.campaignCategory,
          places,
        );
        // Into the Questlog the server places it at the head or the end itself.
        return {
          title: result.title.trim(),
          scheduledDate: date,
          timeOfDay: result.timeOfDay ?? null,
          plannedDurationMinutes: result.plannedDurationMinutes ?? null,
          ...(parentId === undefined ? {} : { parentId }),
          ...(categoryId === undefined ? {} : { categoryId }),
          ...(date === null ? { backlogPlace: place.value } : {}),
        };
      },
    });
    made = true;
    // The quest exists either way; a failed sort only leaves it at the end.
    if (date !== null && date === props.date && place.value === "top")
      await sendOrderWrites(
        insertedOnTop(props.order, {
          ref: { type: "todo", id: created.id },
          timeOfDay: created.timeOfDay,
        }),
      );
    if (date !== props.date && dateMatch)
      notice.value = `Für ${dateMatch.label} eingeplant.`;
    emit("created");
  } catch (error: unknown) {
    errorMessage.value =
      error instanceof Error
        ? error.message
        : "Die Quest konnte nicht erstellt werden.";
    // Only the sort failed: the quest is there and shows.
    if (made) emit("created");
    else if (!title.value.trim()) {
      title.value = typed.text;
      ignored.value = typed.ignored;
      tags.newTags.value = typed.newTags;
    }
  } finally {
    busy.value = false;
  }
}
</script>

<template>
  <form
    class="quick-add"
    :class="{ 'quick-add--column': column }"
    @submit.prevent="add"
  >
    <div class="quick-add__row">
      <div class="mic-field quick-add__field">
        <input
          ref="field"
          v-model="title"
          class="input quick-add__title"
          name="quickTitle"
          type="text"
          :maxlength="MAX_TITLE"
          enterkeyhint="done"
          autocomplete="off"
          :placeholder="placeholder"
          :aria-label="label"
          :aria-busy="busy || undefined"
          role="combobox"
          aria-autocomplete="list"
          :aria-expanded="tags.open.value"
          :aria-controls="tags.listId"
          :aria-activedescendant="tags.activeId.value"
          @input="tags.onCaret"
          @click="tags.onCaret"
          @keyup="tags.onCaret"
          @keydown="tags.onKeydown"
          @blur="tags.close"
        />
        <TagSuggestList
          v-if="tags.open.value"
          :id="tags.listId"
          :rows="tags.rows.value"
          :active="tags.active.value"
          :option-id="tags.optionId"
          @pick="tags.pick"
          @hover="tags.active.value = $event"
        />
        <MicButton
          placement="field"
          label="Quest diktieren"
          @result="onDictated"
        />
      </div>
      <InsertPlaceToggle v-if="placeToggle" />
    </div>
    <QuestParseChips
      :matches="parsed.matches"
      :moves="date === null"
      @remove="discard"
    />
    <p v-if="errorMessage" class="form-error" role="alert">
      {{ errorMessage }}
    </p>
    <p
      class="quick-add__notice"
      :class="{ 'quick-add__notice--empty': !notice }"
      role="status"
    >
      {{ notice }}
    </p>
  </form>
</template>

<style scoped>
.quick-add {
  display: grid;
  gap: var(--space-2);
  margin-bottom: var(--space-3);
}

.quick-add__row {
  display: flex;
  gap: var(--space-2);
  align-items: center;
}

.quick-add__field {
  position: relative;
  flex: 1 1 auto;
}

.quick-add__notice {
  margin: 0;
  color: var(--color-ink-muted);
  font-size: 0.875rem;
  font-weight: 700;
}

/* Kept in the page while empty, so the next notice is announced. */
.quick-add__notice--empty {
  position: absolute;
}

/*
 * In a board column (Plan, campaign board): a translucent field without a
 * frame over the column's width; it takes the card's white on focus.
 */
.quick-add--column {
  margin: 0;
}

.quick-add--column .quick-add__title {
  min-height: var(--tap);
  border-color: transparent;
  background: var(--color-surface-quiet);
  font-size: 0.9375rem;
}

.quick-add--column .quick-add__title:focus {
  border-color: var(--color-line);
  background: var(--color-surface);
}

/* A finger's field: 16px, so a phone does not zoom in on focus. */
@media (max-width: 39.99rem), (pointer: coarse) {
  .quick-add--column .quick-add__title {
    font-size: 1rem;
  }
}
</style>
