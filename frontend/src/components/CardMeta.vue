<script setup lang="ts">
import AppIcon from "./AppIcon.vue";
import CampaignChip from "./CampaignChip.vue";
import ChallengeLine from "./ChallengeLine.vue";
import ChallengeMark from "./ChallengeMark.vue";
import type { CardFact } from "../utils/card-facts";
import { PROGRESS_MARKS } from "../utils/streak";

/**
 * The parts of a card's meta line, as `utils/card-facts.ts` says them:
 * "Daily" with its icon, its cue ("nach Zähneputzen") in ink, the Monats-Challenge, the category's mark beside
 * its name, an often postponed quest's "zum 3. Mal verschoben" with its
 * icon, a Daily's progress with its difficulty's icon in that difficulty's
 * colour (and Abenteuer's jokers), the Level's fall after a down arrow, the
 * texts and the campaign chip. It draws no element of its
 * own: each part is an item of the line the card draws (its size, gap,
 * wrapping and ellipsis stay the card's). Shared styles: `.card-meta__*`
 * in style.css.
 */
defineProps<{ line: CardFact[] }>();
</script>

<template>
  <template v-for="(fact, index) in line" :key="index">
    <span v-if="fact.kind === 'daily'" class="card-meta__daily">
      <AppIcon name="dailies" />Daily
    </span>
    <span
      v-else-if="fact.kind === 'cue'"
      class="card-meta__cue"
      :title="fact.text"
      >{{ fact.text }}</span
    >
    <template v-else-if="fact.kind === 'challenge'">
      <ChallengeLine v-if="fact.line" :line="fact.line" />
      <ChallengeMark v-else />
    </template>
    <span v-else-if="fact.kind === 'category'" class="card-meta__category">
      <i
        class="category-mark"
        :style="{ background: fact.mark }"
        aria-hidden="true"
      />{{ fact.name }}
    </span>
    <span v-else-if="fact.kind === 'postponed'" class="card-meta__postponed">
      <AppIcon name="tomorrow" />{{ fact.text }}
    </span>
    <span
      v-else-if="fact.kind === 'progress'"
      class="card-meta__progress"
      :class="`progress-mark--${fact.mark}`"
      :data-mark="fact.mark"
    >
      <AppIcon :name="PROGRESS_MARKS[fact.mark].icon" />{{ fact.text }}
    </span>
    <span v-else-if="fact.kind === 'joker'" class="card-meta__joker">
      <AppIcon name="joker" />{{ fact.text }}
    </span>
    <span v-else-if="fact.kind === 'drop'" class="card-meta__drop">
      <AppIcon name="arrow-down" /><span class="visually-hidden">{{
        fact.label
      }}</span
      ><span aria-hidden="true">{{ fact.text }}</span>
    </span>
    <CampaignChip
      v-else-if="fact.kind === 'campaign'"
      :campaign="fact.campaign"
    />
    <span
      v-else
      :class="{
        'card-meta__ink': fact.ink,
        'card-meta__whole': fact.whole,
      }"
      >{{ fact.text }}</span
    >
  </template>
</template>
