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
 * screen blooms in the moment's colour, sparks fly out of its middle and
 * come to rest around the figure's place, then the time (a work goal),
 * the title and a sentence, and "Weiter". The figure's place is the
 * dragon's (roadmap 1); until then a ring with a drawn check. A completed
 * campaign shows its look back below, with "Als Bild speichern".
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

/*
 * The sparks: rays and dots on an arc over the figure (from below left,
 * over the top, to below right), so they never cross the words beneath.
 */
const SPARKS = Array.from({ length: 15 }, (_, index) => ({
  shape: index % 3 === 1 ? "dot" : "ray",
  angle: -200 + index * (220 / 14),
  reach: index % 2 ? 0.95 : 1.2,
  delay: (index % 4) * 30,
  second: index % 2 === 1,
}));
const loud = computed(() => props.moment.kind !== "campaign");

let previousFocus: HTMLElement | null = null;
const close = () => emit("close");
useOverlay(() => true, close, { dialog: true });

onMounted(async () => {
  previousFocus =
    document.activeElement instanceof HTMLElement
      ? document.activeElement
      : null;
  dialog.value?.showModal();
  // A short buzz where the phone has one (the same way the app does elsewhere).
  if (loud.value) navigator.vibrate?.([30, 60, 40]);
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
    :class="{ 'moment--campaign': review, 'moment--loud': loud }"
    :data-moment="moment.kind"
    aria-labelledby="moment-title"
    :aria-describedby="
      text.figure ? 'moment-figure moment-lines' : 'moment-lines'
    "
    @cancel="onCancel"
  >
    <div class="moment__bloom" aria-hidden="true" />
    <div class="moment__body">
      <div class="moment__center">
        <div v-if="loud" class="moment__sparks" aria-hidden="true">
          <span
            v-for="(spark, index) in SPARKS"
            :key="index"
            class="moment__spark"
            :class="[
              `moment__spark--${spark.shape}`,
              { 'moment__spark--second': spark.second },
            ]"
            :style="{
              '--angle': `${spark.angle}deg`,
              '--reach': spark.reach,
              '--delay': `${spark.delay}ms`,
            }"
          />
        </div>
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
      </div>
      <p v-if="text.figure" id="moment-figure" class="moment__number">
        <template v-for="(part, index) in text.figure" :key="index"
          >{{ index ? " " : ""
          }}<span class="moment__part"
            >{{ part.value
            }}<span class="moment__unit">&nbsp;{{ part.unit }}</span></span
          ></template
        >
      </p>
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
  --moment: var(--color-ground-deep);
  --on-moment: var(--color-ink);

  width: 100vw;
  max-width: none;
  height: 100dvh;
  max-height: none;
  margin: 0;
  padding: 0;
  border: 0;
  overflow: auto;
  background: transparent;
  color: var(--on-moment);
  overscroll-behavior: contain;
}

.moment[data-moment="day"] {
  --moment: var(--color-moment-day);
  --on-moment: var(--color-on-moment);
}

.moment[data-moment="work-goal"] {
  --moment: var(--color-moment-goal);
  --on-moment: var(--color-on-moment);
}

/* Both at once: the goal's colour, the day's check inside two rings. */
.moment[data-moment="day-and-goal"] {
  --moment: var(--color-moment-goal);
  --on-moment: var(--color-on-moment);
}

.moment::backdrop {
  background: transparent;
}

