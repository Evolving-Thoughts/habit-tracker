import { onDeactivated, type Ref } from "vue";
import { planQuest } from "../api/questlog.api";
import type { DeleteTarget } from "../components/DeleteItemDialog.vue";
import type { MoveTarget } from "../components/MoveItemDialog.vue";
import {
  movedLine,
  rowMenu,
  rowShortcuts,
  targetOf,
  type ActionRow,
  type MenuEntry,
  type QuestRow,
  type RowActions,
  type RunRow,
} from "../utils/row-actions";
import type { Command } from "../utils/command-filter";
import type { ShortcutId } from "../utils/shortcuts";
import { useListFocus } from "./useListFocus";
import type { EditTarget, RowDialogs } from "./useRowDialogs";
import { useShortcutHandlers, type ShortcutHandler } from "./useShortcuts";
import type { Ticks } from "./useTicks";
import { useTimer } from "./useTimer";

/** The campaign board's column steps: they replace the plain ones. */
type BoardSteps = Pick<
  RowActions,
  | "move"
  | "pickDay"
  | "unplan"
  | "complete"
  | "startWork"
  | "setAside"
  | "toggleBlocked"
>;

/** A row as a view hands it over: its `data-focus-key`, what it is, and what only the view can do. */
export type RowCall = {
  key: string;
  row: ActionRow;
  /** One place up or down in the view's order; undefined at its end. */
  step?: RowActions["step"];
  /** The focus card's way into the Fokus-Modus. */
  focusMode?: () => void;
  /** "Zur Monats-Challenge" on the challenge's run. */
  openChallenge?: () => void;
  /** "Unter-Quest hinzufügen" in a campaign's tree. */
  addChild?: () => void;
  /** The card has no ▶: its menu carries the stopwatch. */
  menuTimer?: boolean;
  /** The board's days instead of Heute, Morgen, Nächste Woche (the Plan's Questlog column). */
  planDays?: RowActions["planDays"];
  /** The view's own bookkeeping once a tick of this row went through (true) or was taken back. */
  ticked?: (done: boolean) => void;
  /** Heute: the routine's run that comes next once this one is done, for the toast. */
  next?: string | null;
  boardSteps?: BoardSteps;
};

/** Where "Anderer Tag …" puts the focus for a quest without a day: its editor's day field. */
const DAY_FIELD = 'input[name="scheduledDate"]';

/**
 * The host of a view's rows: the steps every row of every view takes,
 * performed once (complete, reopen, skip, a quick move, "Anderer Tag …",
 * the editor, "In Kampagne verschieben …", Löschen and the stopwatch),
 * their menu, their keys and what ends when the view is put away. The view
 * hands over its rows and what only it can do with each (`call`); the
 * host finds a row by its key for the keys. The rules:
 * - a step runs only while its row is not busy: the view's own reasons
 *   (`busy`), a dialog saving, or a write under the row's write key (the
 *   row's key, or the view's one `writeKey`);
 * - completing a quest that is itself a campaign asks first (`useTicks`);
 * - X, "Erledigen", a move and Überspringen run inside the focus wrap
 *   (`useListFocus().around` on `root`): the row usually leaves, the focus
 *   follows;
 * - a move goes the view's own way where it has one for that day
 *   (`moveWithin`, the Plan's board), else a quest without a day is
 *   planned with the Questlog's save and anything else is rescheduled;
 *   then the status line says "„X“ steht jetzt bei heute/bei morgen/am
 *   <Tag>." (`said`);
 * - Überspringen says "„X“ übersprungen.";
 * - "Anderer Tag …" opens the move dialog, offering today to a row not on
 *   today; a quest without a day picks its day in its editor instead;
 * - the row keys (X, T, D, W, Space) act on the row under the pointer or
 *   the focus, beside the view's own `keys` (none where `keys` is false);
 * - put away (Heute, kept alive), its dialog closes;
 * - error texts are `useTicks`' own, by kind.
 */
