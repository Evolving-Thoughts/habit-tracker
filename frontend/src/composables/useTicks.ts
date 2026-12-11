import {
  computed,
  inject,
  onActivated,
  onDeactivated,
  onScopeDispose,
  shallowRef,
  type InjectionKey,
} from "vue";
import {
  rescheduleOccurrence,
  rescheduleTodo,
  updateOccurrenceStatus,
  updateTodoCompletion,
} from "../api/day-planner.api";
import { getTodoHierarchy } from "../api/todo-hierarchy.api";
import type { ItemTarget } from "../types/item-target";
import { targetOf, type QuestRow, type RunRow } from "../utils/row-actions";
import { openBelow } from "../utils/todo-hierarchy";
import { withActionSound } from "./action-sounds";
import { notifyDataChanged } from "./data-sync";
import { askBeforePostpone, mayAskBeforePostpone } from "./usePostponeQuestion";
import { useUndo } from "./useUndo";

/** A caller's write: `useWrites().write`, or its own wrapper with the same contract. */
export type TickWrite = (
  action: () => Promise<unknown>,
  options: { key?: string; fallbackError: string },
) => Promise<boolean>;

/**
 * Ticks a target done or open again, through its own endpoint. It sounds
 * "Erledigt", or the milestone sound when it completed the Perfect Week or
 * the Monats-Challenge, or its stopwatch ended at the weekly quest-hours
 * goal (`action-sounds.ts`). Opening again, undo included, stays silent.
 */
function writeDone(target: ItemTarget, done: boolean): Promise<void> {
  if (!done)
    return target.kind === "todo"
      ? updateTodoCompletion(target.targetId, false)
      : updateOccurrenceStatus(target.targetId, "pending");
  return withActionSound(
    () =>
      target.kind === "todo"
        ? updateTodoCompletion(target.targetId, true)
        : updateOccurrenceStatus(target.targetId, "completed"),
    {
      sound: "chime-done",
      kinds:
        target.kind === "todo"
          ? ["perfect-week", "quest-hours"]
          : ["perfect-week", "month-challenge", "quest-hours"],
    },
  );
}

/**
 * Moves a quest or run to `date`. `confirmFixed` moves an appointment too,
 * keeping its time (a drop on a day says so plainly; the menu asks first).
 */
export function writeMove(
  target: ItemTarget,
  date: string,
  confirmFixed = false,
): Promise<unknown> {
  return target.kind === "todo"
    ? rescheduleTodo(target.targetId, date, confirmFixed)
    : rescheduleOccurrence(target.targetId, date);
}

/** The toast's line: a campaign with open quests is "abgeschlossen". */
function tickLabel(title: string, openQuests = 0): string {
  return openQuests > 0 ? `„${title}“ abgeschlossen` : `„${title}“ erledigt`;
}

/**
 * The whole line of a completion's toast: what was done, then a note (a
 * run's Level, "Level 66 → 69") and what comes next in a routine (Heute
 * only): "„Zähneputzen“ erledigt · Als Nächstes: Dehnen".
 */
export function doneLabel(
  title: string,
  openQuests = 0,
  { note, next }: { note?: string | null; next?: string | null } = {},
): string {
  return [
    tickLabel(title, openQuests),
    note,
    next ? `Als Nächstes: ${next}` : null,
  ]
    .filter(Boolean)
    .join(" · ");
}

const UNDO_FAILED = "Das Rückgängigmachen hat nicht geklappt.";

function failedText(target: ItemTarget, verb: string): string {
  return target.kind === "todo"
    ? `Die Quest konnte nicht ${verb} werden.`
    : `Das Daily konnte nicht ${verb} werden.`;
}

/**
 * Something else behind the same toast: a held Logbuch delete, a quest
 * deleted from the postpone question that the undo brings back, or a quest
 * dragged into the day calendar that the undo takes its time again
 * (`before`: its day, time and place in the order as they were).
 */
export type HeldOther =
  | { kind: "log"; id: number }
  | { kind: "todo"; id: number; label: string }
  | {
      kind: "timebox";
      todoId: number;
      before: {
        date: string | null;
        timeOfDay: string | null;
        dayPosition: number | null;
      };
    };

/**
 * Who ticked: its write, where another held step goes back to, and whether
 * it is put away (unmounted, or kept alive and hidden).
 */
type Owner = {
  write: TickWrite;
  onOtherUndo?: (held: HeldOther) => void;
  gone: boolean;
};

type Offer =
  | {
      kind: "tick";
      owner: Owner;
      target: ItemTarget;
      key?: string;
      onUndone?: () => void;
    }
  | { kind: "other"; owner: Owner; held: HeldOther }
  /**
   * A step that brings its own way back (a quest moved below another one):
   * it outlives the caller, so closing the editor that made it keeps the
   * toast, and its undo tells every view through the data channel.
   */
  | {
      kind: "step";
      owner: Owner;
      undo: () => Promise<unknown>;
      onUndone?: () => void;
    };

export type CampaignQuestion = { title: string; open: number };

