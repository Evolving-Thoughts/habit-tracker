import { computed, nextTick, ref, useId, type Ref } from "vue";
import type { QuestParseOptions } from "../utils/quest-parse";
import { MAX_CAMPAIGN_TITLE, MAX_CATEGORY_NAME } from "../utils/quest-parse";
import {
  compactName,
  typedTagAt,
  type HashtagKind,
} from "../utils/quest-parse-names";

export type TagRow = {
  key: string;
  kind: HashtagKind;
  label: string;
  mark?: string | null;
  icon?: string | null;
  isNew: boolean;
};

const MAX_ROWS = 8;

/**
 * Suggestions while a "#" tag is typed in a quest field: the person's
 * categories and campaigns whose name starts with what follows the "#",
 * then, when none is spelt that way, "Neue Kategorie „…“" and "Neue
 * Kampagne „…“". Picking writes "#Name " into the text, so `parseQuest`
 * reads it; a name that is both a category and a campaign is written with
 * its keyword instead ("Kampagne Arbeit"), since a bare tag means the
 * category. A new one is remembered in `newTags` for `parseQuest`.
 *
 * The keys are a WAI-ARIA combobox's on the field: arrows wander, Enter or
 * Tab picks, Escape closes the list for this tag. Keys during IME
 * composition are left alone.
 */
export function useTagSuggest(options: {
  text: Ref<string>;
  field: Ref<HTMLInputElement | null>;
  names: Ref<Pick<QuestParseOptions, "campaigns" | "categories">>;
  maxLength: number;
}) {
  const listId = useId();
  const caret = ref<number | null>(null);
  const active = ref(0);
  /** The "#" whose list Escape closed; typing a new tag opens again. */
  const dismissed = ref<number | null>(null);
  const newTags = ref<{ kind: HashtagKind; name: string }[]>([]);

  const typed = computed(() =>
    caret.value === null ? null : typedTagAt(options.text.value, caret.value),
  );

  const known = computed<TagRow[]>(() => {
    const { campaigns, categories } = options.names.value;
    return [
      ...(categories ?? []).map((category) => ({
        key: `category-${category.id}`,
        kind: "category" as const,
        label: category.name,
        mark: category.mark ?? null,
        isNew: false,
      })),
      ...(campaigns ?? []).map((campaign) => ({
        key: `campaign-${campaign.id}`,
        kind: "campaign" as const,
        label: campaign.title,
        icon: campaign.icon ?? null,
        isNew: false,
      })),
    ];
  });

  const rows = computed<TagRow[]>(() => {
    const tag = typed.value;
    if (!tag) return [];
    const query = compactName(tag.query);
    const named = [
      ...known.value.map((row) => compactName(row.label)),
      ...newTags.value.map((chosen) => compactName(chosen.name)),
    ];
    // A whole name and a space after it: the tag is done, as after a pick.
    if (/\s$/u.test(tag.query) && named.includes(query)) return [];
    const found = known.value
      .filter((row) => compactName(row.label).startsWith(query))
      .slice(0, MAX_ROWS);
    const name = tag.query.trim();
    const loaded =
      options.names.value.categories !== undefined &&
      options.names.value.campaigns !== undefined;
    const exact = named.includes(query);
    if (!name || exact || !loaded) return found;
    const shown = name[0]!.toLocaleUpperCase("de-DE") + name.slice(1);
    return [
      ...found,
      ...(shown.length <= MAX_CATEGORY_NAME ? [newRow("category", shown)] : []),
      ...(shown.length <= MAX_CAMPAIGN_TITLE
        ? [newRow("campaign", shown)]
        : []),
    ];
  });

  const open = computed(() => {
    const tag = typed.value;
    if (!tag || dismissed.value === tag.start || !rows.value.length)
      return false;
    // A name typed out in full needs no list: Enter adds the quest.
    const only = rows.value.length === 1 ? rows.value[0]! : null;
    return !(
      only &&
      !only.isNew &&
      compactName(only.label) === compactName(tag.query)
    );
  });

  const optionId = (index: number) => `${listId}-${index}`;
  const activeId = computed(() =>
    open.value
      ? optionId(Math.min(active.value, rows.value.length - 1))
      : undefined,
  );

  function onCaret(): void {
    const input = options.field.value;
    const next = input ? input.selectionStart : null;
    if (next !== caret.value) active.value = 0;
    caret.value = next;
    const tag = typed.value;
    if (dismissed.value !== null && tag?.start !== dismissed.value)
      dismissed.value = null;
  }

  function close(): void {
    caret.value = null;
  }

  async function pick(index: number): Promise<void> {
    const row = rows.value[index];
    const tag = typed.value;
    if (!row || !tag) return;
    const text = options.text.value;
    const twin = known.value.some(
      (other) =>
        other.kind !== row.kind &&
        compactName(other.label) === compactName(row.label),
    );
    const words = twin
      ? `${row.kind === "campaign" ? "Kampagne" : "Kategorie"} ${row.label}`
      : `#${row.label}`;
    if (row.isNew)
      newTags.value = [...newTags.value, { kind: row.kind, name: row.label }];
    const rest = text.slice(tag.end).replace(/^\s+/u, "");
    const inserted = `${words} `;
    options.text.value = (text.slice(0, tag.start) + inserted + rest).slice(
      0,
      options.maxLength,
    );
    const position = Math.min(tag.start + inserted.length, options.maxLength);
    caret.value = null;
    await nextTick();
    const input = options.field.value;
    input?.focus();
    input?.setSelectionRange(position, position);
  }

  function onKeydown(event: KeyboardEvent): void {
    if (event.isComposing || !open.value) return;
    const count = rows.value.length;
    if (event.key === "ArrowDown" || event.key === "ArrowUp") {
      event.preventDefault();
      const step = event.key === "ArrowDown" ? 1 : -1;
      active.value = (active.value + step + count) % count;
      void nextTick(() =>
        document
          .getElementById(optionId(active.value))
          ?.scrollIntoView?.({ block: "nearest" }),
      );
    } else if (event.key === "Enter" || event.key === "Tab") {
      event.preventDefault();
      void pick(Math.min(active.value, count - 1));
    } else if (event.key === "Escape") {
      event.preventDefault();
      event.stopPropagation();
      dismissed.value = typed.value?.start ?? null;
    }
  }

  /** A fresh title starts without names chosen as new. */
  function reset(): void {
    newTags.value = [];
    dismissed.value = null;
  }

  return {
    listId,
    rows,
    open,
    active,
    activeId,
    optionId,
    newTags,
    onCaret,
    onKeydown,
    pick,
    close,
    reset,
  };
}

function newRow(kind: HashtagKind, name: string): TagRow {
  return { key: `new-${kind}`, kind, label: name, isNew: true };
}