export function useRowHost<T>(host: {
  /** The page holding the rows (their `data-focus-key`). */
  root: Ref<HTMLElement | null>;
  today: () => string;
  /** The view's session: its write keys and the Questlog's save. */
  session: {
    write: (
      action: () => Promise<unknown>,
      options: { key?: string; fallbackError: string },
    ) => Promise<boolean>;
    isWriting: (key: string) => boolean;
  };
  ticks: Pick<Ticks, "complete" | "reopen" | "skip" | "move">;
  dialogs: Pick<
    RowDialogs,
    "edit" | "pickDay" | "reparent" | "remove" | "busy" | "close"
  >;
  /** The rows the keys can act on. */
  rows: () => Iterable<T>;
  /** A row as the view hands it over; null for one without steps. */
  call: (row: T) => RowCall | null;
  /** The view's status line. */
  said?: (line: string) => void;
  /** The view's own reasons to hold every row, such as a first load. */
  busy?: () => boolean;
  /** One write key for every row (the Plan serialises its moves). */
  writeKey?: string;
  /** The view's own way onto `date`, where it has one (the Plan's board). */
  moveWithin?: (
    row: QuestRow | RunRow,
    date: string,
  ) => (() => Promise<unknown>) | null;
  /** The view's own keys and commands beside the row keys; false for no keys at all. */
  keys?:
    | false
    | {
        handlers?: Partial<Record<ShortcutId, ShortcutHandler>>;
        commands?: () => Command[];
      };
}) {
  const { ticks, dialogs, session } = host;
  const focus = useListFocus(host.root);
  const timer = useTimer();
  const keyOf = (key: string): string => host.writeKey ?? key;

  /** Whether a row's steps wait. */
  function busy(key: string): boolean {
    return (
      !!host.busy?.() ||
      dialogs.busy.value ||
      session.isWriting(keyOf(key))
    );
  }

  function around(key: string, action: () => Promise<unknown>): void {
    void focus.around(key, action);
  }

  /** Done; a quest that is itself a campaign asks first. */
  async function complete(call: RowCall): Promise<boolean> {
    const { key, row } = call;
    if (!isItem(row) || busy(key)) return false;
    const done = await ticks.complete(targetOf(row), {
      key: keyOf(key),
      campaign: row.type === "quest" && row.campaign ? "lookup" : undefined,
      onUndone: call.ticked && (() => call.ticked!(false)),
      note: row.type === "run" ? row.doneNote : null,
      next: call.next,
    });
    if (done) call.ticked?.(true);
    return done;
  }

  /** The ring: done, or open again (straight away, without a toast). */
  async function tick(call: RowCall): Promise<boolean> {
    const { key, row } = call;
    if (!isItem(row) || busy(key)) return false;
    if (row.open) return complete(call);
    const reopened = await ticks.reopen(targetOf(row), { key: keyOf(key) });
    if (reopened) call.ticked?.(false);
    return reopened;
  }

  /** Onto `date` without a dialog; false where the row waits. */
  function move(call: RowCall, date: string): boolean {
    const { key, row } = call;
    if (!isItem(row) || busy(key)) return false;
    const own = host.moveWithin?.(row, date);
    around(key, async () => {
      if (own) return own();
      const moved =
        row.type === "quest" && row.date === null
          ? await session.write(
              () =>
                planQuest(
                  {
                    id: row.todoId,
                    title: row.title,
                    plannedDurationMinutes: row.plannedDurationMinutes,
                  },
                  date,
                ),
              {
                key: keyOf(key),
                fallbackError: "Die Quest konnte nicht eingeplant werden.",
              },
            )
          : await ticks.move(targetOf(row), date, { key: keyOf(key) });
      if (moved) host.said?.(movedLine(row.title, date, host.today()));
    });
    return true;
  }

  /** "Überspringen": this run is left out, the daily goes on. */
  function skip(call: RowCall): void {
    const { key, row } = call;
    if (row.type !== "run" || busy(key)) return;
    around(key, async () => {
      if (await ticks.skip(targetOf(row), keyOf(key)))
        host.said?.(`„${row.title}“ übersprungen.`);
    });
  }

  /** "Anderer Tag …"; a quest without a day gets its day in the editor. */
  function pickDay(call: RowCall): void {
    const { key, row } = call;
    if (!isItem(row)) return;
    if (row.type === "quest" && row.date === null)
      dialogs.edit(key, { ...editTargetOf(row), focus: DAY_FIELD });
    else
      dialogs.pickDay(key, moveTargetOf(row), {
        offerToday: row.date !== host.today(),
      });
  }

  /** The row's editor: a quest's, or its daily's with this run's notes. */
  function edit(call: RowCall): void {
    const target = editTargetOf(call.row);
    if (target) dialogs.edit(call.key, target);
  }

  /** What can be done with a row, for `rowMenu` and `rowShortcuts`. */
  function actionsOf(call: RowCall): RowActions {
    const { key, row } = call;
    const item = isItem(row);
    const removal = deleteTargetOf(row);
    return {
      row,
      today: host.today(),
      busy: busy(key),
      move: item ? (date) => move(call, date) : undefined,
      pickDay: item ? () => pickDay(call) : undefined,
      complete: item ? () => around(key, () => complete(call)) : undefined,
      skip: row.type === "run" ? () => skip(call) : undefined,
      edit: editTargetOf(row) ? () => edit(call) : undefined,
      reparent:
        row.type === "quest"
          ? () =>
              dialogs.reparent(key, { todoId: row.todoId, title: row.title })
          : undefined,
      remove: removal ? () => dialogs.remove(key, removal) : undefined,
      menuTimer: call.menuTimer ? timer : undefined,
      planDays: call.planDays,
      focusMode: call.focusMode,
      openChallenge: call.openChallenge,
      addChild: call.addChild,
      step: call.step,
      ...call.boardSteps,
    };
  }

  /** The row a key names, as the view hands it over. */
  function callByKey(key: string | null): RowCall | null {
    if (key === null) return null;
    for (const row of host.rows()) {
      const call = host.call(row);
      if (call?.key === key) return call;
    }
    return null;
  }

  if (host.keys !== false)
    useShortcutHandlers(
      {
        ...rowShortcuts((key) => {
          const call = callByKey(key);
          return call ? actionsOf(call) : null;
        }, timer),
        ...host.keys?.handlers,
      },
      { commands: host.keys?.commands },
    );
  // Put away (Heute, kept alive): its dialog closes, its scroll lock with it.
  onDeactivated(() => dialogs.close());

  /** Runs `step` with the row's call; nothing for a row without steps. */
  const withCall =
    <R>(step: (call: RowCall) => R, none: R) =>
    (row: T): R => {
      const call = host.call(row);
      return call ? step(call) : none;
    };

  return {
    /** A row's steps, for the view's own buttons (Heute's chips). */
    of: withCall<RowActions | null>(actionsOf, null),
    /** A row's "Aktionen für …"; `past` for an appointment that is over but open. */
    menu: (row: T, options?: { past?: boolean }): MenuEntry[] =>
      withCall((call) => rowMenu(actionsOf(call), options), [])(row),
    /** The ring. */
    tick: withCall(tick, Promise.resolve(false)),
    /** "Erledigen" inside the focus wrap, as X does. */
    complete: withCall((call) => actionsOf(call).complete?.(), undefined),
    edit: withCall(edit, undefined),
    /** Whether the row under `key` waits. */
    busy,
    /** A step of the view's own inside the focus wrap: the row may leave. */
    around: focus.around,
  };
}

