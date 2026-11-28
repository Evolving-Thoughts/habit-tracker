import { describe, expect, it } from "vitest";
import { resetDeviceChoices } from "./device-choice";
import {
  FOCUS_SOUND_STORAGE_KEY,
  parseFocusSound,
  useFocusSoundSettings,
} from "./useFocusSoundSettings";

const stored = () =>
  JSON.parse(localStorage.getItem(FOCUS_SOUND_STORAGE_KEY) ?? "null");

describe("focus sound settings", () => {
  it("starts with no sound and 60 %", () => {
    expect(useFocusSoundSettings().settings.value).toEqual({
      soundId: null,
      volume: 0.6,
      lastSoundId: null,
    });
  });

  it("stores a change on this device and shares it", () => {
    const first = useFocusSoundSettings();
    first.update({ soundId: "rain", volume: 0.3 });
    expect(useFocusSoundSettings().settings.value).toMatchObject({
      soundId: "rain",
      volume: 0.3,
      lastSoundId: "rain",
    });
    expect(stored()).toEqual({
      soundId: "rain",
      volume: 0.3,
      lastSoundId: "rain",
    });

    // "Aus" keeps the last sound for M.
    first.update({ soundId: null });
    expect(stored()).toMatchObject({ soundId: null, lastSoundId: "rain" });
  });

  it("reads back what was stored; the old chimes field is left to the Töne", () => {
    localStorage.setItem(
      FOCUS_SOUND_STORAGE_KEY,
      JSON.stringify({ soundId: "cafe", volume: 0.25, chimes: false }),
    );
    resetDeviceChoices();
    expect(useFocusSoundSettings().settings.value).toEqual({
      soundId: "cafe",
      volume: 0.25,
      lastSoundId: "cafe",
    });
  });

  it("falls back field by field on anything broken", () => {
    expect(parseFocusSound([1]).volume).toBe(0.6);
    expect(
      parseFocusSound({ soundId: 4, volume: "laut", chimes: "ja" }),
    ).toEqual({ soundId: null, volume: 0.6, lastSoundId: null });
    expect(parseFocusSound({ volume: 7 }).volume).toBe(1);
    expect(parseFocusSound({ volume: -1 }).volume).toBe(0);
    expect(parseFocusSound({ soundId: "" }).soundId).toBeNull();
  });
});
