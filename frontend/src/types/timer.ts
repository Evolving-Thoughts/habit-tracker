import type { ItemTarget } from "./item-target.js";

/** What a stopwatch is started on: an item, from the Fokus-Modus with its Fokus-Sperre. */
export type TimerTarget = ItemTarget & {
  focusBlock?: { mode?: "soft" | "locked" };
  /** A Soll for this stopwatch alone, minutes from now ("Nur 5 Minuten"). */
  targetMinutes?: number;
};
/** The one running or paused stopwatch of the signed-in user. */
export type Timer = {
  id: string;
  kind: "todo" | "occurrence";
  targetId: number;
  title: string;
  state: "running" | "paused";
  /** Time worked up to the response's `serverNow`. */
  elapsedMilliseconds: number;
  /** Planned minutes of the target, if it has any; the stopwatch runs on. */
  targetMinutes: number | null;
  targetReachedAt: string | null;
  /** Start of the stretch running now, short pauses included; null while paused. */
  runningSince: string | null;
  /**
   * While running on in a block resumed within a minute: that block's log,
   * which the running stretch already holds. The Logbuch shows the stretch
   * in its place.
   */
  runningLogId: number | null;
};
export type TimerResponse = { serverNow: string; timer: Timer | null };