export type RowHost = ReturnType<typeof useRowHost>;

function isItem(row: ActionRow): row is QuestRow | RunRow {
  return row.type === "quest" || row.type === "run";
}

/** A row's editor: a quest's, or its daily's with this run's notes; null for an event or a Daily. */
function editTargetOf(row: QuestRow): EditTarget;
function editTargetOf(row: ActionRow): EditTarget | null;
function editTargetOf(row: ActionRow): EditTarget | null {
  if (row.type === "quest")
    return row.campaign
      ? { kind: "todo", id: row.todoId, campaign: true }
      : { kind: "todo", id: row.todoId };
  if (row.type === "run")
    return { kind: "habit", id: row.habitId, occurrenceId: row.occurrenceId };
  if (row.type === "forecast")
    return { kind: "habit", id: row.habitId, occurrenceId: null };
  return null;
}

/** What a row's Löschen deletes: the quest, or its whole daily. */
function deleteTargetOf(row: ActionRow): DeleteTarget | null {
  if (row.type === "quest")
    return row.campaign
      ? { kind: "todo", id: row.todoId, title: row.title, campaign: true }
      : { kind: "todo", id: row.todoId, title: row.title };
  if (row.type === "run" || row.type === "forecast")
    return { kind: "habit", id: row.habitId, title: row.title };
  return null;
}

/** What "Anderer Tag …" moves: a quest (an appointment confirms) or a stored run. */
function moveTargetOf(row: QuestRow | RunRow): MoveTarget {
  return row.type === "quest"
    ? {
        type: "todo",
        todoId: row.todoId,
        title: row.title,
        timeOfDay: row.timeOfDay,
        ...(row.postponed ? { date: row.date, postponed: row.postponed } : {}),
      }
    : {
        type: "habit",
        occurrenceId: row.occurrenceId,
        title: row.title,
        moveUntil: row.moveUntil,
      };
}
