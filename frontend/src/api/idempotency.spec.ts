import { afterEach, describe, expect, it, vi } from "vitest";
import { createWriteKeys, KEPT_FOR_MS } from "./idempotency";

describe("createWriteKeys", () => {
  const body = JSON.stringify({ title: "Brot kaufen" });

  it("gives every new write a key of its own", () => {
    const keys = createWriteKeys();
    expect(keys.keyFor("POST", "/todos", body)).not.toBe(
      keys.keyFor("POST", "/todos", body),
    );
  });

  it("keeps the key of a failed write for the same write sent again", () => {
    const keys = createWriteKeys();
    const key = keys.keyFor("POST", "/todos", body);
    keys.failed("POST", "/todos", body, key);
    expect(keys.keyFor("post", "/todos", body)).toBe(key);
    keys.failed("POST", "/todos", body, key);
    expect(keys.keyFor("POST", "/todos", body)).toBe(key);
  });

  it("gives a different write a new key", () => {
    const keys = createWriteKeys();
    const key = keys.keyFor("POST", "/todos", body);
    keys.failed("POST", "/todos", body, key);
    const other = JSON.stringify({ title: "Milch" });
    expect(keys.keyFor("POST", "/todos", other)).not.toBe(key);
    expect(keys.keyFor("PATCH", "/todos", body)).not.toBe(key);
    expect(keys.keyFor("POST", "/todos/1", body)).not.toBe(key);
  });

  it("starts a new action once the write got its answer", () => {
    const keys = createWriteKeys();
    const key = keys.keyFor("POST", "/todos", body);
    keys.failed("POST", "/todos", body, key);
    keys.settled("POST", "/todos", body);
    expect(keys.keyFor("POST", "/todos", body)).not.toBe(key);
  });

  it("forgets a failed write after a while, counted from its first try", () => {
    let now = 0;
    const keys = createWriteKeys(() => now);
    const key = keys.keyFor("POST", "/todos", body);
    keys.failed("POST", "/todos", body, key);
    now = KEPT_FOR_MS - 1;
    keys.failed("POST", "/todos", body, keys.keyFor("POST", "/todos", body));
    expect(keys.keyFor("POST", "/todos", body)).toBe(key);
    now = KEPT_FOR_MS + 1;
    expect(keys.keyFor("POST", "/todos", body)).not.toBe(key);
  });

  it("tells bodies apart without keeping them", () => {
    const keys = createWriteKeys();
    const big = "x".repeat(100_000);
    const key = keys.keyFor("POST", "/import", big);
    keys.failed("POST", "/import", big, key);
    expect(keys.keyFor("POST", "/import", `${big}y`)).not.toBe(key);
    expect(keys.keyFor("POST", "/import", big)).toBe(key);
  });
});

describe("writes over the network", () => {
  afterEach(() => {
    vi.unstubAllGlobals();
    vi.resetModules();
  });

  const keyOf = (call: unknown[]) =>
    ((call[1] as RequestInit).headers as Record<string, string>)[
      "Idempotency-Key"
    ];
  const created = () =>
    new Response(JSON.stringify({ id: 1, title: "Brot kaufen" }), {
      status: 201,
    });

  it("sends a quest again after a lost answer with the same key", async () => {
    // The train: the first send reached nobody we heard back from.
    const fetchMock = vi
      .fn()
      .mockRejectedValueOnce(new TypeError("Failed to fetch"))
      .mockResolvedValueOnce(created())
      .mockResolvedValueOnce(created());
    vi.stubGlobal("fetch", fetchMock);
    const { useQuestFromText } =
      await import("../composables/useQuestFromText");
    const quest = useQuestFromText();
    const plan = {
      places: {},
      campaignCategoryId: null,
      input: () => ({
        title: "Brot kaufen",
        scheduledDate: "2026-12-11",
        timeOfDay: null,
        plannedDurationMinutes: null,
      }),
    };
    await expect(quest.create(plan)).rejects.toThrow("Keine Verbindung");
    await quest.create(plan);
    const [first, retry] = fetchMock.mock.calls;
    expect(keyOf(first!)).toMatch(/.{8,}/);
    expect(keyOf(retry!)).toBe(keyOf(first!));
    // The same quest typed again after it went through is a new one.
    await quest.create(plan);
    expect(keyOf(fetchMock.mock.calls[2]!)).not.toBe(keyOf(first!));
  });

  it("keeps the key after a server failure and drops it when refused as reused", async () => {
    const reused = new Response(
      JSON.stringify({ code: "IDEMPOTENCY_KEY_REUSED", message: "x" }),
      { status: 422 },
    );
    const fetchMock = vi
      .fn()
      .mockResolvedValueOnce(new Response("{}", { status: 504 }))
      .mockResolvedValueOnce(reused)
      .mockResolvedValueOnce(created());
    vi.stubGlobal("fetch", fetchMock);
    const { request } = await import("./http");
    const send = () =>
      request("/todos", { method: "POST", body: '{"title":"Brot"}' });
    await expect(send()).rejects.toThrow();
    await expect(send()).rejects.toThrow();
    await send();
    const [a, b, c] = fetchMock.mock.calls.map(keyOf);
    expect(b).toBe(a);
    expect(c).not.toBe(a);
  });

  it("sends no key with a read", async () => {
    const fetchMock = vi.fn().mockResolvedValue(new Response("[]"));
    vi.stubGlobal("fetch", fetchMock);
    const { request } = await import("./http");
    await request("/todos");
    expect(keyOf(fetchMock.mock.calls[0]!)).toBeUndefined();
  });
});