/* The moment's colour, grown from the figure over the whole screen. */
.moment__bloom {
  position: fixed;
  inset: 0;
  background: var(--moment);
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

.moment__center {
  position: relative;
  display: grid;
  place-items: center;
  margin-bottom: var(--space-3);
}

.moment__figure {
  position: relative;
  display: grid;
  width: clamp(7.5rem, 30vmin, 11rem);
  aspect-ratio: 1;
  place-items: center;
  border-radius: 50%;
  background: var(--mark, var(--on-moment));
  color: var(--mark, var(--moment));
  animation: moment-settle var(--moment-settle) var(--spring) both;
  animation-delay: calc(var(--moment-bloom) * 0.45);
}

.moment--loud {
  --figure: clamp(6rem, min(26vw, 19vh), 9.5rem);
}

.moment--loud .moment__figure {
  width: var(--figure);
}

/* Room for the arc of sparks above the figure, so it stays on screen. */
.moment--loud .moment__center {
  padding-top: calc(var(--figure) * 0.7 + 0.75rem);
}

.moment[data-moment="day-and-goal"] .moment__figure::after {
  content: "";
  position: absolute;
  inset: -0.875rem;
  border: 0.3125rem solid var(--on-moment);
  border-radius: 50%;
  animation: moment-settle var(--moment-settle) var(--spring) both;
  animation-delay: calc(var(--moment-bloom) * 0.45 + var(--moment-stagger));
}

.moment[data-moment="day-and-goal"] .moment__check {
  stroke: var(--color-moment-day);
}

/* A ring of sparks around the figure: they fly out and stay. */
.moment__sparks {
  position: absolute;
  inset: 50% auto auto 50%;
  width: 0;
  height: 0;
}

.moment__spark {
  --distance: calc(var(--figure) * var(--reach));

  position: absolute;
  top: 0;
  left: 0;
  background: var(--on-moment);
  transform: rotate(var(--angle)) translateX(var(--distance));
  animation: moment-burst var(--moment-burst) var(--ease-burst) both;
  animation-delay: calc(var(--moment-bloom) * 0.45 + var(--delay));
}

.moment__spark--ray {
  width: 1.5rem;
  height: 0.3125rem;
  margin: -0.15625rem 0 0 -0.75rem;
  border-radius: var(--radius-pill);
}

.moment__spark--dot {
  width: 0.625rem;
  height: 0.625rem;
  margin: -0.3125rem 0 0 -0.3125rem;
  border-radius: 50%;
}

.moment__spark--second {
  opacity: 0.75;
}

.moment__check {
  width: 58%;
  height: 58%;
  fill: none;
  stroke: var(--moment);
  stroke-width: 2.6;
  stroke-linecap: round;
  stroke-linejoin: round;
  stroke-dasharray: 1;
  animation: moment-draw var(--moment-settle) var(--ease-out) both;
  animation-delay: calc(
    var(--moment-bloom) * 0.45 + var(--moment-settle) * 0.5
  );
}

.moment--campaign .moment__check {
  stroke: var(--color-surface);
}

.moment__sign {
  width: 52%;
  height: 52%;
  color: var(--moment);
}

.moment--campaign .moment__sign {
  color: var(--color-on-action);
}

/* The time of a work goal: the biggest thing on the screen. */
.moment__number {
  margin: 0;
  font-size: clamp(3.5rem, min(19vw, 14vh), 7.5rem);
  font-weight: 800;
  line-height: 0.95;
  letter-spacing: -0.03em;
  font-variant-numeric: tabular-nums;
}

.moment__part {
  white-space: nowrap;
}

.moment__unit {
  font-size: 0.42em;
  letter-spacing: 0;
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

.moment__number + .moment__title {
  font-size: clamp(1.625rem, 6vw, 2.25rem);
}

.moment__lines {
  display: grid;
  gap: var(--space-1);
  max-width: 34ch;
}

.moment__line {
  margin: 0;
  font-size: 1.1875rem;
  font-weight: 600;
  text-wrap: pretty;
}

.moment--campaign .moment__line {
  color: var(--color-ink-muted);
}

.moment__number,
.moment__title,
.moment__lines,
.moment__card,
.moment__actions {
  animation: moment-settle var(--moment-settle) var(--ease-out) both;
}

.moment__number {
  animation-delay: calc(var(--moment-bloom) * 0.45 + var(--moment-stagger));
}

.moment__title {
  animation-delay: calc(var(--moment-bloom) * 0.45 + var(--moment-stagger) * 2);
}

.moment__lines {
  animation-delay: calc(var(--moment-bloom) * 0.45 + var(--moment-stagger) * 3);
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

/* On the moment's colour "Weiter" is its text colour, the colour inside. */
.moment--loud .moment__continue {
  border-color: var(--on-moment);
  background: var(--on-moment);
  color: var(--moment);
}

.moment--loud .moment__continue:hover {
  background: var(--on-moment);
  color: var(--moment);
}

.moment--loud .moment__continue:focus-visible {
  outline-color: var(--on-moment);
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
    clip-path: circle(0 at 50% 38%);
  }
  to {
    clip-path: circle(150% at 50% 38%);
  }
}

@keyframes moment-settle {
  from {
    opacity: 0;
    transform: translateY(0.75rem) scale(0.96);
  }
}

@keyframes moment-burst {
  from {
    opacity: 0;
    transform: rotate(var(--angle)) translateX(0) scale(0.2);
  }
  30% {
    opacity: 1;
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