export type CompleteOptions = {
  /** The caller's busy key for this row. */
  key?: string;
  fallbackError?: string;
  /**
   * The target may be a campaign: the number of its open quests when the
   * caller knows it, "lookup" to read the tree first. A campaign with open
   * quests asks before it is completed.
   */
  campaign?: number | "lookup";
  /** Runs once it is decided to go ahead, right before the write. */
  onConfirmed?: () => void;
  /** Runs after the toast took the completion back. */
  onUndone?: () => void;
  /** Said after the toast's text: a run's Level, "Level 66 → 69". */
  note?: string | null;
  /** Said last in Heute: the routine's next run (docs/routine-cues.md). */
  next?: string | null;
};

/** How a row's ring ticks (`toggle`); the rest comes from the row. */
export type RowTick = Pick<
  CompleteOptions,
  "key" | "fallbackError" | "onConfirmed" | "onUndone" | "next"
> & {
  /** A campaign's open quests when the caller knows them; else they are looked up. */
  openQuests?: number;
};

/**
 * The app's one campaign question and one undo toast, behind every tick:
 * `TicksProvider` creates it, shows `question` in its
 * CampaignCompletionDialog and `undo` in its UndoToast. Callers reach it
 * through `useTicks`, which also ends what they left open when they go.
 */
export function createTicksController() {
  const question = shallowRef<CampaignQuestion | null>(null);
  let answer: ((go: boolean) => void) | undefined;
  let asker: Owner | undefined;
  const { undo, offer, take, flush } = useUndo<Offer>();
  const campaignListeners = new Set<(todoId: number) => void>();

  /** Who wants to know that a quest that may be a campaign was completed. */
  function onCampaignCompleted(listener: (todoId: number) => void): () => void {
    campaignListeners.add(listener);
    return () => campaignListeners.delete(listener);
  }

  function campaignCompleted(todoId: number): void {
    for (const listener of campaignListeners) listener(todoId);
  }

  /** Whether to go ahead: at once without open quests, else after a yes. */
  function confirm(owner: Owner, title: string, open: number): Promise<boolean> {
    if (open <= 0) return Promise.resolve(true);
    answerCampaign(false);
    question.value = { title, open };
    asker = owner;
    return new Promise((resolve) => (answer = resolve));
  }

  /** The dialog's answer. */
  function answerCampaign(go: boolean): void {
    const resolve = answer;
    answer = undefined;
    asker = undefined;
    question.value = null;
    resolve?.(go);
  }

  /**
   * Open quests below a top-level todo, for callers without the tree at
   * hand. A failed read asks nothing: the completion still offers its undo.
   */
  async function openQuestsBelow(todoId: number): Promise<number> {
    try {
      const todo = (await getTodoHierarchy()).find(({ id }) => id === todoId);
      return todo && todo.parentId === null ? openBelow(todo.progress) : 0;
    } catch {
      return 0;
    }
  }

  /**
   * The toast's "Rückgängig": through the write of whoever ticked. Refused
   * or failed, the offer comes back, so the slip can still be taken back.
   */
  async function undoLast(): Promise<void> {
    const label = undo.value?.label;
    const held = take();
    if (!held || label === undefined) return;
    if (held.kind === "other") return held.owner.onOtherUndo?.(held.held);
    if (held.kind === "step") {
      try {
        await held.undo();
        notifyDataChanged();
        if (!held.owner.gone) held.onUndone?.();
      } catch {
        if (!undo.value) offer(held, label);
      }
      return;
    }
    const { target } = held;
    const done = await held.owner.write(() => writeDone(target, false), {
      key: held.key ?? `undo-${target.kind}-${target.targetId}`,
      fallbackError: UNDO_FAILED,
    });
    if (done) held.onUndone?.();
    else if (!held.owner.gone && !undo.value) offer(held, label);
  }

  /** A caller goes: its question says no, its held offer goes through. */
  function release(owner: Owner): void {
    if (asker === owner) answerCampaign(false);
    const held = undo.value?.target;
    if (held?.owner === owner && held.kind !== "step") flush();
  }

  return {
    question,
    undo,
    answerCampaign,
    undoLast,
    /** Ends the toast's offer; a held step runs now (the page goes). */
    flush,
    confirm,
    openQuestsBelow,
    offer,
    release,
    onCampaignCompleted,
    campaignCompleted,
  };
}

export type TicksController = ReturnType<typeof createTicksController>;

export const TICKS: InjectionKey<TicksController> = Symbol("ticks");

/**
 * Completing, reopening, skipping and moving a quest or a daily run, the
 * one way every caller does it (the views, the stopwatch bar, the
 * Fokus-Modus): one write per row key, the campaign question, the undo
 * toast with its five seconds and the texts on failure. The question and
 * the toast are the app's (`TicksProvider`); leaving the caller (unmounted
 * or, kept alive, deactivated) answers its question with no and lets its
 * held offer go through.
 *
 * `write` is the caller's write, so busy keys, errors and reloads stay its
 * own. Other undoable steps share the toast through `offerUndo` (a held
 * Logbuch delete); "Rückgängig" hands those to `onOtherUndo`.
 */
