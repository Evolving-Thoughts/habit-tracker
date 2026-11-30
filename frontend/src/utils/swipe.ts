/*
 * Blättern per Wischen: on the phone a horizontal swipe does what a view's
 * ‹ › buttons do. These are the rules of the gesture, kept apart from the
 * DOM (`composables/useSwipePages.ts` feeds them the finger's track):
 * - the axis is decided once the finger has moved `LOCK_PX`; a mostly
 *   vertical move is a scroll and never pages;
 * - a swipe pages when it went far (`DISTANCE_SHARE` of the screen, at
 *   most `DISTANCE_MAX_PX`) or was flicked (`FLICK_PX` at `FLICK_SPEED`);
 *   a flick back at the end takes it back;
 * - a finger that rested `HOLD_MS` before moving holds a card, it does not
 *   swipe; one that starts within `EDGE_GUARD_PX` of a screen edge leaves
 *   the gesture to the system (Android's back);
 * - at a scroller's edges (the Plan's board) only a deliberate overscroll
 *   pages: the board stood at that edge when the finger came down, and the
 *   finger went the full distance.
 * Swiping left goes forward in time (`next`), right goes back (`prev`).
 */

/** One sample of the finger: where (px) and when (ms). */
export type SwipePoint = { x: number; y: number; t: number };

export type SwipeDirection = "next" | "prev";

export type SwipeTrack = {
  /** The finger from touching down to now, in order. */
  points: readonly SwipePoint[];
  /** The width of the screen: its edges and the distance a swipe needs. */
  width: number;
  /**
   * The gesture began on something that keeps horizontal moves for itself:
   * a field, a dragged card, a sideways scroller (`ignoredStart`).
   */
  ignored?: boolean;
  /** Paging at a scroller's edges: where it stood when the finger came down. */
  edge?: { atStart: boolean; atEnd: boolean };
};

/** Movement before the axis is decided. */
export const LOCK_PX = 10;
/** A horizontal move has to be this much wider than it is tall. */
export const LOCK_RATIO = 1.2;
/** Android's back gesture lives this close to the screen's edges. */
export const EDGE_GUARD_PX = 24;
/** A slow swipe pages after this share of the screen's width ... */
export const DISTANCE_SHARE = 0.3;
/** ... or after this many pixels on a wide screen. */
export const DISTANCE_MAX_PX = 140;
/** A flick pages after this many pixels ... */
export const FLICK_PX = 40;
/** ... at this speed (px/ms) over the last `SPEED_WINDOW_MS`. */
export const FLICK_SPEED = 0.5;
export const SPEED_WINDOW_MS = 100;
/** A finger resting this long before it moves lifts a card (`TOUCH_HOLD_MS`). */
export const HOLD_MS = 300;
/** How far a finger may wander while it rests. */
export const REST_PX = 6;
/** How far the page follows the finger, at most. */
export const FOLLOW_MAX_PX = 48;

/** The axis of the move once it is decided; null before. */
export function swipeAxis(
  points: readonly SwipePoint[],
): "horizontal" | "vertical" | null {
  const start = points[0];
  if (!start) return null;
  for (const point of points) {
    const dx = Math.abs(point.x - start.x);
    const dy = Math.abs(point.y - start.y);
    if (Math.max(dx, dy) < LOCK_PX) continue;
    // Vertical wins a tie: scrolling is the common move.
    return dx > dy * LOCK_RATIO ? "horizontal" : "vertical";
  }
  return null;
}

/** Speed along x (px/ms) over the last `SPEED_WINDOW_MS`, signed. */
function speedAtEnd(points: readonly SwipePoint[]): number {
  const end = points.at(-1)!;
  const from =
    points.find((point) => end.t - point.t <= SPEED_WINDOW_MS) ?? end;
  const elapsed = end.t - from.t;
  return elapsed > 0 ? (end.x - from.x) / elapsed : 0;
}

/** Whether the finger rested long enough before moving to hold, not swipe. */
function rested(points: readonly SwipePoint[]): boolean {
  const start = points[0]!;
  const moved = points.find(
    (point) => Math.hypot(point.x - start.x, point.y - start.y) >= REST_PX,
  );
  return !!moved && moved.t - start.t >= HOLD_MS;
}

/** Where a finished gesture pages to; null when it does not page. */
export function swipeOf(track: SwipeTrack): SwipeDirection | null {
  const { points, width } = track;
  const start = points[0];
  const end = points.at(-1);
  if (track.ignored || !start || !end) return null;
  if (start.x < EDGE_GUARD_PX || start.x > width - EDGE_GUARD_PX) return null;
  if (swipeAxis(points) !== "horizontal" || rested(points)) return null;
  const dx = end.x - start.x;
  const dy = end.y - start.y;
  if (Math.abs(dy) >= Math.abs(dx)) return null;
  const direction: SwipeDirection = dx < 0 ? "next" : "prev";
  const speed = speedAtEnd(points);
  // Flicked back against the swipe: taken back.
  if (Math.sign(speed) === -Math.sign(dx) && Math.abs(speed) > FLICK_SPEED / 2)
    return null;
  const distance = Math.min(width * DISTANCE_SHARE, DISTANCE_MAX_PX);
  if (track.edge) {
    const atEdge = direction === "next" ? track.edge.atEnd : track.edge.atStart;
    return atEdge && Math.abs(dx) >= distance ? direction : null;
  }
  const far = Math.abs(dx) >= distance;
  const flicked = Math.abs(dx) >= FLICK_PX && Math.abs(speed) >= FLICK_SPEED;
  return far || flicked ? direction : null;
}

/**
 * How far the page follows a finger `dx` away: a third of the way, at most
 * `FOLLOW_MAX_PX`; toward a side with no page, only a hint of it.
 */
export function followOffset(dx: number, pages: boolean): number {
  const share = pages ? 1 / 3 : 1 / 10;
  const most = pages ? FOLLOW_MAX_PX : FOLLOW_MAX_PX / 3;
  return Math.sign(dx) * Math.min(Math.abs(dx) * share, most);
}
