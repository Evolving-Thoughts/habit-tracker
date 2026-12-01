import { describe, expect, it } from "vitest";
import { useBatch, type BatchStep } from "./useBatch";

describe("useBatch", () => {
  it("runs once at a time, from the first step to the last", async () => {
    const batch = useBatch();
    let finish!: () => void;
    const first = batch.run([1, 2], (n) =>
      n === 1
        ? new Promise<BatchStep>((resolve) => (finish = () => resolve("done")))
        : Promise.resolve<BatchStep>("done"),
    );
    expect(batch.running.value).toBe(true);
    // A second press while it runs starts nothing.
    expect(await batch.run([3], async () => "done")).toBeNull();
    finish();
    expect(await first).toEqual({ total: 2, done: 2, stopped: false });
    expect(batch.running.value).toBe(false);
  });

  it("stops at the first failure and says how far it got; kept steps go on", async () => {
    const batch = useBatch();
    const steps: BatchStep[] = ["done", "kept", "failed", "done"];
    let index = 0;
    expect(await batch.run(steps, async () => steps[index++]!)).toEqual({
      total: 4,
      done: 1,
      stopped: true,
    });
    expect(index).toBe(3);
  });

  it("carries on past a failure when asked", async () => {
    const batch = useBatch();
    const steps: BatchStep[] = ["failed", "done"];
    expect(await batch.run(steps, async (step) => step, { goOn: true })).toEqual(
      { total: 2, done: 1, stopped: false },
    );
  });
});