export function useTicks(
  write: TickWrite,
  { onOtherUndo }: { onOtherUndo?: (held: HeldOther) => void } = {},
) {
  const controller = inject(TICKS, null);
  if (!controller)
    throw new Error(
      "useTicks: no ticks controller; mount this inside TicksProvider.",
    );
  const owner: Owner = { write, onOtherUndo, gone: false };
  const leave = (): void => {
    owner.gone = true;
    controller.release(owner);
  };
  onActivated(() => (owner.gone = false));
  onDeactivated(leave);
  onScopeDispose(leave);

  /** Resolves to whether it went through (false if a campaign said no). */
  async function complete(
    target: ItemTarget,
    options: CompleteOptions = {},
  ): Promise<boolean> {
    const { key, campaign, onUndone } = options;
    const open =
      target.kind !== "todo" || campaign === undefined
        ? 0
        : campaign === "lookup"
          ? await controller!.openQuestsBelow(target.targetId)
          : campaign;
    // Put away while its campaign was looked up: nothing to ask any more.
    if (owner.gone) return false;
    if (!(await controller!.confirm(owner, target.title, open))) return false;
    options.onConfirmed?.();
    const done = await write(() => writeDone(target, true), {
      key,
      fallbackError: options.fallbackError ?? failedText(target, "erledigt"),
    });
    if (done) {
      controller!.offer(
        { kind: "tick", owner, target, key, onUndone },
        doneLabel(target.title, open, options),
      );
      if (target.kind === "todo" && campaign !== undefined)
        controller!.campaignCompleted(target.targetId);
    }
    return done;
  }

  /**
   * The ring of a row, the one way every view ticks one: an open row done,
   * a done one open again. The row says the rest: its target, whether it
   * is a campaign that asks first (with the open quests the caller knows,
   * `openQuests`, else looked up) and a run's Level for the toast
   * (`doneNote`). `onConfirmed` runs right before either write.
   */
  async function toggle(
    row: QuestRow | RunRow,
    options: RowTick = {},
  ): Promise<boolean> {
    const { openQuests, ...rest } = options;
    const target = targetOf(row);
    if (!row.open) {
      options.onConfirmed?.();
      return reopen(target, rest);
    }
    return complete(target, {
      ...rest,
      campaign:
        row.type === "quest" && row.campaign
          ? (openQuests ?? "lookup")
          : undefined,
      note: row.type === "run" ? row.doneNote : null,
    });
  }

  /** A completed target open again, straight away and without a toast. */
  function reopen(
    target: ItemTarget,
    { key, fallbackError }: { key?: string; fallbackError?: string } = {},
  ): Promise<boolean> {
    return write(() => writeDone(target, false), {
      key,
      fallbackError: fallbackError ?? failedText(target, "aktualisiert"),
    });
  }

  /** "Überspringen": this run is left out, the daily goes on. */
  function skip(
    target: ItemTarget,
    key?: string,
    fallbackError = "Das Daily konnte nicht übersprungen werden.",
  ): Promise<boolean> {
    return write(() => updateOccurrenceStatus(target.targetId, "skipped"), {
      key,
      fallbackError,
    });
  }

  /**
   * Resolves to whether it moved. An often postponed quest asks first
   * (`askBeforePostpone`); kept by the answer, it says so through `kept`.
   */
  function move(
    target: ItemTarget,
    date: string,
    {
      key,
      fallbackError,
      confirmFixed = false,
      kept,
    }: {
      key?: string;
      fallbackError?: string;
      confirmFixed?: boolean;
      kept?: () => void;
    } = {},
  ): Promise<boolean> {
    const go = () =>
      write(() => writeMove(target, date, confirmFixed), {
        key,
        fallbackError: fallbackError ?? failedText(target, "verschoben"),
      });
    // Most moves never ask: they write at once, without a wait.
    if (!mayAskBeforePostpone(target, date)) return go();
    return askBeforePostpone(target, date).then((asked) => {
      if (asked) return go();
      kept?.();
      return false;
    });
  }

  /** Another step behind the toast; `commit` runs once the offer ends untaken. */
  function offerUndo(held: HeldOther, label: string, commit?: () => void): void {
    controller!.offer({ kind: "other", owner, held }, label, commit);
  }

  /**
   * A step already written, behind the toast: "Rückgängig" runs `undo`
   * (the step back) and reloads every view. It stays when the caller goes.
   */
  function offerStep(
    label: string,
    undo: () => Promise<unknown>,
    onUndone?: () => void,
  ): void {
    controller!.offer({ kind: "step", owner, undo, onUndone }, label);
  }

  return {
    toggle,
    complete,
    reopen,
    skip,
    move,
    offerUndo,
    offerStep,
    /** The campaign question is open: a caller holds its refresh meanwhile. */
    asking: computed(() => controller.question.value !== null),
  };
}

export type Ticks = ReturnType<typeof useTicks>;
