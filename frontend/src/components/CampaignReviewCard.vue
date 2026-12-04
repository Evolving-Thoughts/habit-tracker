<script setup lang="ts">
import { computed } from "vue";
import type { CampaignReview } from "../types/celebrations";
import { campaignMark } from "../utils/category-mark";
import { reviewFigures } from "../utils/celebrations";
import AppIcon from "./AppIcon.vue";

/**
 * The look back on a completed campaign (DESIGN.md › Rückblick-Karte): its
 * plaque, title and why, then what it took, in three figures. The same
 * card is drawn into the picture that "Als Bild speichern" makes.
 */
const props = defineProps<{ review: CampaignReview }>();

const mark = computed(() => campaignMark(props.review.campaign)!);
const figures = computed(() => reviewFigures(props.review));
</script>

<template>
  <article
    class="review-card"
    :style="{ '--mark': mark }"
    aria-labelledby="review-card-title"
  >
    <header class="review-card__head">
      <span class="review-card__badge" aria-hidden="true">
        <AppIcon :name="review.campaign.icon ?? 'campaigns'" />
      </span>
      <h3 id="review-card-title" class="review-card__title">
        {{ review.campaign.title }}
      </h3>
    </header>
    <p v-if="review.campaign.why" class="review-card__why">
      {{ review.campaign.why }}
    </p>
    <dl class="review-card__figures">
      <div
        v-for="figure in figures"
        :key="figure.label"
        class="review-card__figure"
      >
        <dt class="review-card__label">{{ figure.label }}</dt>
        <dd class="review-card__value">{{ figure.value }}</dd>
      </div>
    </dl>
  </article>
</template>

<style scoped>
.review-card {
  display: grid;
  gap: var(--space-3);
  width: min(100%, 26rem);
  padding: var(--space-5);
  border-radius: var(--radius-card);
  background: var(--color-surface-raised);
  position: relative;
  overflow: hidden;
  box-shadow: var(--shadow-card);
  text-align: left;
}

/* The campaign's stripe along the top, cut straight by the round corners. */
.review-card::before {
  position: absolute;
  inset: 0 0 auto;
  height: 0.3125rem;
  background: var(--mark);
  content: "";
}

.review-card__head {
  display: flex;
  gap: var(--space-3);
  align-items: center;
}

.review-card__badge {
  display: grid;
  flex: none;
  width: var(--tap-large);
  height: var(--tap-large);
  place-items: center;
  border-radius: 50%;
  background: var(--mark);
  color: var(--color-on-action);
}

.review-card__badge :deep(svg) {
  width: 1.5rem;
  height: 1.5rem;
}

.review-card__title {
  margin: 0;
  font-size: 1.375rem;
  font-weight: 800;
  line-height: 1.2;
  overflow-wrap: break-word;
  text-wrap: balance;
}

.review-card__why {
  max-width: 60ch;
  margin: 0;
  color: var(--color-ink-muted);
  font-size: 1.0625rem;
  text-wrap: pretty;
}

.review-card__figures {
  display: grid;
  gap: var(--space-3);
  margin: var(--space-2) 0 0;
  padding-top: var(--space-3);
  border-top: 1px solid var(--color-line);
}

.review-card__figure {
  display: flex;
  gap: var(--space-3);
  align-items: baseline;
  justify-content: space-between;
}

.review-card__label {
  color: var(--color-ink-muted);
  font-weight: 700;
}

.review-card__value {
  margin: 0;
  font-size: 1.125rem;
  font-weight: 800;
  font-variant-numeric: tabular-nums;
  text-align: right;
}
</style>
