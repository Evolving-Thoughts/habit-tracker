import { describe, expect, it } from "vitest";
import {
  followOffset,
  FOLLOW_MAX_PX,
  swipeAxis,
  swipeOf,
  type SwipePoint,
  type SwipeTrack,
} from "./swipe";

/* A phone 375 px wide: a slow swipe pages after 112.5 px. */
const PHONE = 375;

/** The finger from `from` to `to` in `ms`, sampled every 16 ms, after resting `rest` ms. */
function line(
  from: [number, number],
  to: [number, number],
  ms: number,
  rest = 0,
): SwipePoint[] {
  const points: SwipePoint[] = [{ x: from[0], y: from[1], t: 0 }];
  if (rest) points.push({ x: from[0], y: from[1], t: rest });
  const steps = Math.max(1, Math.round(ms / 16));
  for (let step = 1; step <= steps; step += 1) {
    const share = step / steps;
    points.push({
      x: from[0] + (to[0] - from[0]) * share,
      y: from[1] + (to[1] - from[1]) * share,
      t: rest + ms * share,
    });
  }
  return points;
}

/** `points`, then back by `back` px in the last 96 ms. */
function andBack(points: SwipePoint[], back: number): SwipePoint[] {
  const end = points.at(-1)!;
  return [
    ...points,
    ...line([end.x, end.y], [end.x + back, end.y], 96)
      .slice(1)
      .map((point) => ({ ...point, t: point.t + end.t })),
  ];
}

describe("swipeOf: where a finished gesture pages to", () => {
  it.each<[string, Partial<SwipeTrack> & { points: SwipePoint[] }, "next" | "prev" | null]>([
    ["a slow long swipe left goes forward", { points: line([250, 400], [120, 410], 600) }, "next"],
    ["a slow long swipe right goes back", { points: line([100, 400], [230, 395], 600) }, "prev"],
    ["a short flick left goes forward", { points: line([220, 400], [170, 402], 64) }, "next"],
    ["a short flick right goes back", { points: line([150, 400], [200, 398], 64) }, "prev"],
    ["a short slow move stays", { points: line([220, 400], [180, 400], 500) }, null],
    ["a move below the flick distance stays, however fast", { points: line([220, 400], [190, 400], 32) }, null],
    ["a vertical scroll never pages", { points: line([200, 600], [190, 200], 300) }, null],
    ["a mostly vertical move never pages", { points: line([250, 400], [120, 540], 400) }, null],
    ["a move that turns vertical after the lock stays", { points: [...line([250, 300], [235, 300], 48), ...line([235, 300], [120, 500], 300).map((point) => ({ ...point, t: point.t + 48 }))] }, null],
    ["a start at the left edge is the system's back", { points: line([12, 400], [200, 400], 300) }, null],
    ["a start at the right edge is the system's back", { points: line([365, 400], [150, 400], 300) }, null],
    ["a finger that rested first holds a card", { points: line([250, 400], [100, 400], 300, 350) }, null],
    ["a swipe begun on an ignored target stays", { points: line([250, 400], [100, 400], 300), ignored: true }, null],
    ["a long swipe flicked back at the end is taken back", { points: andBack(line([300, 400], [60, 400], 300), 80) }, null],
    ["a long swipe that only slows at the end still pages", { points: andBack(line([300, 400], [60, 400], 300), 10) }, "next"],
    ["a lone touch stays", { points: [{ x: 200, y: 400, t: 0 }] }, null],
  ])("%s", (_, track, expected) => {
    expect(swipeOf({ width: PHONE, ...track })).toBe(expected);
  });

  it("asks for at most 140 px on a wide screen", () => {
    expect(swipeOf({ width: 1024, points: line([600, 400], [450, 400], 600) })).toBe("next");
    expect(swipeOf({ width: 1024, points: line([600, 400], [480, 400], 600) })).toBeNull();
  });

  describe("at a scroller's edges (the Plan's board)", () => {
    const far = line([300, 400], [160, 400], 300);
    const flick = line([220, 400], [170, 400], 64);
    it.each<[string, SwipePoint[], { atStart: boolean; atEnd: boolean }, "next" | "prev" | null]>([
      ["past the end it goes forward", far, { atStart: false, atEnd: true }, "next"],
      ["before the end it is a column swipe", far, { atStart: false, atEnd: false }, null],
      ["a flick past the end is not deliberate enough", flick, { atStart: false, atEnd: true }, null],
      ["back past the start it goes back", line([80, 400], [220, 400], 300), { atStart: true, atEnd: false }, "prev"],
      ["back elsewhere it is a column swipe", line([80, 400], [220, 400], 300), { atStart: false, atEnd: true }, null],
    ])("%s", (_, points, edge, expected) => {
      expect(swipeOf({ width: PHONE, points, edge })).toBe(expected);
    });
  });
});

describe("swipeAxis: decided once the finger moved", () => {
  it("waits, then names the axis; a tie is vertical", () => {
    expect(swipeAxis(line([200, 200], [205, 203], 32))).toBeNull();
    expect(swipeAxis(line([200, 200], [180, 205], 32))).toBe("horizontal");
    expect(swipeAxis(line([200, 200], [212, 212], 32))).toBe("vertical");
    expect(swipeAxis([])).toBeNull();
  });
});

describe("followOffset: the page follows the finger a little", () => {
  it("goes a third of the way, at most its limit, and barely toward no page", () => {
    expect(followOffset(-60, true)).toBe(-20);
    expect(followOffset(300, true)).toBe(FOLLOW_MAX_PX);
    expect(followOffset(60, false)).toBe(6);
    expect(followOffset(600, false)).toBe(FOLLOW_MAX_PX / 3);
  });
});
