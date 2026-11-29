import { readonly, shallowRef } from "vue";
import { getPostponeSettings } from "../api/postpone.api";
import type { ItemTarget } from "../types/item-target";
import type { PostponeSettings } from "../types/postpone";
import { getCurrentDateInTimeZone } from "../utils/date";
import { questionCount } from "../utils/postpone-question";

/**
 * The question before an often postponed quest moves to a later day
 * (docs/postponed-quests.md), once for the whole app. Every move goes
 * through one of three doors, and each asks here first: `useTicks().move`
 * (Heute's menu, D/W, the day pills, "Auf morgen"), `usePlanMove().move`
 * (the Plan's board and Heute's other days) and "Anderer Tag …"
 * (`MoveItemDialog`). `PostponeQuestion` (in `App.vue`) shows it and
 * performs the answers; the door only learns whether to move on.
 */
export type PostponeAsk = {
  todoId: number;
  title: string;
  /** The quest's day now; before today when it was left behind. */
  day: string | null;
  /** Where the move was going. */
  date: string;
  today: string;
  /** The count the question names. */
  count: number;
  since: string;
  /** The very first question: it offers "Nicht mehr nachfragen". */
  first: boolean;
};

const asking = shallowRef<PostponeAsk | null>(null);
let decide: ((go: boolean) => void) | null = null;

let settings: PostponeSettings | null = null;
let loading: Promise<PostponeSettings> | null = null;

/** Without an answer from the server the question still comes, plainly. */
const UNREAD: PostponeSettings = {
  askOnPostpone: true,
  firstQuestionShown: true,
};

function currentSettings(): Promise<PostponeSettings> {
  if (settings) return Promise.resolve(settings);
  loading ??= getPostponeSettings()
    .then((read) => (settings = read))
    .catch(() => UNREAD)
    .finally(() => (loading = null));
  return loading;
}

/** Another person signed in: their settings are read again. */
export function forgetPostponeSettings(): void {
  settings = null;
}

/** Einstellungen changed the switch, or the first question was answered. */
export function rememberPostponeSettings(next: PostponeSettings): void {
  settings = next;
}

/**
 * Whether moving `target` to `date` may ask first, before the setting is
 * read: a door checks this and moves on at once, without waiting, when not.
 */
export function mayAskBeforePostpone(
  target: ItemTarget,
  date: string,
): boolean {
  return (
    target.kind === "todo" &&
    questionCount(target.postponed, date, getCurrentDateInTimeZone(), true) !==
      null
  );
}

/**
 * Resolves to whether the move to `date` goes on. A quest that should ask
 * first waits for the answer; every other target goes on. While a question
 * is open a second one does not start (that move stays).
 */
export async function askBeforePostpone(
  target: ItemTarget,
  date: string,
): Promise<boolean> {
  if (!mayAskBeforePostpone(target, date)) return true;
  const today = getCurrentDateInTimeZone();
  const { askOnPostpone, firstQuestionShown } = await currentSettings();
  const count = questionCount(target.postponed, date, today, askOnPostpone);
  if (count === null || !target.postponed) return true;
  if (asking.value) return false;
  return new Promise<boolean>((resolve) => {
    decide = resolve;
    asking.value = {
      todoId: target.targetId,
      title: target.title,
      day: target.date ?? null,
      date,
      today,
      count,
      since: target.postponed!.since,
      first: !firstQuestionShown,
    };
  });
}

/** For `PostponeQuestion`: the open question, the answer to the door, the end. */
export function usePostponeQuestion() {
  return {
    asking: readonly(asking),
    /** Tells the door whether to move on; the dialog may stay for step 2. */
    settle(go: boolean): void {
      const resolve = decide;
      decide = null;
      resolve?.(go);
    },
    /** The dialog is gone; an unanswered question keeps the quest where it is. */
    close(): void {
      const resolve = decide;
      decide = null;
      asking.value = null;
      resolve?.(false);
    },
  };
}
