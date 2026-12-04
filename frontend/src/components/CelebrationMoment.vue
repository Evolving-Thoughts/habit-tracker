<script setup lang="ts">
import { computed, nextTick, onMounted, onUnmounted, ref } from "vue";
import type { Moment } from "../composables/celebrations";
import { useOverlay } from "../composables/useOverlayStack";
import { campaignMark } from "../utils/category-mark";
import { momentText } from "../utils/celebrations";
import {
  reviewFileName,
  reviewImage,
  savePicture,
} from "../utils/review-image";
import AppIcon from "./AppIcon.vue";
import CampaignReviewCard from "./CampaignReviewCard.vue";

/**
 * A moment of The Earned-Moment Rule (DESIGN.md › Moment): the whole
 * screen, the ring of the day grown big in its middle, one title and a
 * sentence, then "Weiter". The ring is the figure's place: the dragon
 * (roadmap 1) takes it later, the rest stays. A completed campaign shows
 * its look back below, with "Als Bild speichern".
 */
const props = defineProps<{ moment: Moment }>();
const emit = defineEmits<{ close: [] }>();

const dialog = ref<HTMLDialogElement | null>(null);
const card = ref<HTMLElement | null>(null);
const text = computed(() => momentText(props.moment));
const review = computed(() =>
  props.moment.kind === "campaign" ? props.moment.review : null,
);
const mark = computed(() =>
  review.value ? campaignMark(review.value.campaign) : null,
);
/* What the figure's place holds until the dragon moves in. */
const sign = computed(() => {
  if (review.value) return review.value.campaign.icon ?? "campaigns";
  return props.moment.kind === "work-goal" ? "timer" : null;
});

let previousFocus: HTMLElement | null = null;
const close = () => emit("close");
useOverlay(() => true, close, { dialog: true });

onMounted(async () => {
  previousFocus =
    document.activeElement instanceof HTMLElement
      ? document.activeElement
      : null;
  dialog.value?.showModal();
  await nextTick();
  dialog.value
    ?.querySelector<HTMLElement>("[data-moment-continue]")
    ?.focus({ preventScroll: true });
});
onUnmounted(() => {
  if (previousFocus?.isConnected) previousFocus.focus({ preventScroll: true });
});

function onCancel(event: Event): void {
  event.preventDefault();
  close();
}

type Saving =
  { kind: "idle" } | { kind: "saving" } | { kind: "failed"; message: string };
const saving = ref<Saving>({ kind: "idle" });

async function savePictureOfReview(): Promise<void> {
  if (!review.value || saving.value.kind === "saving") return;
  saving.value = { kind: "saving" };
  try {
    const icon = card.value?.querySelector<SVGElement>(
      ".review-card__badge svg",
    );
    const blob = await reviewImage(review.value, icon ?? null);
    await savePicture(blob, reviewFileName(review.value));
    saving.value = { kind: "idle" };
  } catch (cause) {
    saving.value = {
      kind: "failed",
      message:
        cause instanceof Error && cause.message
          ? cause.message
          : "Das Bild ließ sich nicht speichern.",
    };
  }
}
</script>

<template>
  <dialog
    ref="dialog"
    class="moment"
    :class="{ 'moment--campaign': review }"
    :data-moment="moment.kind"
    aria-labelledby="moment-title"
    aria-describedby="moment-lines"
    @cancel="onCancel"
  >
    <div class="moment__bloom" aria-hidden="true" />
    <div class="moment__body">
      <!-- The figure's place: the dragon takes it later (docs/celebrations.md). -->
      <div
        class="moment__figure"
        data-figure-slot
        aria-hidden="true"
        :style="mark ? { '--mark': mark } : undefined"
      >
        <AppIcon v-if="sign" :name="sign" class="moment__sign" />
        <svg v-else class="moment__check" viewBox="0 0 24 24">
          <path d="M5.5 12.5l4.25 4.25L18.5 8" pathLength="1" />
        </svg>
      </div>
      <h2 id="moment-title" class="moment__title">{{ text.title }}</h2>
      <div id="moment-lines" class="moment__lines">
        <p v-for="line in text.lines" :key="line" class="moment__line">
          {{ line }}
        </p>
      </div>
      <div v-if="review" ref="card" class="moment__card">
        <CampaignReviewCard :review="review" />
      </div>
      <div class="moment__actions">
        <button
          v-if="review"
          class="btn btn--ground moment__save"
          type="button"
          :disabled="saving.kind === 'saving'"
          :aria-busy="saving.kind === 'saving'"
          @click="savePictureOfReview"
        >
          {{
            saving.kind === "saving" ? "Bild entsteht …" : "Als Bild speichern"
          }}
        </button>
        <button
          class="btn btn--primary moment__continue"
          type="button"
          data-moment-continue
          @click="close"
        >
          Weiter
        </button>
      </div>
      <p v-if="saving.kind === 'failed'" class="form-error" role="alert">
        {{ saving.message }}
      </p>
    </div>
  </dialog>
