<script setup lang="ts">
import { computed } from "vue";
import AppIcon from "./AppIcon.vue";
import { isCampaignIcon } from "../utils/campaign-style";
import { campaignMark } from "../utils/category-mark";
import { groupTitle, type GroupCampaign } from "../utils/questlog-groups";

/**
 * The head of a campaign's group in the Questlog and the Plan's Questlog
 * column: a fold button with the campaign's badge (its mark and icon, as
 * the campaign chip draws it), its name, how many quests it holds and the
 * chevron. „Ohne Kampagne“ has no badge. The heading's level fits the
 * page: one above the rows it heads.
 */
const props = defineProps<{
  campaign: GroupCampaign | null;
  count: number;
  open: boolean;
  /** The id of the list it folds. */
  controls: string;
  level: 2 | 3;
}>();

defineEmits<{ toggle: [] }>();

const title = computed(() => groupTitle(props));
const mark = computed(() => campaignMark(props.campaign));
const icon = computed(() => {
  const chosen = props.campaign?.icon;
  return isCampaignIcon(chosen) ? chosen : "campaigns";
});
</script>

<template>
  <component :is="`h${level}`" class="quest-group">
    <button
      class="fold-toggle quest-group__toggle"
      type="button"
      :aria-expanded="open"
      :aria-controls="controls"
      :title="title"
      @click="$emit('toggle')"
    >
      <span
        v-if="mark"
        class="quest-group__badge"
        :style="{ '--mark': mark }"
        aria-hidden="true"
      >
        <AppIcon :name="icon" />
      </span>
      <span v-if="campaign" class="visually-hidden">Kampagne </span>
      <span class="quest-group__name">{{ title }}</span>
      <span class="count"
        >{{ count
        }}<span class="visually-hidden">{{
          count === 1 ? " Quest" : " Quests"
        }}</span></span
      >
      <AppIcon name="chevron" />
    </button>
  </component>
</template>

<style scoped>
/* The heading only carries the level; the button is the shared disclosure. */
.quest-group {
  margin: 0;
  font: inherit;
}

.quest-group__toggle {
  max-width: 100%;
  color: var(--color-ink);
}

.quest-group__toggle .count {
  font-size: 0.875rem;
}

.quest-group__toggle > :deep(svg) {
  flex: none;
  color: var(--color-ink-muted);
}

.quest-group__name {
  min-width: 0;
  overflow: hidden;
  font-weight: 800;
  text-overflow: ellipsis;
  white-space: nowrap;
}

/* The campaign chip's badge, one step larger beside a heading. */
.quest-group__badge {
  display: grid;
  flex: none;
  width: 1.375rem;
  height: 1.375rem;
  place-items: center;
  border-radius: 50%;
  background: var(--mark);
  color: var(--color-on-action);
}

/* Above the disclosure's own icon rules: the badge never turns. */
.quest-group__toggle .quest-group__badge :deep(svg) {
  width: 0.875rem;
  height: 0.875rem;
  stroke-width: 2.4;
  transform: none;
}
</style>
