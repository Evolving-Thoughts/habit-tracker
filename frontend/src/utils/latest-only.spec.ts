import { describe, expect, it } from "vitest";
import { latestOnly } from "./latest-only";

/** A send whose calls finish when the test says so. */
function controlled() {
  const calls: { value: string; key: string; finish: () => void }[] = [];
  const send = (value: string, key: string) =>
    new Promise<void>((resolve) => calls.push({ value, key, finish: resolve }));
  return { calls, send };
}

const tick = () => new Promise((resolve) => setTimeout(resolve));

describe("latestOnly", () => {
  it("sends one at a time and skips values replaced while waiting", async () => {
    const { calls, send } = controlled();
    const save = latestOnly(send);
    const done = save("1");
    void save("19");
    void save("19:00");
    expect(calls.map((call) => call.value)).toEqual(["1"]);
    calls[0]!.finish();
    await tick();
    expect(calls.map((call) => call.value)).toEqual(["1", "19:00"]);
    calls[1]!.finish();
    await done;
  });

  it("keeps the latest of each key", async () => {
    const { calls, send } = controlled();
    const save = latestOnly(send);
    void save("a1", "a");
    void save("b1", "b");
    void save("a2", "a");
    calls[0]!.finish();
    await tick();
    calls[1]!.finish();
    await tick();
    expect(calls.map((call) => `${call.key}:${call.value}`)).toEqual([
      "a:a1",
      "b:b1",
      "a:a2",
    ]);
  });

  it("starts again after a run has ended", async () => {
    const { calls, send } = controlled();
    const save = latestOnly(send);
    const first = save("x");
    calls[0]!.finish();
    await first;
    void save("y");
    expect(calls.map((call) => call.value)).toEqual(["x", "y"]);
  });
});
