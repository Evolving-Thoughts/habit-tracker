import { describe, expect, it, vi } from "vitest";
import { useSerialSave } from "./useSerialSave";

function deferred<T>() {
  let resolve!: (value: T) => void;
  let reject!: (cause: unknown) => void;
  const promise = new Promise<T>((res, rej) => {
    resolve = res;
    reject = rej;
  });
  return { promise, resolve, reject };
}
const flush = () => new Promise((resolve) => setTimeout(resolve));

describe("useSerialSave", () => {
  it("sends a change made during a save after it, and only the last answer applies", async () => {
    const answers = [deferred<string>(), deferred<string>()];
    const send = vi.fn((_: number) => answers[send.mock.calls.length - 1].promise);
    const onSaved = vi.fn();
    const saving = useSerialSave(send, onSaved);

    saving.save(1);
    saving.save(2);
    saving.save(3);
    expect(send).toHaveBeenCalledTimes(1);
    expect(saving.state.value).toEqual({ kind: "saving", sending: 1, queued: 3 });

    answers[0].resolve("one");
    await flush();
    expect(send).toHaveBeenLastCalledWith(3);
    expect(onSaved).not.toHaveBeenCalled();

    answers[1].resolve("three");
    await flush();
    expect(send).toHaveBeenCalledTimes(2);
    expect(onSaved).toHaveBeenCalledExactlyOnceWith("three");
    expect(saving.state.value).toEqual({ kind: "saved" });
  });

  it("keeps what was not saved on failure and sends it again on retry", async () => {
    const send = vi
      .fn<(value: number) => Promise<string>>()
      .mockRejectedValueOnce(new Error("Keine Verbindung zum Server."))
      .mockResolvedValueOnce("ok");
    const onSaved = vi.fn();
    const saving = useSerialSave(send, onSaved);

    saving.save(7);
    await flush();
    expect(saving.state.value).toEqual({
      kind: "failed",
      message: "Keine Verbindung zum Server.",
      unsaved: 7,
    });

    saving.retry();
    await flush();
    expect(send).toHaveBeenLastCalledWith(7);
    expect(saving.state.value).toEqual({ kind: "saved" });
  });

  it("lets a waiting change replace a failed one", async () => {
    const first = deferred<string>();
    const send = vi
      .fn<(value: number) => Promise<string>>()
      .mockReturnValueOnce(first.promise)
      .mockResolvedValueOnce("second");
    const onSaved = vi.fn();
    const saving = useSerialSave(send, onSaved);

    saving.save(1);
    saving.save(2);
    first.reject(new Error("weg"));
    await flush();
    expect(send).toHaveBeenLastCalledWith(2);
    expect(onSaved).toHaveBeenCalledWith("second");
    expect(saving.state.value.kind).toBe("saved");
  });
});
