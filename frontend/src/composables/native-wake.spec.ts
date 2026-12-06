import { describe, expect, it, vi } from "vitest";
import type { WakeNative } from "../native/wake-plugin";
import { startNativeWake } from "./native-wake";

function phone(token: string | null) {
  let renewed: ((token: string) => void) | null = null;
  const native: WakeNative = {
    token: vi.fn(async () => token),
    onToken: vi.fn((handler) => {
      renewed = handler;
      return () => (renewed = null);
    }),
  };
  return { native, renew: (next: string) => renewed?.(next) };
}

describe("startNativeWake", () => {
  it("hands the server the phone's token, and a renewed one", async () => {
    const { native, renew } = phone("token-1");
    const register = vi.fn(async () => {});
    const stop = startNativeWake(native, register);
    await vi.waitFor(() => expect(register).toHaveBeenCalledWith("token-1"));
    renew("token-2");
    expect(register).toHaveBeenLastCalledWith("token-2");
    stop();
    renew("token-3");
    expect(register).toHaveBeenCalledTimes(2);
  });

  it("hands nothing over without Firebase", async () => {
    const { native } = phone(null);
    const register = vi.fn(async () => {});
    startNativeWake(native, register);
    await Promise.resolve();
    await Promise.resolve();
    expect(register).not.toHaveBeenCalled();
  });

  it("keeps going when the server refuses", async () => {
    const { native, renew } = phone("token-1");
    const register = vi.fn(async () => {
      throw new Error("409");
    });
    startNativeWake(native, register);
    await vi.waitFor(() => expect(register).toHaveBeenCalledOnce());
    renew("token-2");
    expect(register).toHaveBeenCalledTimes(2);
  });

  it("does not hand over a token that arrives after signing out", async () => {
    let answer: (token: string) => void = () => {};
    const native: WakeNative = {
      token: () => new Promise((resolve) => (answer = resolve)),
      onToken: () => () => {},
    };
    const register = vi.fn(async () => {});
    const stop = startNativeWake(native, register);
    stop();
    answer("late");
    await Promise.resolve();
    await Promise.resolve();
    expect(register).not.toHaveBeenCalled();
  });
});
