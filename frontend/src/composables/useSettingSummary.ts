import {
  computed,
  inject,
  onUnmounted,
  provide,
  shallowReactive,
  type ComputedRef,
  type InjectionKey,
} from "vue";

/**
 * The summary under each group's title in Einstellungen („Arbeitsziel
 * 32 Std. · Kampagnen 20 Std.“): every setting reports its part while it
 * is on the page, from the values it already holds, so the summary is
 * always what the setting shows. Outside Einstellungen nothing listens.
 */
export type SummaryPart =
  | "work-goal"
  | "campaign-hours"
  | "categories"
  | "focus-block"
  | "nudges"
  | "notifications"
  | "day-best"
  | "celebrations"
  | "sounds"
  | "theme"
  | "voice"
  | "calendar";

type Parts = Map<SummaryPart, ComputedRef<string | null>>;
const KEY: InjectionKey<Parts> = Symbol("setting-summary");

/** Einstellungen: collects the parts; `partOf` reads one (null while unknown). */
export function provideSettingSummaries(): {
  partOf: (part: SummaryPart) => string | null;
} {
  const parts: Parts = shallowReactive(new Map());
  provide(KEY, parts);
  return { partOf: (part) => parts.get(part)?.value ?? null };
}

/** A setting's part of its group's summary; null leaves it out. */
export function reportSummary(
  part: SummaryPart,
  text: () => string | null,
): void {
  const parts = inject(KEY, null);
  if (!parts) return;
  parts.set(part, computed(text));
  onUnmounted(() => parts.delete(part));
}