</template>

<style scoped>
.moment {
  width: 100vw;
  max-width: none;
  height: 100dvh;
  max-height: none;
  margin: 0;
  padding: 0;
  border: 0;
  overflow: auto;
  background: transparent;
  color: var(--color-ink);
  overscroll-behavior: contain;
}

.moment::backdrop {
  background: transparent;
}

/* The ring's fill, grown over the whole screen. */
.moment__bloom {
  position: fixed;
  inset: 0;
  background: var(--color-ground-deep);
  animation: moment-bloom var(--moment-bloom) var(--ease-out) both;
}

.moment__body {
  position: relative;
  display: grid;
  justify-items: center;
  align-content: center;
  gap: var(--space-3);
  min-height: 100%;
  padding: max(var(--space-6), env(safe-area-inset-top)) var(--space-5)
    max(var(--space-6), env(safe-area-inset-bottom));
  text-align: center;
}

.moment__figure {
  display: grid;
  width: clamp(7.5rem, 30vmin, 11rem);
  aspect-ratio: 1;
  place-items: center;
  margin-bottom: var(--space-3);
  border-radius: 50%;
  background: var(--mark, var(--color-ink));
  color: var(--mark, var(--color-surface));
  animation: moment-settle var(--moment-settle) var(--spring) both;
  animation-delay: calc(var(--moment-bloom) * 0.45);
}

.moment__check {
  width: 58%;
  height: 58%;
  fill: none;
  stroke: var(--color-surface);
  stroke-width: 2.6;
  stroke-linecap: round;
  stroke-linejoin: round;
  stroke-dasharray: 1;
  animation: moment-draw var(--moment-settle) var(--ease-out) both;
  animation-delay: calc(
    var(--moment-bloom) * 0.45 + var(--moment-settle) * 0.5
  );
}

.moment__sign {
  width: 52%;
  height: 52%;
  color: var(--color-on-action);
}

.moment:not(.moment--campaign) .moment__sign {
  color: var(--color-surface);
}

.moment__title {
  max-width: 18ch;
  margin: 0;
  font-size: clamp(2.25rem, 9vw, 3.5rem);
  font-weight: 800;
  line-height: 1.05;
  letter-spacing: -0.02em;
  text-wrap: balance;
}

.moment__lines {
  display: grid;
  gap: var(--space-1);
  max-width: 34ch;
}

.moment__line {
  margin: 0;
  color: var(--color-ink-muted);
  font-size: 1.1875rem;
  font-weight: 600;
  text-wrap: pretty;
}

.moment__title,
.moment__lines,
.moment__card,
.moment__actions {
  animation: moment-settle var(--moment-settle) var(--ease-out) both;
}

.moment__title {
  animation-delay: calc(var(--moment-bloom) * 0.45 + var(--moment-stagger));
}

.moment__lines {
  animation-delay: calc(var(--moment-bloom) * 0.45 + var(--moment-stagger) * 2);
}

.moment__card {
  display: flex;
  justify-content: center;
  width: 100%;
  margin-top: var(--space-3);
  animation-delay: calc(var(--moment-bloom) * 0.45 + var(--moment-stagger) * 3);
}

.moment__actions {
  display: flex;
  flex-wrap: wrap;
  gap: var(--space-3);
  justify-content: center;
  margin-top: var(--space-5);
  animation-delay: calc(var(--moment-bloom) * 0.45 + var(--moment-stagger) * 4);
}

.moment__continue {
  min-width: 10rem;
  min-height: var(--tap-large);
  font-size: 1.0625rem;
}

.moment__save {
  min-height: var(--tap-large);
}

.moment--campaign .moment__figure {
  width: clamp(5.5rem, 20vmin, 7.5rem);
}

@media (max-width: 39.99rem) {
  .moment__actions {
    flex-direction: column-reverse;
    align-self: stretch;
    width: 100%;
  }
}

@keyframes moment-bloom {
  from {
    clip-path: circle(0 at 50% 45%);
  }
  to {
    clip-path: circle(150% at 50% 45%);
  }
}

@keyframes moment-settle {
  from {
    opacity: 0;
    transform: translateY(0.75rem) scale(0.96);
  }
}

@keyframes moment-draw {
  from {
    stroke-dashoffset: 1;
  }
  to {
    stroke-dashoffset: 0;
  }
}
</style>
